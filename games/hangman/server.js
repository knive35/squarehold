'use strict';
// Hangman Duel server: rooms by 4-letter code. First two people are the players, others watch.
const crypto = require('crypto');
const { HangmanDuel } = require('./game');
const botSeats = require('../_shared/bots');
const { isWord } = require('./words');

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
    };
    room.people.forEach((p, i) => {
      if (!p.socketId) return;
      const seat = g ? g.idx(p.id) : -1;
      io.to(p.socketId).emit('room', { ...base, game: g ? g.state(seat) : null, me: i, seat, isHost: p.id === room.hostId });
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
    room.game = new HangmanDuel([a, b].map((p) => ({ id: p.id, name: p.name })), { ...room.settings, first: room.blackSeat, isWord });
  }

  io.on('connection', (socket) => {
    let room = null;
    let me = null;
    const fail = (msg) => socket.emit('errorMsg', msg);

    socket.on('create', ({ name } = {}) => {
      if (room) return;
      const code = newCode();
      room = { code, people: [], hostId: null, game: null, played: 0, blackSeat: 0, wins: [0, 0], settings: { length: 5, lives: 6 } };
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

    socket.on('settings', ({ length, lives } = {}) => {
      if (!room || room.hostId !== me.id || (room.game && !room.game.finished)) return;
      if (Number.isInteger(length) && length >= 4 && length <= 10) room.settings.length = length;
      if ([5, 6, 8, 10].includes(lives)) room.settings.lives = lives;
      broadcast(room);
    });

    socket.on('start', () => {
      if (!room || room.hostId !== me.id) return;
      if (room.game && !room.game.finished) return;
      if (room.people.length < 2) return fail('Need a second player: invite a friend or add a bot');
      if (room.played) room.blackSeat = 1 - room.blackSeat; // swap who guesses first each new game
      room.played++;
      startGame(room);
      broadcast(room);
    });

    const act = (fn) => (msg = {}) => {
      if (!room || !room.game) return;
      const g = room.game;
      const err = fn(g, msg);
      if (err) return fail(err);
      finishMove(room);
    };
    socket.on('setWord', act((g, { word }) => g.setWord(me.id, word)));
    socket.on('clearWord', act((g) => g.clearWord(me.id)));
    socket.on('guess', act((g, { guess }) => g.guess(me.id, guess)));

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
