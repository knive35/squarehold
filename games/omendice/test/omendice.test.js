'use strict';
const assert = require('assert');
const { OmenDice, evaluate, moonScore, cmpKey, percentile } = require('../game');

const P = (k) => [...Array(k)].map((_, i) => ({ id: `p${i}`, name: `P${i}` }));
const ok = (e) => assert.strictEqual(e, null, e);
const beats = (a, b, wrap) => cmpKey(evaluate(a, wrap).key, evaluate(b, wrap).key) > 0;

// Hands and their order.
{
  assert.strictEqual(evaluate([4, 4, 4]).label, 'Triple 4s');
  assert.strictEqual(evaluate([3, 5, 4]).label, 'Run to 5');
  assert.strictEqual(evaluate([2, 6, 2]).label, 'Pair of 2s');
  assert.strictEqual(evaluate([1, 6, 3]).label, '6 high');
  assert.ok(beats([1, 1, 1], [4, 5, 6]));            // triple beats run
  assert.ok(beats([1, 2, 3], [6, 6, 5]));            // run beats pair
  assert.ok(beats([2, 2, 1], [6, 5, 3]));            // pair beats single
  assert.ok(beats([5, 5, 1], [4, 4, 6]));            // higher pair first
  assert.ok(beats([5, 5, 3], [5, 5, 2]));            // then the odd die
  assert.ok(beats([6, 4, 2], [6, 4, 1]));            // singles, highest first
  assert.strictEqual(cmpKey(evaluate([6, 4, 1]).key, evaluate([1, 6, 4]).key), 0);
  // 6 and 1 aren't next to each other unless wrap-round runs are on, and then they rank lowest.
  assert.strictEqual(evaluate([5, 6, 1]).kind, 'single');
  assert.strictEqual(evaluate([5, 6, 1], true).kind, 'run');
  assert.strictEqual(evaluate([6, 1, 2], true).kind, 'run');
  assert.ok(beats([1, 2, 3], [6, 1, 2], true) && beats([6, 1, 2], [5, 6, 1], true) && beats([5, 6, 1], [6, 6, 5], true));
  assert.ok(percentile([6, 6, 6]) > percentile([2, 3, 4]) && percentile([2, 3, 4]) > percentile([6, 5, 3]));
}

// Moon cards.
{
  assert.deepStrictEqual(moonScore(0, 'new', 40), { hit: true, score: 40 });
  assert.deepStrictEqual(moonScore(0, 'crescent', 40), { hit: false, score: 0 });
  assert.deepStrictEqual(moonScore(6.5, 'crescent', 40), { hit: true, score: 13 });
  assert.deepStrictEqual(moonScore(7, 'half', 40), { hit: true, score: 14 });
  assert.deepStrictEqual(moonScore(10, 'half', 40), { hit: true, score: 20 });
  assert.deepStrictEqual(moonScore(10.5, 'full', 40), { hit: true, score: 21 });
  assert.deepStrictEqual(moonScore(9, 'full', 40), { hit: false, score: 9 });
}

// Rig dice: set values for each player (bones then veiled).
function rig(g, sets) { sets.forEach((vals, s) => vals.forEach((v, i) => { g.players[s].dice[i].v = v; })); }

