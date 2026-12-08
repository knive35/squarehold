'use strict';
const assert = require('assert');
const P = require('../public/logic');

assert.deepStrictEqual(P.flip([3, 1, 2, 4], 3, false), [2, 1, 3, 4]);
assert.deepStrictEqual(P.flip([3, -1, 2], 2, true), [1, -3, 2]);
assert.ok(P.solved([1, 2, 3]));
assert.ok(!P.solved([1, -2, 3]));
// Known worst cases: [1..n] needing the most flips. Small n checked against BFS.
function bfs(n, burnt) {
  const key = (s) => s.join(',');
  const goal = [...Array(n)].map((_, i) => i + 1);
  const dist = new Map([[key(goal), 0]]);
  let frontier = [goal];
  while (frontier.length) {
    const nxt = [];
    for (const s of frontier) for (let k = 1; k <= n; k++) {
      const t = P.flip(s, k, burnt), kt = key(t);
      if (!dist.has(kt)) { dist.set(kt, dist.get(key(s)) + 1); nxt.push(t); }
    }
    frontier = nxt;
  }
  return dist;
}
let seed = 9;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (const [n, burnt] of [[5, false], [6, false], [4, true], [5, true]]) {
  const dist = bfs(n, burnt);
  for (let t = 0; t < 40; t++) {
    const s = P.scramble(n, burnt, rand);
    const sol = P.solve(s, burnt);
    assert.strictEqual(sol.length, dist.get(s.join(',')), `${s} ${burnt}`);
    let x = s;
    for (const k of sol) x = P.flip(x, k, burnt);
    assert.ok(P.solved(x));
  }
}
// The biggest sizes in the menu solve quickly.
for (const [n, burnt] of [[10, false], [7, true]]) {
  const t0 = Date.now();
  for (let t = 0; t < 5; t++) P.solve(P.scramble(n, burnt, rand), burnt);
  const ms = (Date.now() - t0) / 5;
  assert.ok(ms < 1500, `${n} ${burnt} took ${ms}ms`);
  console.log(`solve n=${n} burnt=${burnt}: ${ms.toFixed(0)}ms avg`);
}
console.log('pancakes ok');
