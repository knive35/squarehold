'use strict';
// Bot seats for games whose bots sit in the room like ordinary people.
//
// Each game supplies a brain:
//   pending(game, id, level) -> null when the bot has nothing to do, or { key, delay } in ms.
//     A bot keeps its timer while `key` stays the same, so give every decision its own key.
//   act(game, id, level, now) -> makes one move; returns an error string or null.
const crypto = require('crypto');

const NAMES = ['Juno', 'Pixel', 'Moss', 'Otto', 'Wren', 'Basil', 'Echo', 'Fig', 'Nova', 'Rook', 'Tansy', 'Quill', 'Sable', 'Zephyr'];
const LEVELS = ['easy', 'normal', 'hard'];
// Tests set BOT_SPEED=0 so bots move at once.
const SPEED = process.env.BOT_SPEED === undefined ? 1 : Number(process.env.BOT_SPEED);

// list: name of the room's people array. afterAct(room): save results, broadcast, reschedule.
module.exports = function botSeats({ brain, maxPlayers, afterAct, list = 'people', onSeatsChanged = () => {} }) {
  const people = (room) => room[list];
  const isBot = (p) => !!p.bot;
  const present = (p) => !!p.socketId || isBot(p);
  const botsIn = (room) => people(room).filter(isBot);
  const level = (room) => room.botLevel || 'normal';

  function add(room) {
    if (people(room).length >= maxPlayers) return 'Every seat is taken';
    const used = new Set(people(room).map((p) => p.name));
    const free = NAMES.map((n) => `${n} (bot)`).filter((n) => !used.has(n));
    people(room).push({ id: crypto.randomUUID(), name: free[crypto.randomInt(free.length)], socketId: null, bot: true });
    return null;
  }
  function remove(room) {
    const last = botsIn(room).pop();
    if (!last) return 'There are no bots to remove';
    room[list] = people(room).filter((p) => p !== last);
    onSeatsChanged(room);
    return null;
  }
  // A person joining a full lobby takes a bot's seat.
  function makeSpace(room) {
    if (!room.game && people(room).length >= maxPlayers && botsIn(room).length) remove(room);
  }
  // Who plays: everyone online, then bots in whatever seats are left.
  function seated(room) {
    const humans = people(room).filter((p) => p.socketId).slice(0, maxPlayers);
    const bots = botsIn(room).slice(0, maxPlayers - humans.length);
    return people(room).filter((p) => humans.includes(p) || bots.includes(p));
  }

  function stop(room) {
    for (const t of (room.botTimers || new Map()).values()) clearTimeout(t.timer);
    room.botTimers = new Map();
  }
  // Call after every change. Bots wait while no person is connected.
  function think(room) {
    const g = room.game;
    if (!room.botTimers) room.botTimers = new Map();
    if (!g || g.finished || !people(room).some((p) => p.socketId)) return stop(room);
    for (const b of botsIn(room)) {
      const old = room.botTimers.get(b.id);
      const job = brain.pending(g, b.id, level(room));
      if (job && old && old.game === g && old.key === job.key) continue;
      if (old) clearTimeout(old.timer);
      room.botTimers.delete(b.id);
      if (!job) continue;
      const timer = setTimeout(() => {
        room.botTimers.delete(b.id);
        if (room.game !== g || g.finished || !brain.pending(g, b.id, level(room))) return;
        let err;
        try { err = brain.act(g, b.id, level(room), Date.now()); } catch (e) { err = e.stack; }
        // Never retry a refused move: that could loop. Turn timers cover the rest.
        if (err) { console.error('Bot move failed:', err); return; }
        afterAct(room);
      }, job.delay * SPEED);
      room.botTimers.set(b.id, { timer, game: g, key: job.key });
    }
  }

  // ctx() -> { room, me }
  function listen(socket, ctx, broadcast) {
    const host = (fn) => (msg) => {
      const { room, me } = ctx();
      if (!room || room.hostId !== me.id || room.game) return;
      const err = fn(room, msg || {});
      if (err) return socket.emit('errorMsg', err);
      broadcast(room);
    };
    socket.on('addBot', host(add));
    socket.on('removeBot', host(remove));
    socket.on('botLevel', host((room, { level: l }) => { if (LEVELS.includes(l)) room.botLevel = l; }));
  }

  const info = (room) => ({ count: botsIn(room).length, level: level(room), canAdd: people(room).length < maxPlayers });

  return { add, remove, makeSpace, seated, present, think, stop, listen, info };
};
module.exports.LEVELS = LEVELS;
