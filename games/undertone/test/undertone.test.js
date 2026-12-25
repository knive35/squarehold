'use strict';
const assert = require('assert');
const W = require('../words');
const { Undertone, OPTIONS, DEFAULTS, AWAY_GRACE } = require('../game');

const P = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
const ok = (e) => assert.strictEqual(e, null);
const w = (t) => { const i = W.find(t); assert.ok(i >= 0, t); return i; };
const say = (i) => W.words[i];

// ---------- word data ----------
assert.strictEqual(W.strength(1), 99.8);
assert.strictEqual(W.strength(12), 95);
assert.ok(W.strength(13) < 95);
for (let r = 2; r <= W.N; r++) assert.ok(W.strength(r) <= W.strength(r - 1));
assert.strictEqual(W.find('Rivers '), w('river'));
assert.strictEqual(W.find('colour'), w('color'));
assert.strictEqual(W.find('children'), w('child'));
assert.strictEqual(W.find('qwerty zz'), -1);
assert.strictEqual(W.find('__proto__'), -1);
assert.strictEqual(W.find('constructor'), W.words.indexOf('constructor'));
assert.strictEqual(W.suggest('bannana'), 'banana');
assert.ok(W.measure(w('guest'), w('host')) > 95);
assert.ok(W.measure(w('guest'), w('volcano')) < 60);
assert.strictEqual(W.measure(w('teacher'), w('schoolteacher')), null); // same root
assert.ok(W.measure(w('car'), w('carpet')) != null); // only looks alike
for (const list of [W.everyday, W.tricky]) { assert.ok(list.length > 300); for (const i of list) assert.ok(i < W.N); }
assert.ok(!W.everyday.some((i) => W.tricky.includes(i)));
{ // every dealt word has a clear signal to find, at the strictest setting
  for (const i of [...W.everyday, ...W.tricky].filter((_, k) => k % 25 === 0)) {
    const { order, rank } = W.row(i);
    assert.ok(W.strength(rank[order[3]]) >= 90 && !rank[i]);
    assert.ok(Math.abs(W.estimate(i, order[40]) - W.measure(i, order[40])) < 4);
  }
}

// ---------- a game with set words ----------
function begin(n, opts = {}, hidden = []) {
  const g = new Undertone(P(n), { seed: 7, deal: 'own', ...opts });
  g.start(0);
  const list = hidden.length ? hidden : ['guest', 'river', 'king', 'ghost', 'guitar', 'bank', 'road', 'winter'];
  for (let i = 0; i < n; i++) { ok(g.pick(`p${i}`, { word: list[i] })); ok(g.ready(`p${i}`, 10)); }
  assert.strictEqual(g.phase, 'send');
  return g;
}
const sender = (g) => `p${g.turn.sender}`;
const others = (g) => g.players.map((_, i) => i).filter((i) => i !== g.turn.sender).map((i) => `p${i}`);
const clearOne = (g, now) => { const r = W.row(g.turn.word); ok(g.signal(sender(g), { word: say(r.order.find((i) => !g.turn.signals.some((s) => s.word === i))) }, now)); };

// Dealing: five words each, no overlaps, one use per word.
{
  const g = new Undertone(P(8), { seed: 1, rounds: 3 });
  g.start(0);
  const all = g.players.flatMap((p) => p.hand);
  assert.strictEqual(new Set(all).size, 40);
  assert.ok(g.pick('p0', { word: say(g.players[1].hand[0]) })); // someone else's word
  assert.ok(g.ready('p0', 1)); // must pick first
  ok(g.pick('p0', { word: say(g.players[0].hand[2]) }));
  assert.ok(g.test('p0', { word: say(g.players[1].hand[0]), signal: 'tree' }).error);
  assert.ok(g.test('p0', { word: say(g.players[0].hand[0]), signal: 'tree' }).pct > 0);
  g.tick(g.phaseEnd); // nobody else picked: words are picked for them
  assert.strictEqual(g.phase, 'send');
  assert.strictEqual(g.players[0].word, g.players[0].hand[2]);
  assert.ok(g.players.every((p) => p.hand.includes(p.word)));
  assert.ok(g.test('p0', { word: say(g.players[0].hand[0]), signal: 'tree' }).error); // testing is over
}

