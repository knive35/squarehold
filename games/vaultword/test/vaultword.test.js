'use strict';
const assert = require('assert');
const L = require('../public/logic');
const { Vaultword, AWAY_GRACE } = require('../game');

const ok = (e) => assert.strictEqual(e, null, e);
const P = (k) => [...Array(k)].map((_, i) => ({ id: `p${i}`, name: `P${i}` }));
function rng(a) { return () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; }; }
const fast = { readyMs: 10, revealMs: 10 };
const opened = (k, o) => { const g = new Vaultword(P(k), { ...fast, seed: 5, ...o }); g.start(0); g.tick(10); assert.strictEqual(g.phase, 'play'); return g; };
const wrongFor = (g) => L.COMBOS.find((m) => m.join() !== g.round.code.join());
const crack = (g, id, now) => { ok(g.buzz(id, now)); ok(g.answer(id, { cards: g.round.code.slice().reverse() }, now + 100)); };

// Every vault has exactly one code, at every level and number range.
{
  const rand = rng(42);
  for (const level of ['easy', 'normal', 'hard']) {
    for (const maxNumber of [26, 40]) {
      for (let k = 0; k < 12; k++) {
        const r = L.makeRound({ level, maxNumber }, rand);
        assert.strictEqual(r.cards.length, 26);
        assert.strictEqual(new Set(r.cards.map((c) => c.n)).size, 26);
        assert.ok(r.cards.every((c) => c.n >= 1 && c.n <= maxNumber));
        for (const key of ['c', 's']) {
          const n = {};
          for (const c of r.cards) n[c[key]] = (n[c[key]] || 0) + 1;
          assert.strictEqual(new Set(Object.values(n)).size, 4, 'frequencies must not tie');
        }
        assert.deepStrictEqual(L.solve(r.cards, r.clues), [r.code]);
        assert.ok(r.clues.length >= 5 && r.clues.length <= L.LEVELS[level].max);
        assert.ok(r.clues.every((q) => !/undefined|NaN/.test(L.text(q) + L.why(L.view(r.cards, r.code), q))));
      }
    }
  }
}

// Each clue type against cards worked out by hand.
{
  const cards = [[3, 'pink', 'star'], [9, 'pink', 'star'], [4, 'pink', 'circle'], [10, 'blue', 'circle'], [20, 'blue', 'star'], [25, 'green', 'square'], [2, 'amber', 'triangle']]
    .map(([n, c, s], i) => ({ l: L.LETTERS[i], n, c, s }));
  const ctx = L.context(cards);
  assert.strictEqual(ctx.c[0], 'pink');
  assert.strictEqual(ctx.s[0], 'star');
  const v = L.view(cards, [4, 0, 3, 1]); // A3 pink star, B9 pink star, D10 blue circle, E20 blue star
  const T = (q) => L.test(v, q, ctx);
  assert.strictEqual(v.sum, 42);
  assert.ok(T({ t: 'sum', op: 'eq', x: 42 }) && T({ t: 'sum', op: 'max', x: 42 }) && !T({ t: 'sum', op: 'min', x: 43 }));
  assert.ok(T({ t: 'kinds', k: 'c', x: 2 }) && T({ t: 'kinds', k: 's', x: 2 }));
  assert.ok(T({ t: 'diff', i: 1, j: 3, x: 11 }) && T({ t: 'pair', i: 0, j: 1, op: 'eq', x: 12 }));
  assert.ok(T({ t: 'product', i: 0, j: 3, op: 'max', x: 60 }) && !T({ t: 'product', i: 0, j: 3, op: 'max', x: 50 }));
  assert.ok(T({ t: 'ends', op: 'min', x: 23 }) && !T({ t: 'ends', op: 'min', x: 24 }));
  assert.ok(T({ t: 'freq', r: 0, k: 'c', f: 0 }) && !T({ t: 'freq', r: 3, k: 'c', f: 0 }));
  assert.ok(T({ t: 'place', i: 3, r: 3 }) && T({ t: 'even', x: 2 }));
  assert.ok(T({ t: 'same', i: 0, j: 1, k: 'c', y: true }) && T({ t: 'same', i: 1, j: 2, k: 's', y: false }));
  assert.ok(T({ t: 'is', i: 2, k: 's', x: 'circle' }));
}

// Nothing leaks: no cards before the vault opens, no code until it is over.
{
  const g = new Vaultword(P(2), { ...fast, seed: 1 });
  g.start(0);
  assert.strictEqual(g.state('p0').cards, null);
  assert.deepStrictEqual(g.state('p0').clues, []);
  g.tick(10);
  const s = g.state('p0');
  assert.strictEqual(s.cards.length, 26);
  assert.strictEqual(s.result, null);
  assert.ok(!('code' in s) && !JSON.stringify(s).includes('"code"'));
}

