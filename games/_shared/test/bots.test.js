'use strict';
// Bots in every game whose bots sit in the room: full bot games at each skill, then a person
// against bots through the real server code.
process.env.BOT_SPEED = '0';
const assert = require('assert');
const { EventEmitter } = require('events');
const { isWord } = require('../../hangman/words');

const G = (id) => require(`../../${id}/game`);
const people = (n) => [...Array(n)].map((_, i) => ({ id: `p${i}`, name: `P${i}` }));
const touch = (g) => g.touch(0);
const GAMES = {
  squarehold: { min: 2, sizes: [2, 6], make: (p) => new (G('squarehold').Game)(p, { size: 20, rounds: 6 }) },
  gomoku: { min: 2, sizes: [2, 2], make: (p, k) => new (G('gomoku').Gomoku)(p, { blind: !!(k % 2), exactFive: !!(k % 2) }) },
  morris: { min: 2, sizes: [2, 2], make: (p, k) => new (G('morris').Morris)(p, { flying: !(k % 2) }) },
  hangman: { min: 2, sizes: [2, 2], make: (p, k) => new (G('hangman').HangmanDuel)(p, { length: k % 2 ? 10 : 4, isWord }) },
  fleetfall: { min: 2, sizes: [2, 2], make: (p, k) => new (G('fleetfall').Fleetfall)(p, { noTouch: !!(k % 2) }) },
  // Rounds with answers nobody remembered end on the clock, so timeouts are normal here.
  hexrecall: { min: 2, sizes: [2, 6], clock: true, make: (p) => new (G('hexrecall').Hexrecall)(p, { rounds: 3 }), start: (g) => g.start(0) },
  // The pause after each hand is a timer too.
  twentyorone: { min: 2, sizes: [2, 6], clock: true, make: (p) => new (G('twentyorone').TwentyOrOne)(p, { maxHands: 6 }), start: (g) => g.startHand(0) },
  driftlands: { min: 2, sizes: [2, 4], make: (p, k) => new (G('driftlands').Driftlands)(p, { map: k % 2 ? 'twin' : 'cove' }), start: touch },
  nightheist: { min: 3, sizes: [3, 14], make: (p) => new (G('nightheist').NightHeist)(p, {}), start: touch },
  cornerstone: { min: 2, sizes: [2, 4], make: (p, k) => new (G('cornerstone').Cornerstone)(p, { size: 14, board: k % 2 ? 'diamond' : 'meadow' }), start: touch },
  fivefold: { min: 2, sizes: [2, 12], make: (p) => new (G('fivefold').Fivefold)(p, {}), start: touch },
};

// Whole games between bots, on a pretend clock.
function play(id, def, n, level, k) {
  const brain = require(`../../${id}/bot`), g = def.make(people(n), k), label = `${id} ${n}p ${level}`;
  let now = 0;
  if (def.start) def.start(g);
  for (let step = 0; !g.finished; step++) {
    assert(step < 4000, `${label}: never finishes`);
    let next = null;
    for (const p of people(n)) { const j = brain.pending(g, p.id, level); if (j && (!next || j.delay < next.delay)) next = { ...j, id: p.id }; }
    const due = g.wakeAt ? g.wakeAt() : g.deadline;
    if (next && (due == null || now + next.delay < due)) {
      now += next.delay;
      const err = brain.act(g, next.id, level, now);
      assert(!err, `${label}: illegal move, ${err}`);
    } else {
      assert(def.clock && due != null, `${label}: nobody moves in phase ${g.phase}`);
      now = due;
      g.tick(now);
    }
  }
}
for (const [id, def] of Object.entries(GAMES)) {
  for (const level of ['easy', 'normal', 'hard']) def.sizes.forEach((n, k) => play(id, def, n, level, k));
  console.log(`ok ${id}: bot games finish at every skill`);
}

// Bots may not peek: hiding what they could not know must not break them.
{
  const { choose } = require('../../hangman/bot');
  const view = { pattern: ['c', null, 't', null], guessed: ['c', 't', 'e'], wrong: ['e'], wordGuesses: [], misses: 1 };
  for (const level of ['normal', 'hard']) { const c = choose(view, 4, level); assert(!view.guessed.includes(c)); }
  const { Gomoku } = G('gomoku'), five = require('../../gomoku/bot').choose;
  const g = new Gomoku(people(2));
  for (const [r, c] of [[7, 7], [0, 0], [7, 8], [0, 2], [7, 9], [0, 4], [7, 10]]) g.place(g.current.id, r, c);
  for (const level of ['normal', 'hard']) assert([6, 11].includes(five(g, 'p1', level)[1]), 'blocks a four');
  console.log('ok bots block and guess sensibly');
}

