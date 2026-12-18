'use strict';
// Fang & Flock server: rooms by 4-letter code. The first two people in the room play
// (or the host plays a bot); everyone else watches.
const crypto = require('crypto');
const { FangFlock, OPTIONS, DEFAULTS } = require('./game');

const MAX_PEOPLE = 12;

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
      now: Date.now(),
    };
    room.people.forEach((p, i) => {
      if (!p.socketId) return;
      io.to(p.socketId).emit('room', { ...base, game: g ? g.state(p.id) : null, me: i, isHost: p.id === room.hostId });
    });
  }

  function schedule(room) {
    clearTimeout(room.timer);
    const g = room.game;
    if (!g || g.finished) return;
    const at = g.deadline;
    if (at == null) return;
    room.timer = setTimeout(() => {
      if (room.game !== g) return;
      g.tick(Date.now());
      changed(room);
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
      if (r.game && !r.game.finished) r.game.setOnline(p.id, true, Date.now());
      changed(r);
    });

    socket.on('settings', (s = {}) => {
      if (!room || room.hostId !== me.id || (room.game && !room.game.finished)) return;
      for (const k of Object.keys(OPTIONS)) if (s[k] !== undefined && OPTIONS[k].includes(s[k])) room.settings[k] = s[k];
      broadcast(room);
    });

    socket.on('start', () => {
      if (!room || room.hostId !== me.id) return;
      if (room.game && !room.game.finished) return;
      const online = room.people.filter((p) => p.socketId);
      // Host always plays; the guest is the next person online.
      const host = online.find((p) => p.id === room.hostId);
      const seats = [host, ...online.filter((p) => p !== host)].slice(0, room.settings.opponent === 'human' ? 2 : 1);
      if (room.settings.opponent === 'human' && seats.length < 2) return fail('Need a second player: share the link or pick a bot opponent');
      room.game = new FangFlock(seats.map((p) => ({ id: p.id, name: p.name })), room.settings);
      room.game.start(Date.now());
      changed(room);
    });

    socket.on('lobby', () => {
      if (!room || room.hostId !== me.id || !room.game || !room.game.finished) return;
      room.game = null;
      broadcast(room);
    });

    const act = (fn) => (msg = {}) => {
      if (!room || !room.game) return;
      room.game.tick(Date.now());
      const err = fn(room.game, msg, Date.now());
      if (err) return fail(err);
      changed(room);
    };
    socket.on('move', act((g, m, now) => g.move(me.id, m.from, m.to, now)));
    socket.on('resign', act((g, m, now) => g.resign(me.id, now)));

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
      if (r.game && !r.game.finished) r.game.setOnline(me.id, false, Date.now());
      socket.leave(r.code);
      room = null; me = null;
      if (r.people.every((p) => !p.socketId)) {
        clearTimeout(r.reaper);
        r.reaper = setTimeout(() => {
          if (r.people.every((p) => !p.socketId)) { clearTimeout(r.timer); rooms.delete(r.code); }
        }, 10 * 60 * 1000);
      }
      changed(r);
    }
  });

  return { rooms };
};
