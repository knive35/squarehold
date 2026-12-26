'use strict';
// Hexrecall server: rooms by 4-letter code, 2 to 6 players, late arrivals watch.
const crypto = require('crypto');
const { Hexrecall } = require('./game');
const botSeats = require('../_shared/bots');

const MAX_PEOPLE = 10;
const MAX_PLAYERS = 6;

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
      people: room.people.map((p) => ({ name: p.name, online: bots.present(p), isHost: p.id === room.hostId, playing: g ? !!g.player(p.id) : null })),
      settings: room.settings,
      bots: bots.info(room),
      game: g ? g.state() : null,
      now: Date.now(),
    };
    room.people.forEach((p, i) => {
      if (!p.socketId) return;
      const seat = g ? g.players.findIndex((x) => x.id === p.id) : -1;
      io.to(p.socketId).emit('room', { ...base, me: i, seat, isHost: p.id === room.hostId });
    });
    bots.think(room);
  }

  // One timer per room, set to the game's next deadline.
  function schedule(room) {
    clearTimeout(room.timer);
    const g = room.game;
    if (!g || g.finished) return;
    const at = g.wakeAt();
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
      room = { code, people: [], hostId: null, game: null, timer: null, settings: { rounds: 5, memorizeSec: 30 } };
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

    socket.on('settings', ({ rounds, memorizeSec } = {}) => {
      if (!room || room.hostId !== me.id || (room.game && !room.game.finished)) return;
      if ([3, 5, 10].includes(rounds)) room.settings.rounds = rounds;
      if ([20, 30, 45].includes(memorizeSec)) room.settings.memorizeSec = memorizeSec;
      broadcast(room);
    });

    socket.on('start', () => {
      if (!room || room.hostId !== me.id) return;
      if (room.game && !room.game.finished) return;
      const players = bots.seated(room);
      if (players.length < 2) return fail('Need at least 2 players: invite friends or add bots');
      room.game = new Hexrecall(players.map((p) => ({ id: p.id, name: p.name })), room.settings);
      room.game.start(Date.now());
      changed(room);
    });

    socket.on('lobby', () => {
      if (!room || room.hostId !== me.id || !room.game || !room.game.finished) return;
      room.game = null;
      broadcast(room);
    });

    socket.on('buzz', () => {
      if (!room || !room.game) return;
      const err = room.game.pressBuzzer(me.id, Date.now());
      if (err) return fail(err);
      changed(room);
    });

    socket.on('declare', ({ cells } = {}) => {
      if (!room || !room.game) return;
      const err = room.game.declare(me.id, Array.isArray(cells) ? cells.slice(0, 3) : [], Date.now());
      if (err) return fail(err);
      changed(room);
    });

    socket.on('leave', () => leave(true));
    socket.on('disconnect', () => leave(false));

    function leave(explicit) {
      if (!room) return;
      const r = room;
      const inGame = r.game && !r.game.finished && r.game.player(me.id);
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
