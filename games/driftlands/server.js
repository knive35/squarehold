'use strict';
// Driftlands server: rooms by 4-letter code, 2 to 4 players, late arrivals watch.
const crypto = require('crypto');
const { Driftlands, OPTIONS } = require('./game');
const botSeats = require('../_shared/bots');

const MAX_PEOPLE = 10;
const MAX_PLAYERS = 4;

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
      room = { code, people: [], hostId: null, game: null, timer: null, settings: { target: 10, turnSec: 120, map: 'shoreline', layout: 'random', stormLimit: 9, start: 'standard', market: 4 } };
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
      if ([8, 10, 12, 15].includes(s.target)) room.settings.target = s.target;
      if ([60, 120, 240].includes(s.turnSec)) room.settings.turnSec = s.turnSec;
      for (const k of Object.keys(OPTIONS)) if (OPTIONS[k].includes(s[k])) room.settings[k] = s[k];
      broadcast(room);
    });

    socket.on('start', () => {
      if (!room || room.hostId !== me.id) return;
      if (room.game && !room.game.finished) return;
      const players = bots.seated(room);
      if (players.length < 2) return fail('Need at least 2 players: invite friends or add bots');
      room.game = new Driftlands(players.map((p) => ({ id: p.id, name: p.name })), room.settings);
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
    socket.on('setupCamp', act((g, { v }, now) => g.setupCamp(me.id, v, now)));
    socket.on('setupPath', act((g, { e }, now) => g.setupPath(me.id, e, now)));
    socket.on('roll', act((g, _m, now) => g.roll(me.id, now)));
    socket.on('moveStorm', act((g, { tile }, now) => g.moveStorm(me.id, tile, now)));
    socket.on('takeFrom', act((g, { victim }, now) => g.takeFrom(me.id, victim, now)));
    socket.on('build', act((g, { kind, at }, now) => g.build(me.id, kind, at, now)));
    socket.on('bank', act((g, { give, get }, now) => g.bankTrade(me.id, give, get, now)));
    socket.on('offer', act((g, { give, want }, now) => g.makeOffer(me.id, give, want, now)));
    socket.on('cancelOffer', act((g) => g.cancelOffer(me.id)));
    socket.on('respond', act((g, { accept }) => g.respond(me.id, !!accept)));
    socket.on('endTurn', act((g, _m, now) => g.endTurn(me.id, now)));
    socket.on('resign', act((g) => g.resign(me.id)));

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
