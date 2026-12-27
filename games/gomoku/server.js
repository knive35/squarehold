'use strict';
// Gomoku server: rooms by 4-letter code. First two people are the players, others watch.
const crypto = require('crypto');
const { Gomoku } = require('./game');
const botSeats = require('../_shared/bots');

const MAX_PEOPLE = 8;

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
      people: room.people.map((p, i) => ({ name: p.name, online: bots.present(p), seat: i < 2 ? i : null, isHost: p.id === room.hostId })),
      settings: room.settings,
      bots: bots.info(room),
      wins: room.wins,
      // seats[0] plays black this game; it alternates on rematch.
      colors: g ? g.players.map((p) => room.people.findIndex((x) => x.id === p.id)) : null,
      game: g ? g.state() : null,
    };
    room.people.forEach((p, i) => {
      if (p.socketId) io.to(p.socketId).emit('room', { ...base, me: i, isHost: p.id === room.hostId });
    });
    bots.think(room);
  }

  // A finished game goes on the room's win tally, whoever made the last move.
  function finishMove(room) {
    const g = room.game;
    if (g.finished && g.winner !== null) room.wins[room.people.findIndex((p) => p.id === g.players[g.winner].id)]++;
    broadcast(room);
  }
  function freshSeats(room) { room.wins = [0, 0]; room.blackSeat = 0; room.played = 0; }
  const bots = botSeats({ brain: require('./bot'), maxPlayers: 2, afterAct: finishMove, onSeatsChanged: freshSeats });

  function startGame(room) {
    const [a, b] = room.people;
    const order = room.blackSeat === 0 ? [a, b] : [b, a];
    room.game = new Gomoku(order.map((p) => ({ id: p.id, name: p.name })), room.settings);
  }

  io.on('connection', (socket) => {
    let room = null;
    let me = null;
    const fail = (msg) => socket.emit('errorMsg', msg);

    socket.on('create', ({ name } = {}) => {
      if (room) return;
      const code = newCode();
      room = { code, people: [], hostId: null, game: null, played: 0, blackSeat: 0, wins: [0, 0], settings: { size: 15, blind: false, exactFive: false } };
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

    socket.on('settings', ({ size, blind, exactFive } = {}) => {
      if (!room || room.hostId !== me.id || (room.game && !room.game.finished)) return;
      if ([15, 19].includes(size)) room.settings.size = size;
      if (typeof blind === 'boolean') room.settings.blind = blind;
      if (typeof exactFive === 'boolean') room.settings.exactFive = exactFive;
      broadcast(room);
    });

    socket.on('start', () => {
      if (!room || room.hostId !== me.id) return;
      if (room.game && !room.game.finished) return;
      if (room.people.length < 2) return fail('Need a second player: invite a friend or add a bot');
      if (room.played) room.blackSeat = 1 - room.blackSeat; // swap colors each new game
      room.played++;
      startGame(room);
      broadcast(room);
    });

    socket.on('place', ({ r, c } = {}) => {
      if (!room || !room.game) return;
      const g = room.game;
      const err = g.place(me.id, r, c);
      if (err) return fail(err);
      finishMove(room);
    });

    socket.on('resign', () => {
      if (!room || !room.game) return;
      const g = room.game;
      const err = g.resign(me.id);
      if (err) return fail(err);
      finishMove(room);
    });

    // Host returns everyone to the lobby after a game to change settings.
    socket.on('lobby', () => {
      if (!room || room.hostId !== me.id || !room.game || !room.game.finished) return;
      room.game = null;
      broadcast(room);
    });

    socket.on('leave', () => leave(true));
    socket.on('disconnect', () => leave(false));

    function leave(explicit) {
      if (!room) return;
      const r = room;
      const seated = r.people.indexOf(me) < 2;
      const midGame = r.game && !r.game.finished && seated;
      if (explicit && !midGame) {
        r.people = r.people.filter((p) => p !== me);
        if (seated) { r.game = null; freshSeats(r); }
      } else {
        me.socketId = null;
      }
      if (r.hostId === me.id) {
        const next = r.people.find((p) => p.socketId);
        if (next) r.hostId = next.id;
      }
      socket.leave(r.code);
      room = null; me = null;
      if (r.people.every((p) => !p.socketId)) {
        clearTimeout(r.reaper);
        r.reaper = setTimeout(() => { if (r.people.every((p) => !p.socketId)) { bots.stop(r); rooms.delete(r.code); } }, 10 * 60 * 1000);
      }
      broadcast(r);
    }
  });

  return { rooms };
};