// A full round with 4 players, in turn: order, hidden veiled dice, ties and moons.
{
  const g = new OmenDice(P(4), { turnSec: 0, seed: 7, revealMs: 1000, roundMs: 1000, rounds: 1 });
  g.start(0);
  assert.strictEqual(g.phase, 'moon');
  assert.strictEqual(g.players[0].dice.length, 11);
  // Others see my bone dice but not my veiled ones.
  const view = g.state('p1').players[0].dice;
  assert.ok(view.slice(0, 9).every((d) => d.v != null) && view.slice(9).every((d) => d.v == null));
  assert.ok(g.state('p0').players[0].dice.every((d) => d.v != null));
  assert.strictEqual(g.state('p1').players[0].moon, null);
  rig(g, [
    [6, 6, 6, 5, 5, 5, 1, 2, 4, 6, 3],
    [1, 2, 3, 2, 3, 4, 1, 1, 2, 5, 6],
    [6, 6, 6, 4, 4, 4, 2, 2, 3, 5, 1],
    [1, 3, 5, 1, 3, 5, 2, 4, 6, 1, 3],
  ]);
  ok(g.chooseMoon('p0', 'full', 0));
  assert.strictEqual(g.chooseMoon('p0', 'new', 0), 'Your moon is already set');
  ok(g.chooseMoon('p1', 'half', 0));
  ok(g.chooseMoon('p2', 'crescent', 0));
  ok(g.chooseMoon('p3', 'new', 0));
  assert.strictEqual(g.phase, 'cast');
  assert.strictEqual(g.castNo, 1);
  const first = g.turn;
  const other = g.players[(first + 1) % 4].id;
  if (g.order[0] !== (first + 1) % 4) assert.strictEqual(g.castDice(other, [0, 1, 2], 0), 'Wait for your turn');
  // Cast 1: P0 and P2 tie with Triple 6s; P1 runs; P3 sits at the bottom.
  const plays = { p0: [0, 1, 2], p1: [0, 1, 2], p2: [0, 1, 2], p3: [0, 1, 2] };
  for (const s of g.order.slice()) {
    const id = g.players[s].id;
    assert.strictEqual(g.castDice(id, [0, 0, 1], 0), 'Pick three of your unused dice');
    ok(g.castDice(id, plays[id], 0));
  }
  assert.strictEqual(g.phase, 'reveal');
  const r1 = g.casts[0].rows;
  assert.deepStrictEqual(r1.map((r) => r.pts), [4.5, 1, 4.5, 0]); // (6 + 3) / 2 each, rounded down to a half
  assert.deepStrictEqual(r1.map((r) => r.place), [1, 3, 1, 4]);
  // Next cast leads with the tied winners (higher total, then old order).
  g.tick(1000);
  assert.strictEqual(g.castNo, 2);
  assert.ok([0, 2].includes(g.order[0]) && [0, 2].includes(g.order[1]) && g.order[3] === 3);
  // Cast 2: P0 triple 5s, P2 triple 4s, P1 2-3 and a veiled 5, P3 1-3-5.
  // P1 uses a veiled die: others see an eye until everyone has cast.
  const plays2 = { p0: [3, 4, 5], p1: [3, 4, 9], p2: [3, 4, 5], p3: [3, 4, 5] };
  for (const s of g.order.slice()) {
    const id = g.players[s].id;
    ok(g.castDice(id, plays2[id], 1000));
    if (id === 'p1' && g.phase === 'cast') {
      const seen = g.state('p0').players[1];
      assert.deepStrictEqual(seen.cast.dice, [3, 4, 9]);
      assert.strictEqual(seen.dice[9].v, null);
    }
  }
  const r2 = g.casts[1].rows;
  assert.deepStrictEqual(r2.map((r) => r.label), ['Triple 5s', '5 high', 'Triple 4s', '5 high']);
  assert.deepStrictEqual(r2.map((r) => r.pts), [6, 1, 3, 0]); // 5-3-2 beats 5-3-1
  assert.strictEqual(g.state('p0').players[1].dice[9].v, 5); // shown once cast
  g.tick(2000);
  // Cast 3.
  const plays3 = { p0: [6, 7, 8], p1: [5, 6, 7], p2: [6, 7, 8], p3: [6, 7, 8] };
  for (const s of g.order.slice()) ok(g.castDice(g.players[s].id, plays3[g.players[s].id], 2000));
  assert.deepStrictEqual(g.casts[2].rows.map((r) => r.label), ['4 high', 'Pair of 1s', 'Pair of 2s', '6 high']);
  g.tick(3000);
  assert.strictEqual(g.phase, 'roundEnd');
  const rr = g.roundResult.rows;
  assert.deepStrictEqual(rr.map((r) => r.pts), [10.5, 5, 13.5, 1]);
  assert.deepStrictEqual(rr.map((r) => r.hit), [true, false, false, false]);
  assert.deepStrictEqual(rr.map((r) => r.score), [21, 5, 13.5, 1]);
  // Moons and leftover veiled dice are open now.
  assert.strictEqual(g.state('p1').players[0].moon, 'full');
  assert.strictEqual(g.state('p1').players[0].dice[10].v, 3);
  g.tick(4000);
  assert.ok(g.finished);
  assert.deepStrictEqual(g.winners, [0]);
}

