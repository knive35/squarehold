'use strict';
const assert = require('assert');
const L = require('../public/logic');
const { Sumstone, makeRound, mulberry32 } = require('../game');

const P = (k) => [...Array(k)].map((_, i) => ({ id: `p${i}`, name: `P${i}` }));
const ok = (e) => assert.strictEqual(e, null, e);
const st = (op, n, kin = 'sun') => ({ op, n, kin });
const val = (s, o) => { const v = L.value(s, o); return v.d === 1 ? v.n : v.n / v.d; };

// Maths: the first stone's sign is ignored; × and ÷ go first unless left-to-right.
{
  assert.strictEqual(val([st('*', 4), st('+', 5), st('*', 3)]), 19);
  assert.strictEqual(val([st('*', 4), st('+', 5), st('*', 3)], 'left'), 27);
  assert.strictEqual(val([st('-', 8), st('-', 2), st('/', 2)]), 7);
  assert.strictEqual(val([st('+', 9), st('/', 2), st('*', 4)]), 18); // 9 ÷ 2 × 4, exact fractions
  assert.ok(!L.hits([st('+', 7), st('/', 2), st('+', 1)], 4));
  assert.strictEqual(L.text([st('/', 7), st('*', 3), st('-', 9)]), '7 × 3 − 9');
  assert.strictEqual(L.key([7, 0, 2]), 'ACH');
  assert.ok(L.kinOk([st('+', 1, 'sun'), st('+', 1, 'sun'), st('+', 1, 'sun')]));
  assert.ok(L.kinOk([st('+', 1, 'sun'), st('+', 1, 'moon'), st('+', 1, 'earth')]));
  assert.ok(!L.kinOk([st('+', 1, 'sun'), st('+', 1, 'sun'), st('+', 1, 'moon')]));
}

// Every generated round's target has the right number of sets, and each set really works.
{
  const r = mulberry32(3);
  for (const answers of ['few', 'some', 'many']) for (const kin of [false, true]) for (const order of ['rules', 'left']) for (const ops of ['all', 'nodiv']) {
    const o = { answers, kin, order, ops };
    const x = makeRound(r, o);
    const band = { few: [1, 2], some: [3, 5], many: [6, 12] }[answers];
    assert.ok(x.sets.length >= band[0] && x.sets.length <= band[1]);
    if (ops === 'nodiv') assert.ok(x.tiles.every((t) => t.op !== '/'));
    for (const s of x.sets) {
      const stones = s.order.map((i) => x.tiles[i]);
      assert.ok(L.hits(stones, x.target, order));
      if (kin) assert.ok(L.kinOk(stones));
    }
    // And no other set reaches it.
    const all = L.solutions(x.tiles, o).get(x.target);
    assert.strictEqual(all.length, x.sets.length);
  }
}

// Fixed board for play tests.
function rig(g) {
  g.tiles = [st('*', 4), st('+', 5), st('*', 3), st('-', 2), st('/', 2), st('+', 1), st('*', 6), st('-', 9), st('+', 7), st('*', 8)];
  g.target = 19;
  g.sets = [...L.solutions(g.tiles, g.o).get(19)];
}

