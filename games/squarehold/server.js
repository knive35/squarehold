'use strict';
// Squarehold server logic. Attached by the hub to its own Socket.IO namespace.
const crypto = require('crypto');
const { Game } = require('./game');
const botSeats = require('../_shared/bots');

const TURN_SECONDS = 90;
const MAX_PLAYERS = 6;

module.exports = function attach(io) {
  const rooms = new Map(); // code -> room

  function newCode() {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    let code;
    do code = Array.from({ length: 4 }, () => letters[crypto.randomInt(letters.length)]).join('');
    while (rooms.has(code));
    return code;
  }

  function cleanName(n) {
    return String(n || '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 16) || 'Player';
  }

  function publicRoom(room) {
    return {
      code: room.code,
      hostId: room.hostId,
      players: room.players.map((p) => ({ id: p.id, name: p.name, online: bots.present(p) })),
      settings: room.settings,
      game: room.game ? room.game.state() : null,
      turnEndsAt: room.turnEndsAt,
      bots: bots.info(room),
    };
  }

  function broadcast(room) {
    // Player ids double as reconnect tokens, so only send each player their own id.
    const pub = publicRoom(room);
    const safe = { ...pub, players: pub.players.map(({ id, ...rest }) => ({ ...rest, isHost: id === room.hostId })) };
    for (const p of room.players) {
      if (!p.socketId) continue;
      const meIdx = room.players.indexOf(p);
      io.to(p.socketId).emit('room', { ...safe, hostId: undefined, me: meIdx, isHost: p.id === room.hostId });
    }
    bots.think(room);
  }

  function resetTimer(room) {
    clearTimeout(room.timer);
    const g = room.game;
    if (!g || g.finished) { room.turnEndsAt = null; return; }
    const cur = g.current;
    const turnKey = `${g.round}:${g.turnPos}`;
    room.turnEndsAt = Date.now() + TURN_SECONDS * 1000;
    room.timer = setTimeout(() => {
      if (!room.game || room.game.finished) return;
      if (`${room.game.round}:${room.game.turnPos}` !== turnKey) return;
      room.game.pass(cur.id);
      room.game.log.push(`${cur.name} ran out of time`);
      resetTimer(room);
      broadcast(room);
    }, TURN_SECONDS * 1000);
  }

  function afterMove(room) {
    resetTimer(room);
    broadcast(room);
  }

  const bots = botSeats({ brain: require('./bot'), maxPlayers: MAX_PLAYERS, list: 'players', afterAct: afterMove });

  io.on('connection', (socket) => {
    let room = null;
    let player = null;

    const fail = (msg) => socket.emit('errorMsg', msg);

    socket.on('create', ({ name }) => {
      if (room) return;
      const code = newCode();
      room = { code, players: [], hostId: null, game: null, settings: { size: 20, rounds: 9 }, timer: null, turnEndsAt: null };
      rooms.set(code, room);
      player = { id: crypto.randomUUID(), name: cleanName(name), socketId: socket.id };
      room.players.push(player);
      room.hostId = player.id;
      socket.join(code);
      socket.emit('joined', { code, token: player.id });
      broadcast(room);
    });

    socket.on('join', ({ code, name, token }) => {
      if (room) return;
      const r = rooms.get(String(code || '').toUpperCase().trim());
      if (!r) return fail('No room with that code');
      let p = token && r.players.find((x) => x.id === token);
      if (p) {
        p.socketId = socket.id;
      } else {
        if (r.game) return fail('That game has already started');
        bots.makeSpace(r);
        if (r.players.length >= MAX_PLAYERS) return fail('Room is full');
        p = { id: crypto.randomUUID(), name: cleanName(name), socketId: socket.id };
        r.players.push(p);
      }
      room = r; player = p;
      socket.join(r.code);
      socket.emit('joined', { code: r.code, token: p.id });
      broadcast(r);
    });

    bots.listen(socket, () => ({ room, me: player }), broadcast);

    socket.on('settings', ({ size, rounds }) => {
      if (!room || room.hostId !== player.id || room.game) return;
      if ([14, 20, 26, 30].includes(size)) room.settings.size = size;
      if (Number.isInteger(rounds) && rounds >= 5 && rounds <= 30) room.settings.rounds = rounds;
      broadcast(room);
    });

    socket.on('start', () => {
      if (!room || room.hostId !== player.id) return;
      if (room.game && !room.game.finished) return;
      if (room.players.length < 2) return fail('Need at least 2 players');
      room.game = new Game(room.players.map((p) => ({ id: p.id, name: p.name })), room.settings);
      afterMove(room);
    });

    socket.on('place', ({ slot, cells }) => {
      if (!room || !room.game) return;
      const err = room.game.place(player.id, slot, cells);
      if (err) return fail(err);
      afterMove(room);
    });

    // Free actions (stone, break stone, knife) don't end the turn.
    const free = (fn) => (msg) => {
      if (!room || !room.game) return;
      const g = room.game;
      const before = `${g.round}:${g.turnPos}`;
      const err = fn(g, msg || {});
      if (err) return fail(err);
      if (`${g.round}:${g.turnPos}` !== before) resetTimer(room);
      broadcast(room);
    };
    socket.on('stone', free((g, { cell }) => g.useStone(player.id, cell)));
    socket.on('breakStone', free((g, { cell }) => g.removeStone(player.id, cell)));
    socket.on('knife', free((g, { cell }) => g.useKnife(player.id, cell)));

    socket.on('pass', () => {
      if (!room || !room.game) return;
      const err = room.game.pass(player.id);
      if (err) return fail(err);
      afterMove(room);
    });

    socket.on('leave', () => leave(true));
    socket.on('disconnect', () => leave(false));

    function leave(explicit) {
      if (!room) return;
      const r = room;
      if (!r.game && explicit) {
        r.players = r.players.filter((p) => p !== player);
        const next = r.players.find((p) => p.socketId);
        if (r.hostId === player.id && next) r.hostId = next.id;
      } else {
        player.socketId = null;
        const online = r.players.find((p) => p.socketId);
        if (r.hostId === player.id && online) r.hostId = online.id;
      }
      socket.leave(r.code);
      room = null; player = null;
      if (r.players.every((p) => !p.socketId)) {
        // Keep empty rooms briefly so people can reconnect.
        clearTimeout(r.reaper);
        r.reaper = setTimeout(() => {
          if (r.players.every((p) => !p.socketId)) { clearTimeout(r.timer); bots.stop(r); rooms.delete(r.code); }
        }, 10 * 60 * 1000);
      }
      broadcast(r);
    }
  });

  return { rooms };
};