// A pretend Socket.IO namespace.
function connect(id) {
  const io = new EventEmitter(), sockets = new Map();
  io.to = (sid) => ({ emit: (ev, msg) => sockets.get(sid)?.sent(ev, msg) });
  const { rooms } = require(`../../${id}/server`)(io);
  let k = 0;
  const join = () => {
    const s = new EventEmitter(), send = s.emit.bind(s);
    s.id = `s${k++}`; s.join = () => {}; s.leave = () => {}; s.errors = [];
    s.sent = (ev, msg) => { if (ev === 'errorMsg') s.errors.push(msg); else if (ev === 'room') s.view = msg; else if (ev === 'joined') s.joined = msg; };
    s.emit = (ev, msg) => { s.sent(ev, msg); return true; };
    s.say = send;
    sockets.set(s.id, s);
    io.emit('connection', s);
    return s;
  };
  return { rooms, join };
}
const until = async (test, label) => {
  for (let i = 0; i < 600; i++) { if (test()) return; await new Promise((r) => setTimeout(r, 5)); }
  assert.fail(`timed out: ${label}`);
};

(async () => {
  for (const [id, def] of Object.entries(GAMES)) {
    const { rooms, join } = connect(id);
    const host = join();
    host.say('create', { name: 'Ann' });
    const room = rooms.get(host.joined.code), list = () => room.people || room.players;
    const views = () => host.view.people || host.view.players;
    const max = def.sizes[1];
    for (let k = 1; k < max; k++) host.say('addBot');
    assert.strictEqual(host.errors.length, 0);
    assert.strictEqual(list().length, max);
    assert(views().every((p) => p.online) && !host.view.bots.canAdd);
    host.say('addBot');
    assert.strictEqual(host.errors.length, 1, 'no more seats');

    // A friend takes a bot's seat; guests can't manage bots.
    const guest = join();
    guest.say('join', { code: host.joined.code, name: 'Bo' });
    assert.strictEqual(list().length, max, 'friend replaces a bot');
    assert.strictEqual(list().filter((p) => p.bot).length, max - 2);
    guest.say('addBot'); guest.say('removeBot'); guest.say('botLevel', { level: 'hard' });
    assert.strictEqual(host.view.bots.level, 'normal');
    guest.say('leave');
    host.say('botLevel', { level: 'hard' });
    host.say('botLevel', { level: 'silly' });
    assert.strictEqual(host.view.bots.level, 'hard');
    while (list().length > 1) host.say('removeBot');
    for (let k = 1; k < def.min; k++) host.say('addBot');

    // The person's moves come from the same brain; every bot must answer by itself.
    host.say('start');
    assert(room.game, `${id}: starts with one person and bots`);
    const g = room.game, me = list().find((p) => !p.bot).id, brain = require(`../../${id}/bot`), act = brain.act;
    let theirs = 0;
    brain.act = (gg, who, ...rest) => { if (who !== me) theirs++; return act(gg, who, ...rest); };
    // Reconnecting makes the server send the room again, as it does after a real move.
    const refresh = () => { host.say('disconnect'); host.say('join', { code: host.joined.code, token: me }); };
    const human = setInterval(() => {
      if (g.finished) return;
      if (id === 'hexrecall') { // sit back, but skip the memorizing wait
        if (g.phase === 'memorize') { g.tick(g.endsAt); refresh(); }
      } else if (brain.pending(g, me, 'normal')) {
        const err = act(g, me, 'normal', Date.now());
        assert(!err, err);
        refresh();
      }
    }, 2);
    await until(() => g.finished || theirs >= (id === 'hexrecall' ? 2 : 4), `${id} bots keep moving`);
    clearInterval(human);
    brain.act = act;
    // Everyone leaves: bots stop rather than playing on alone.
    host.say('disconnect');
    assert.strictEqual(room.botTimers.size, 0, `${id}: bots wait when nobody is there`);
    clearTimeout(room.timer); clearTimeout(room.reaper);
    console.log(`ok ${id}: lobby controls and play against a person`);
  }
  console.log('bots: all tests passed');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
