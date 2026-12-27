'use strict';
// Night Heist server: rooms by 4-letter code, 3 to 14 players, late arrivals watch.
const crypto = require('crypto');
const { NightHeist, OPTIONS, DEFAULTS, plan } = require('./game');
const botSeats = require('../_shared/bots');
const { BOARDS } = require('./maps');

// Map outlines for the lobby preview.
const MAP_INFO = Object.fromEntries(Object.entries(BOARDS).map(([k, b]) => [k, { name: b.name, blurb: b.blurb, theme: b.theme, nodes: b.nodes, links: b.links, width: b.width, height: b.height }]));

const MAX_PEOPLE = 20;
const MAX_PLAYERS = 14;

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
      people: room.people.map((p) => ({ name: p.name, online: bots.present(p), isHost: p.id === room.hostId })),
      settings: room.settings,
      bots: bots.info(room),
      now: Date.now(),
    };
    if (!g || g.finished) {
      const n = Math.min(MAX_PLAYERS, bots.seated(room).length);
      base.maps = MAP_INFO;
      base.cast = n >= 3 ? plan(n, room.settings) : null;
    }
    room.people.forEach((p, i) => {
      if (!p.socketId) return;
      const seat = g ? g.idx(p.id) : -1;
      io.to(p.socketId).emit('room', { ...base, game: g ? g.state(seat) : null, me: i, seat, isHost: p.id === room.hostId });
    });
    bots.think(room);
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
  const bots = botSeats({ brain: require('./bot'), maxPlayers: MAX_PLAYERS, afterAct: changed });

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
        bots.makeSpace(r);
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

    bots.listen(socket, () => ({ room, me }), broadcast);

    socket.on('settings', (s = {}) => {
      if (!room || room.hostId !== me.id || (room.game && !room.game.finished)) return;
      for (const k of Object.keys(OPTIONS)) if (s[k] !== undefined && OPTIONS[k].includes(s[k])) room.settings[k] = s[k];
      broadcast(room);
    });

    socket.on('start', () => {
      if (!room || room.hostId !== me.id) return;
      if (room.game && !room.game.finished) return;
      const players = bots.seated(room);
      if (players.length < 3) return fail('Need at least 3 players: invite friends or add bots');
      room.game = new NightHeist(players.map((p) => ({ id: p.id, name: p.name })), room.settings);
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
    socket.on('hide', act((g, { v }, now) => g.hide(me.id, v, now)));
    socket.on('move', act((g, { path }, now) => g.move(me.id, path, now)));
    socket.on('unplan', act((g) => g.unplan(me.id)));
    socket.on('vote', act((g, { to, action }, now) => g.vote(me.id, to, action, now)));
    socket.on('accuse', act((g, { target }, now) => g.accuse(me.id, target, now)));
    socket.on('chat', act((g, { channel, text }) => g.chat(me.id, channel, text)));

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
          if (r.people.every((p) => !p.socketId)) { clearTimeout(r.timer); bots.stop(r); rooms.delete(r.code); }
        }, 10 * 60 * 1000);
      }
      broadcast(r);
    }
  });

  return { rooms };
};
