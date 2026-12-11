'use strict';
// Veiled Peak server: rooms by 4-letter code, 2 to 8 climbers (bots can fill seats), others watch.
const crypto = require('crypto');
const { VeiledPeak, OPTIONS, DEFAULTS, LAWS, MAPS, makeMountain, mulberry } = require('./game');

const CODEX = Object.entries(LAWS).map(([id, l]) => ({ id, ...l }));
const previews = new Map();
// A sample mountain for the lobby, fixed per map and size so it doesn't flicker.
function preview(settings, count) {
  const map = settings.map === 'random' ? null : settings.map;
  const n = settings.size === 'auto' ? (count <= 3 ? 9 : count <= 6 ? 11 : 13) : Number(settings.size);
  if (!map) return { n, map: 'random' };
  const key = `${map}:${n}`;
  if (!previews.has(key)) {
    const m = makeMountain(map, n, mulberry(MAPS.indexOf(map) * 97 + n));
    previews.set(key, { n, map, heights: m.h, terrain: m.terrain, top: m.top });
  }
  return previews.get(key);
}

const MAX_PEOPLE = 16;
const MAX_PLAYERS = 8;

module.exports = function attach(io) {
  const rooms = new Map();

  const newCode = () => {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    let code;
    do code = Array.from({ length: 4 }, () => letters[crypto.randomInt(letters.length)]).join('');
    while (rooms.has(code));
    return code;
  };
  const cleanName = (n) => String(n || '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 16) || 'Player';

  function broadcast(room) {
    const g = room.game;
    const base = {
      code: room.code,
      people: room.people.map((p) => ({ name: p.name, online: !!p.socketId, isHost: p.id === room.hostId })),
      settings: room.settings,
      codex: CODEX,
      preview: g ? null : preview(room.settings, Math.min(MAX_PLAYERS, room.people.filter((p) => p.socketId).length + (room.settings.bots | 0))),
      now: Date.now(),
    };
    room.people.forEach((p, i) => {
      if (!p.socketId) return;
      const seat = g ? g.idx(p.id) : -1;
      io.to(p.socketId).emit('room', { ...base, game: g ? g.state(seat) : null, me: i, seat, isHost: p.id === room.hostId });
    });
  }

  // One timer per room, set to the game's next deadline.
  function schedule(room) {
    clearTimeout(room.timer);
    const g = room.game;
    if (!g || g.finished) return;
    const at = g.deadline;
    if (at == null) return;
    room.timer = setTimeout(() => {
      if (room.game !== g) return;
      if (g.tick(Date.now())) broadcast(room);
      schedule(room);
    }, Math.max(0, at - Date.now()) + 20);
  }
  const changed = (room) => { broadcast(room); schedule(room); };

  io.on('connection', (socket) => {
    let room = null;
    let me = null;
    const fail = (msg) => socket.emit('errorMsg', msg);

    socket.on('create', ({ name } = {}) => {
      if (room) return;
      const code = newCode();
      room = { code, people: [], hostId: null, game: null, timer: null, settings: { ...DEFAULTS } };
      rooms.set(code, room);
      me = { id: crypto.randomUUID(), name: cleanName(name), socketId: socket.id };
      room.people.push(me);
      room.hostId = me.id;
      socket.join(code);
      socket.emit('joined', { code, token: me.id });
      broadcast(room);
    });

    socket.on('join', ({ code, name, token } = {}) => {
      if (room) return;
      const r = rooms.get(String(code || '').toUpperCase().trim());
      if (!r) return fail('No room with that code');
      let p = token && r.people.find((x) => x.id === token);
      if (p) p.socketId = socket.id;
      else {
        if (r.people.length >= MAX_PEOPLE) return fail('Room is full');
        p = { id: crypto.randomUUID(), name: cleanName(name), socketId: socket.id };
        r.people.push(p);
      }
      clearTimeout(r.reaper);
      room = r; me = p;
      socket.join(r.code);
      socket.emit('joined', { code: r.code, token: p.id });
      broadcast(r);
    });

    socket.on('settings', (s = {}) => {
      if (!room || room.hostId !== me.id || (room.game && !room.game.finished)) return;
      for (const k of Object.keys(OPTIONS)) if (s[k] !== undefined && OPTIONS[k].some((v) => String(v) === String(s[k]))) room.settings[k] = OPTIONS[k].find((v) => String(v) === String(s[k]));
      broadcast(room);
    });

    socket.on('start', () => {
      if (!room || room.hostId !== me.id) return;
      if (room.game && !room.game.finished) return;
      const players = room.people.filter((p) => p.socketId).slice(0, MAX_PLAYERS);
      const bots = Math.min(room.settings.bots, MAX_PLAYERS - players.length);
      if (players.length + bots < 2) return fail('Need 2 climbers: invite a friend or add a bot');
      if (!players.length) return;
      room.game = new VeiledPeak(players.map((p) => ({ id: p.id, name: p.name })), { ...room.settings, bots });
      room.game.touch(Date.now());
      changed(room);
    });

    socket.on('lobby', () => {
      if (!room || room.hostId !== me.id || !room.game || !room.game.finished) return;
      room.game = null;
      broadcast(room);
    });

    const act = (fn) => (msg = {}) => {
      if (!room || !room.game) return;
      const err = fn(room.game, msg, Date.now());
      if (err) return fail(err);
      changed(room);
    };
    socket.on('move', act((g, { x, y }, now) => g.move(me.id, Number(x), Number(y), now)));
    socket.on('pick', act((g, { x, y }, now) => g.pick(me.id, Number(x), Number(y), now)));
    socket.on('stay', act((g, _m, now) => g.stay(me.id, now)));

    socket.on('leave', () => leave(true));
    socket.on('disconnect', () => leave(false));

    function leave(explicit) {
      if (!room) return;
      const r = room;
      const inGame = r.game && !r.game.finished && r.game.idx(me.id) >= 0;
      if (explicit && !inGame) r.people = r.people.filter((p) => p !== me);
      else me.socketId = null;
      if (r.hostId === me.id) {
        const next = r.people.find((p) => p.socketId);
        if (next) r.hostId = next.id;
      }
      socket.leave(r.code);
      room = null; me = null;
      if (r.people.every((p) => !p.socketId)) {
        clearTimeout(r.reaper);
        r.reaper = setTimeout(() => {
          if (r.people.every((p) => !p.socketId)) { clearTimeout(r.timer); rooms.delete(r.code); }
        }, 10 * 60 * 1000);
      }
      broadcast(r);
    }
  });

  return { rooms };
};