// New Moon jackpot with two players and the auto bonus (20).
{
  const g = new OmenDice(P(2), { turnSec: 0, seed: 1, revealMs: 10, roundMs: 1000, rounds: 1, veiled: 0 });
  g.start(0);
  assert.strictEqual(g.bonus, 20);
  assert.strictEqual(g.players[0].dice.length, 9);
  rig(g, [[1, 2, 4, 1, 2, 4, 1, 2, 4], [6, 6, 6, 6, 6, 6, 6, 6, 6]]);
  ok(g.chooseMoon('p0', 'new', 0));
  ok(g.chooseMoon('p1', 'full', 0));
  for (let c = 0; c < 3; c++) {
    for (const s of g.order.slice()) ok(g.castDice(g.players[s].id, g.players[s].dice.map((d, i) => i).filter((i) => !g.players[s].dice[i].used).slice(0, 3), c * 100));
    g.tick(c * 100 + 50);
  }
  assert.strictEqual(g.phase, 'roundEnd');
  assert.deepStrictEqual(g.roundResult.rows.map((r) => r.score), [20, 36]);
}

// Sealed casts: nobody sees anyone else's dice until the cast resolves.
{
  const g = new OmenDice(P(3), { turnSec: 0, seed: 2, order: 'sealed', revealMs: 10, roundMs: 10 });
  g.start(0);
  for (const p of g.players) ok(g.chooseMoon(p.id, 'half', 0));
  assert.strictEqual(g.turn, -1);
  ok(g.castDice('p2', [0, 1, 2], 0));
  const v = g.state('p0').players[2];
  assert.deepStrictEqual(v.cast, { ready: true });
  assert.ok(v.dice.every((d) => !d.used));
  assert.ok(g.state('p2').players[2].dice[0].used);
  ok(g.castDice('p0', [0, 1, 2], 0));
  ok(g.castDice('p1', [0, 1, 2], 0));
  assert.strictEqual(g.phase, 'reveal');
}

// Bots fill seats, idle players time out, and whole games finish for every table size.
for (const n of [2, 3, 4, 5, 6]) {
  const g = new OmenDice(P(1), { bots: n - 1, turnSec: 30, seed: n, rounds: 3, veiled: n % 3, wrap: n === 4, order: n === 5 ? 'sealed' : 'leader' });
  g.start(0);
  assert.strictEqual(g.players.length, n);
  let now = 0, steps = 0;
  while (!g.finished && steps++ < 500) { now = g.deadline; assert.ok(now != null); g.tick(now); }
  assert.ok(g.finished, `game with ${n} finished`);
  assert.strictEqual(g.rounds.length, 3);
  for (const p of g.players) {
    assert.strictEqual(p.history.length, 3);
    assert.strictEqual(p.dice.filter((d) => d.used).length, 9);
  }
  const best = Math.max(...g.players.map((p) => p.total));
  assert.ok(g.winners.every((i) => g.players[i].total === best));
}

// An offline player is played for quickly.
{
  const g = new OmenDice(P(2), { turnSec: 0, seed: 4 });
  g.start(0);
  assert.strictEqual(g.deadline, null);
  g.setOnline('p1', false, 100);
  assert.strictEqual(g.deadline, 700);
  g.tick(700);
  assert.ok(g.players[1].moon);
}

console.log('omendice ok');
