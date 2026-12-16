'use strict';
const assert = require('assert');
const L = require('../public/logic');
const { Drystone, resolve } = require('../game');

const ok = (e) => assert.strictEqual(e, null, e);
const S0 = (N, pieces) => ({ N, walls: new Map(), pieces, breakOn: false, breaksUsed: [false, false] });

// Movement: 0 to 2 steps, one turn allowed, blocked by walls and other shepherds.
{
  const S = S0(5, [{ owner: 0, cell: 12 }, { owner: 1, cell: 13 }]);
  const r = L.reach(S, 0);
  assert.ok(r.has(12));                         // stay
  assert.ok(r.has(2) && r.has(22) && r.has(10)); // two straight
  assert.ok(r.has(6) && r.has(18));             // one turn
  assert.ok(!r.has(13) && !r.has(14));          // can't enter or pass a shepherd
  assert.ok(r.has(8));                          // round the shepherd via 7
  assert.strictEqual(r.size, 1 + 3 + 7);
  S.walls.set(L.ekey(12, 7), 1);
  const r2 = L.reach(S, 0);
  assert.ok(!r2.has(7) && !r2.has(2));
  assert.ok(r2.has(6));                         // via 11
}

// Areas and owners.
{
  const S = S0(3, [{ owner: 0, cell: 0 }, { owner: 1, cell: 8 }]);
  let reg = L.regions(S);
  assert.strictEqual(reg.list.length, 1);
  assert.strictEqual(reg.list[0].owner, -2);
  // Wall off the corner square 0.
  S.walls.set(L.ekey(0, 1), 0); S.walls.set(L.ekey(0, 3), 0);
  reg = L.regions(S);
  assert.strictEqual(reg.list.length, 2);
  assert.ok(!L.contested(S, reg));
  const sc = L.score(S, 2);
  assert.deepStrictEqual(sc.map((x) => x.area), [1, 8]);
  assert.deepStrictEqual(L.winners(sc), [1]);
}

// Shared areas score nothing during play, but one square per shepherd if play gets stuck.
{
  const S = S0(3, [{ owner: 0, cell: 0 }, { owner: 1, cell: 8 }]);
  assert.deepStrictEqual(L.score(S, 2).map((x) => x.area), [0, 0]);
  assert.deepStrictEqual(L.score(S, 2, true).map((x) => x.area), [1, 1]);
}

// Move checks: must build on an open side, only active shepherds, breaks.
{
  const S = S0(4, [{ owner: 0, cell: 0 }, { owner: 1, cell: 15 }]);
  assert.match(L.check(S, 0, { piece: 0, to: 0, wall: 'n' }), /wall/);
  ok(L.check(S, 0, { piece: 0, to: 0, wall: 'e' }));
  assert.match(L.check(S, 0, { piece: 1, to: 15, wall: 'n' }), /your/);
  assert.match(L.check(S, 0, { piece: 0, to: 10, wall: 'n' }), /2 squares/);
  const { S: T, wall } = L.apply(S, 0, { piece: 0, to: 1, wall: 's' });
  assert.deepStrictEqual(wall, [1, 5]);
  assert.strictEqual(T.pieces[0].cell, 1);
  assert.strictEqual(S.pieces[0].cell, 0); // old state untouched
  // Break: wall right of shepherd 0 at 1, break it and walk through.
  T.walls.set(L.ekey(1, 2), 1);
  T.breakOn = true;
  assert.match(L.check(T, 0, { piece: 0, to: 3, wall: 's' }), /2 squares/);
  ok(L.check(T, 0, { piece: 0, to: 3, wall: 's', brk: 'e' }));
  const U = L.apply(T, 0, { piece: 0, to: 3, wall: 's', brk: 'e' }).S;
  assert.ok(U.breaksUsed[0] && !U.walls.has(L.ekey(1, 2)));
  assert.match(L.check(U, 0, { piece: 0, to: 3, wall: 'w', brk: 's' }), /break/);
}

// Start spots are distinct and inside the field.
for (const [N, n, each] of [[7, 2, 2], [7, 3, 1], [9, 4, 1], [6, 4, 2], [9, 4, 2]]) {
  const spots = L.startSpots(N, n, each).flat();
  assert.strictEqual(new Set(spots).size, n * each);
  assert.ok(spots.every((c) => c >= 0 && c < N * N));
}
assert.deepStrictEqual(resolve({ board: 'auto', pieces: 'auto', opening: 'spots', breaks: 'auto' }, 2), { N: 7, pieces: 4, breakOn: false, fixed: 2 });
assert.deepStrictEqual(resolve({ board: 'auto', pieces: 'auto', opening: 'draft', breaks: 'auto' }, 3), { N: 7, pieces: 2, breakOn: true, fixed: 0 });

// Full bot games for every table size end settled or stuck, with consistent scores.
const P = (k) => [...Array(k)].map((_, i) => ({ id: `p${i}`, name: `P${i}` }));
let games = 0;
for (const n of [2, 3, 4]) {
  for (const opts of [{}, { opening: 'draft' }, { board: 6, pieces: 2 }, { board: 9, breaks: 'on' }]) {
    for (let seed = 1; seed <= 3; seed++) {
      const g = new Drystone([], { ...opts, bots: n, seed, turnSec: 0, botMs: [10, 20] });
      g.start(0);
      let t = 0;
      while (!g.finished && t < 1e7) { t += 25; g.tick(t); }
      assert.ok(g.finished, `game n=${n} ${JSON.stringify(opts)} seed ${seed} ended`);
      assert.ok(g.S.pieces.every((p) => p.cell >= 0));
      if (g.endReason === 'settled') assert.ok(!L.contested(g.S));
      const total = g.final.reduce((a, b) => a + b.area, 0);
      assert.ok(total <= g.S.N * g.S.N);
      const st = g.state('p0');
      assert.strictEqual(st.phase, 'over');
      games++;
    }
  }
}

// Humans: placement turns, wrong-turn errors, timeouts play for you.
{
  const g = new Drystone(P(2), { seed: 3, turnSec: 30, opening: 'draft', pieces: 2, board: 6 });
  g.start(0);
  assert.strictEqual(g.phase, 'place');
  const first = g.turn, other = 1 - first;
  assert.match(g.place(`p${other}`, 0, 0), /turn/);
  ok(g.place(`p${first}`, 0, 0));
  assert.match(g.place(`p${other}`, 0, 0), /taken/);
  ok(g.place(`p${other}`, 35, 0));
  ok(g.place(`p${other}`, 5, 0)); // snake order: other places twice
  ok(g.place(`p${first}`, 30, 0));
  assert.strictEqual(g.phase, 'play');
  assert.strictEqual(g.turn, other);
  g.tick(31000);
  assert.strictEqual(g.moveNo, 1);
  assert.strictEqual(g.turn, first);
}

console.log(`drystone ok (${games} bot games)`);