{
  const g = new Sumstone(P(2), { seed: 1, readyMs: 1000, revealMs: 2000, rounds: 2, roundSec: 60 });
  g.start(0);
  assert.strictEqual(g.phase, 'ready');
  assert.strictEqual(g.state('p0').tiles, null);
  assert.ok(g.buzz('p0', {}, 10));
  g.tick(1000);
  assert.strictEqual(g.phase, 'play');
  rig(g);
  const n = g.sets.length;
  assert.ok(n >= 2);
  // Buzz with three stones: 4 + 5 × 3 = 19.
  ok(g.buzz('p0', { tiles: [0, 1, 2] }, 2000));
  assert.strictEqual(g.players[0].score, 1);
  assert.strictEqual(g.found.length, 1);
  assert.strictEqual(g.holder, null);
  assert.strictEqual(g.roundEnd, 61000); // the clock paused for no time
  // Same set again: already found.
  ok(g.buzz('p1', {}, 3000));
  assert.ok(g.buzz('p0', {}, 3100)); // locked out while p1 answers
  ok(g.answer('p1', { tiles: [0, 1, 2] }, 3500));
  assert.strictEqual(g.players[1].score, -1);
  assert.strictEqual(g.event.kind, 'dup');
  assert.strictEqual(g.roundEnd, 61500); // paused 500ms while p1 answered
  // A wrong sum.
  ok(g.buzz('p1', { tiles: [3, 4, 5] }, 4000));
  assert.strictEqual(g.players[1].score, -2);
  assert.strictEqual(g.event.kind, 'wrong');
  // Answer time runs out.
  ok(g.buzz('p0', {}, 5000));
  g.tick(5000 + 10000);
  assert.strictEqual(g.event.kind, 'timeout');
  assert.strictEqual(g.players[0].score, 0);
  // Sealing too soon: −1 and benched.
  ok(g.buzz('p1', { kind: 'seal' }, 16000));
  assert.strictEqual(g.players[1].score, -3);
  assert.ok(g.players[1].benched);
  assert.ok(g.buzz('p1', {}, 16100));
  // Find the rest, then seal for +2 and the round ends.
  for (const s of g.sets.filter((x) => x.key !== 'ABC')) ok(g.buzz('p0', { tiles: s.order }, 17000));
  assert.strictEqual(g.players[0].score, n - 1);
  assert.strictEqual(g.phase, 'play'); // hidden count: the round doesn't end by itself
  ok(g.buzz('p0', { kind: 'seal' }, 18000));
  assert.strictEqual(g.players[0].score, n + 1);
  assert.strictEqual(g.phase, 'reveal');
  assert.deepStrictEqual(g.state('p0').missed, []);
  g.tick(20000);
  assert.strictEqual(g.round, 2);
  assert.ok(!g.players[1].benched);
  g.tick(21000);
  // Round 2 runs out of time: game over.
  g.tick(21000 + 60000);
  assert.strictEqual(g.phase, 'over');
  assert.ok(g.finished);
  assert.deepStrictEqual(g.winners, [0]);
  assert.strictEqual(g.state('p1').missed.length, g.sets.length);
}

// Count shown: the round ends when the last set is found, and sealing is off.
{
  const g = new Sumstone(P(1), { seed: 2, readyMs: 0, revealMs: 1000, rounds: 3, clue: 'count' });
  g.start(0); g.tick(0); rig(g);
  assert.strictEqual(g.state('p0').left, g.sets.length);
  assert.ok(g.buzz('p0', { kind: 'seal' }, 10));
  for (const s of g.sets) ok(g.buzz('p0', { tiles: s.order }, 100));
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.endWhy, 'all');
}

// Kin rule: a right sum with two alike kins doesn't count.
{
  const g = new Sumstone(P(1), { seed: 2, readyMs: 0, kin: true });
  g.start(0); g.tick(0);
  g.tiles = [st('*', 4, 'sun'), st('+', 5, 'sun'), st('*', 3, 'moon'), ...[...Array(7)].map(() => st('+', 1, 'earth'))];
  g.target = 19; g.sets = [];
  ok(g.buzz('p0', { tiles: [0, 1, 2] }, 100));
  assert.strictEqual(g.event.kind, 'kin');
  assert.strictEqual(g.players[0].score, -1);
}

// Bots play a whole game by themselves and the clock always moves on.
for (const skill of ['novice', 'sharp', 'genius']) for (const clue of ['hidden', 'count']) {
  const g = new Sumstone([], { seed: 9, bots: 3, skill, clue, rounds: 3, roundSec: 60 });
  g.start(0);
  let now = 0;
  for (let i = 0; i < 5000 && !g.finished; i++) {
    const t = g.deadline;
    assert.ok(t != null && t >= now, 'deadline moves forward');
    now = t; g.tick(now);
  }
  assert.ok(g.finished, `${skill}/${clue} finished`);
  const total = g.players.reduce((a, p) => a + p.right, 0);
  assert.ok(total > 0, 'bots found sets');
}

console.log('sumstone tests passed');