// Secrets: only the sender sees the word, nobody sees guesses early.
{
  const g = begin(3);
  const s = g.turn.sender, word = say(g.turn.word), [a, b] = others(g);
  assert.strictEqual(g.state(sender(g)).turn.word, word);
  assert.strictEqual(g.state(a).turn.word, null);
  assert.strictEqual(g.state('nobody').turn.word, null);
  assert.ok(!JSON.stringify(g.state(a)).includes(`"${word}"`));
  clearOne(g, 100);
  assert.strictEqual(g.phase, 'guess');
  ok(g.guess(a, { words: ['volcano'] }, 200));
  assert.ok(!JSON.stringify(g.state(b)).includes('volcano'));
  assert.deepStrictEqual(g.state(a).turn.myGuess, ['volcano']);
  assert.ok(g.guess(a, { words: ['tree'] }, 201)); // locked
  assert.ok(g.guess(`p${s}`, { words: ['tree'] }, 201)); // own word
}

// Signals: rules, limits and the closest word when none is clear.
{
  const g = begin(3, { signals: 3 }, ['teacher', 'teacher', 'teacher']);
  const s = sender(g);
  assert.ok(g.signal(others(g)[0], { word: 'tree' }, 20));
  assert.ok(g.signal(s, { word: 'teacher' }, 20));
  assert.ok(g.signal(s, { word: 'schoolteacher' }, 20));
  assert.ok(g.signal(s, { word: 'xxxx' }, 20));
  ok(g.signal(s, { word: 'tree' }, 20));
  assert.ok(g.signal(s, { word: 'trees' }, 20)); // already sent
  ok(g.signal(s, { word: 'volcano' }, 20));
  assert.strictEqual(g.phase, 'send');
  ok(g.signal(s, { word: 'carpet' }, 20));
  assert.strictEqual(g.phase, 'guess');
  const last = g.turn.signals[3];
  assert.ok(last.auto && last.pct === 99.8);
}
{ // without the penalty nothing is added, unless nothing was sent at all
  const g = begin(2, { fallback: 'none' });
  ok(g.signal(sender(g), { word: 'volcano' }, 20)); ok(g.done(sender(g), 30));
  assert.strictEqual(g.turn.signals.length, 1);
  const h = begin(2, { fallback: 'none' });
  h.tick(h.phaseEnd);
  assert.strictEqual(h.turn.signals.length, 1);
  assert.strictEqual(h.phase, 'guess');
}

// Scoring: 1, 2, 3 for the sender; a right guess ends the turn; the last round counts double.
{
  const g = begin(3, { rounds: 2, finale: 'double' });
  const s = g.turn.sender, [a, b] = others(g);
  let now = 100;
  const miss = () => { clearOne(g, now += 10); ok(g.guess(a, { words: [] }, now += 10)); ok(g.guess(b, { words: [] }, now += 10)); };
  for (const total of [1, 3, 6]) {
    miss();
    assert.strictEqual(g.players[s].points, total);
    assert.strictEqual(g.phase, 'reveal');
    if (total < 6) { assert.strictEqual(g.state(a).turn.word, null); assert.strictEqual(g.state(a).turn.near, null); }
    if (total < 6) g.tick(g.phaseEnd);
  }
  assert.strictEqual(g.state(a).turn.word, say(g.turn.word));
  assert.strictEqual(g.state(a).turn.near.length, 10);
  ok(g.next('p0', now)); ok(g.next('p1', now)); ok(g.next('p2', now));
  assert.notStrictEqual(g.turn.sender, s);
  // Both guess right.
  const word = say(g.turn.word), s2 = g.turn.sender, before = g.players.map((p) => p.points);
  clearOne(g, now += 10);
  for (const id of others(g)) ok(g.guess(id, { words: [`${word}s`.replace(/ss$/, 's')] }, now += 10));
  g.players.forEach((p, i) => assert.strictEqual(p.points - before[i], i === s2 ? 0 : 1));
  assert.ok(g.turn.over);
  g.tick(g.phaseEnd);
  g.players.forEach((p) => { p.online = false; });
  while (g.roundNo === 1) g.tick(g.deadline);
  assert.strictEqual(g.worth, 2);
  g.players.forEach((p) => { p.online = true; });
  assert.ok(g.pick('p0', { word: 'guest' })); // used in round 1
  ['lamp', 'lawyer', 'fruit'].forEach((x, i) => { ok(g.pick(`p${i}`, { word: x })); ok(g.ready(`p${i}`, 1e7)); });
  const s3 = g.turn.sender, was = g.players[s3].points;
  clearOne(g, 1e7);
  for (const id of others(g)) ok(g.guess(id, { words: [] }, 1e7));
  assert.strictEqual(g.players[s3].points, was + 2);
}