// Buzzing: one at a time, wrong shuts you out, the vault clock pauses.
{
  const g = opened(3, { mode: 'race', roundSec: 120 });
  assert.strictEqual(g.phaseEnd, 120010);
  assert.ok(g.answer('p0', { cards: g.round.code }, 50)); // must buzz first
  ok(g.buzz('p0', 20010));
  assert.ok(g.buzz('p1', 20020));
  assert.ok(g.answer('p1', { cards: g.round.code }, 20030));
  assert.ok(g.answer('p0', { cards: [1, 1, 2, 3] }, 20030)); // malformed doesn't use up the try
  ok(g.answer('p0', { cards: wrongFor(g) }, 25010));
  assert.strictEqual(g.phase, 'play');
  assert.strictEqual(g.phaseEnd, 125010);
  assert.strictEqual(g.round.out[0], 'wrong');
  assert.ok(g.buzz('p0', 26000));
  assert.strictEqual(g.players[0].points, 0);
  crack(g, 'p1', 30010); // letters in any order
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.players[1].points, 1);
  assert.strictEqual(g.result.ms, 25000); // the 5 seconds p0 spent answering don't count
  assert.strictEqual(g.result.why.length, g.round.clues.length);
}

// Answer time running out counts as a miss; minus option takes a point; all out closes the vault.
{
  const g = opened(2, { mode: 'race', wrong: 'minus', roundSec: 0 });
  assert.strictEqual(g.deadline, null);
  ok(g.buzz('p0', 100));
  g.tick(100 + 10000);
  assert.strictEqual(g.round.out[0], 'time');
  assert.strictEqual(g.players[0].points, -1);
  ok(g.pass('p1', 11000));
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.result.seat, null);
  assert.strictEqual(g.players[1].points, 0); // passing is free
  const n = g.roundNo;
  ok(g.next('p0', 11001)); assert.strictEqual(g.roundNo, n);
  ok(g.next('p1', 11002)); assert.strictEqual(g.roundNo, n + 1);
}

// Vault clock.
{
  const g = opened(2, { mode: 'race', roundSec: 120 });
  g.tick(120010);
  assert.strictEqual(g.result.how, 'time');
}

// Escape: solvers leave, the last one is trapped.
{
  const g = opened(4, { mode: 'escape' });
  let t = 1000;
  for (const id of ['p2', 'p0', 'p3']) {
    if (g.phase !== 'play') { g.tick(g.deadline); g.tick(g.deadline); t = g.round.openedAt + 1000; }
    crack(g, id, t);
    if (!g.finished) { assert.ok(g.escaped.includes(g.idx(id))); }
  }
  assert.ok(g.finished);
  assert.deepStrictEqual(g.standing, [2, 0, 3, 1]);
  assert.deepStrictEqual(g.winners, [2]);
  assert.deepStrictEqual(g.trapped, [1]);
}
{
  const g = opened(3, { mode: 'escape' });
  crack(g, 'p1', 500);
  g.tick(g.deadline); g.tick(g.deadline);
  assert.strictEqual(g.phase, 'play');
  assert.ok(g.buzz('p1', g.round.openedAt + 5)); // out safely, can't play on
  for (let k = 0; k < 3; k++) { // three unopened vaults in a row end it
    g.tick(g.deadline); // clock
    if (!g.finished) { g.tick(g.deadline); g.tick(g.deadline); }
  }
  assert.ok(g.finished);
  assert.deepStrictEqual(g.trapped, [0, 2]);
}

// Two players can't play escape; one player practises a fixed number of vaults.
{
  assert.strictEqual(new Vaultword(P(2), {}).o.mode, 'race');
  const g = opened(1, { target: 3 });
  for (let k = 0; k < 3; k++) { if (g.phase !== 'play') { g.tick(g.deadline); g.tick(g.deadline); } if (k === 1) ok(g.pass('p0', g.round.openedAt + 1)); else crack(g, 'p0', g.round.openedAt + 1); }
  assert.ok(g.finished);
  assert.strictEqual(g.players[0].solved, 2);
}

// A reload doesn't close the vault; staying away does.
{
  const g = opened(1, { roundSec: 0 });
  g.setOnline('p0', false, 1000);
  g.tick(5000); g.setOnline('p0', true, 5000);
  g.tick(5000 + AWAY_GRACE * 2);
  assert.strictEqual(g.phase, 'play');
  g.setOnline('p0', false, 90000);
  g.tick(90000 + AWAY_GRACE);
  assert.strictEqual(g.phase, 'reveal');
}

// Bot-only play always ends, in both modes and at every skill.
for (const mode of ['escape', 'race']) for (const skill of ['easy', 'normal', 'sharp']) for (let seed = 0; seed < 4; seed++) {
  const g = new Vaultword(P(1), { mode, skill, bots: 4, seed });
  g.start(0);
  let n = 0;
  while (!g.finished && n++ < 2000) g.tick(g.deadline);
  assert.ok(g.finished, `${mode} ${skill} ${seed}`);
}

console.log('vaultword: all tests passed');
