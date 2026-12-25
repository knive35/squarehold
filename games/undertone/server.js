'use strict';
// Undertone server: rooms by 4-letter code, 2 to 8 players (bots can fill seats), others watch.
const crypto = require('crypto');
const { Undertone, OPTIONS, DEFAULTS, MAX_PLAYERS } = require('./game');

const MAX_PEOPLE = 16;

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

  function broadcast(room, onlyIds = null) {
    const g = room.game;
    const base = {
      code: room.code,
      people: room.people.map((p) => ({ name: p.name, online: !!p.socketId, isHost: p.id === room.hostId })),
      settings: room.settings,
      now: Date.now(),
    };
    room.people.forEach((p, i) => {
      if (!p.socketId || (onlyIds && !onlyIds.includes(p.id))) return;
      const seat = g ? g.idx(p.id) : -1;
      io.to(p.socketId).emit('room', { ...base, game: g ? g.state(p.id) : null, me: i, seat, isHost: p.id === room.hostId });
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
      g.tick(Date.now());
      notify(room);
      schedule(room);
    }, Math.max(0, at - Date.now()) + 20);
  }
  function notify(room) { if (room.game) broadcast(room); }
  const changed = (room) => { notify(room); schedule(room); };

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
      if (r.game && !r.game.finished) { r.game.setOnline(p.id, true, Date.now()); notify(r); schedule(r); }
      broadcast(r);
    });

    socket.on('settings', (s = {}) => {
      if (!room || room.hostId !== me.id || (room.game && !room.game.finished)) return;
      for (const k of Object.keys(OPTIONS)) if (s[k] !== undefined && OPTIONS[k].includes(s[k])) room.settings[k] = s[k];
      broadcast(room);
    });

    socket.on('start', () => {
      if (!room || room.hostId !== me.id) return;
      if (room.game && !room.game.finished) return;
      const players = room.people.filter((p) => p.socketId).slice(0, MAX_PLAYERS);
      const bots = Math.min(room.settings.bots, MAX_PLAYERS - players.length);
      if (players.length + bots < 2) return fail('You need at least 2 players: add a bot or invite a friend');
      room.game = new Undertone(players.map((p) => ({ id: p.id, name: p.name })), { ...room.settings, bots });
      room.game.start(Date.now());
      changed(room);
    });

    socket.on('lobby', () => {
      if (!room || room.hostId !== me.id || !room.game || !room.game.finished) return;
      room.game = null;
      broadcast(room);
    });

    const act = (fn) => (raw) => {
      if (!room || !room.game) return;
      const msg = raw && typeof raw === 'object' ? raw : {};
      room.game.tick(Date.now());
      const err = fn(room.game, msg, Date.now());
      if (err) return fail(err);
      changed(room);
    };
    socket.on('pick', act((g, m) => g.pick(me.id, m)));
    socket.on('ready', act((g, m, now) => g.ready(me.id, now)));
    socket.on('signal', act((g, m, now) => g.signal(me.id, m, now)));
    socket.on('done', act((g, m, now) => g.done(me.id, now)));
    socket.on('guess', act((g, m, now) => g.guess(me.id, m, now)));
    socket.on('next', act((g, m, now) => g.next(me.id, now)));
    // Only the player who asked sees the answer.
    socket.on('test', (raw) => {
      if (!room || !room.game) return;
      socket.emit('tested', room.game.test(me.id, raw && typeof raw === 'object' ? raw : {}));
    });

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
      if (r.game && !r.game.finished) { r.game.setOnline(me.id, false, Date.now()); notify(r); schedule(r); }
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