// Extra guesses: one per hidden word, and they run out.
{
  const g = begin(2, { spares: 1 });
  const [a] = others(g), p = g.players[g.idx(a)];
  clearOne(g, 100);
  assert.ok(g.guess(a, { words: ['tree', 'xqzt'] }, 110)); // a refused guess costs nothing
  assert.strictEqual(p.spares, 1);
  assert.ok(g.guess(a, { words: [say(g.turn.signals[0].word)] }, 110)); // signals can't be the word
  ok(g.guess(a, { words: ['tree', say(g.turn.word)] }, 110));
  assert.strictEqual(p.spares, 0);
  assert.strictEqual(p.points, 1);
}
{
  const g = begin(2, { spares: 3 });
  const [a] = others(g);
  clearOne(g, 100); ok(g.guess(a, { words: ['tree', 'carpet'] }, 110));
  assert.strictEqual(g.state(a).turn.tried[0].pct, null); // only shown if the host says so
  g.tick(g.phaseEnd);
  clearOne(g, 1e5);
  assert.ok(g.guess(a, { words: ['lamp', 'fruit'] }, 1e5)); // one extra per word
  assert.ok(g.guess(a, { words: ['tree'] }, 1e5)); // already tried
}

// A sender who leaves only holds things up briefly, and can come back in time.
{
  const g = begin(3);
  g.setOnline(sender(g), false, 1000);
  g.tick(1000 + AWAY_GRACE - 1); assert.strictEqual(g.phase, 'send');
  g.setOnline(sender(g), true, 1000 + AWAY_GRACE - 1);
  g.tick(1000 + AWAY_GRACE + 10); assert.strictEqual(g.phase, 'send');
  g.setOnline(sender(g), false, 30000);
  g.tick(30000 + AWAY_GRACE); assert.strictEqual(g.phase, 'guess');
  // Guesses close once everyone still here is in.
  const [a, b] = others(g);
  ok(g.guess(a, { words: [] }, 46000)); g.setOnline(b, false, 46001);
  assert.strictEqual(g.phase, 'reveal');
}

// Bad input never throws.
{
  const g = begin(2);
  for (const m of [{}, { word: null }, { word: {} }, { word: 5 }, { word: ['tree'] }]) g.signal(sender(g), m, 50);
  if (g.phase === 'send') clearOne(g, 60);
  for (const m of [{}, { words: 'tree' }, { words: [{}, []] }, { words: [null] }]) g.guess(others(g)[0], m, 70);
  g.test('p0', {}); g.test('zz', {}); g.pick('zz', {});
}

// Bot-only games always end, whatever the options.
for (const deal of OPTIONS.deal) for (const skill of OPTIONS.skill) {
  const g = new Undertone([], { deal, skill, bots: 4, seed: 3, signals: 3, clear: skill === 'sharp' ? 98 : 90 });
  g.start(0);
  // Nobody here to press ready, so the pick clock runs out.
  let n = 0;
  while (!g.finished && n++ < 3000) g.tick(g.deadline);
  assert.ok(g.finished, `${deal} ${skill}`);
  assert.strictEqual(g.history.length, 4 * DEFAULTS.rounds);
  assert.ok(g.history.every((h) => h.word >= 0));
}

console.log('undertone: all tests passed');
