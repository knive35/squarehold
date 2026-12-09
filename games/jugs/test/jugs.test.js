'use strict';
const assert = require('assert');
const J = require('../public/logic');

const expected = [6, 7, 8, 8, 8, 9, 11];
J.LEVELS.forEach((lv, i) => {
  const sol = J.solve(lv, lv.start);
  assert.ok(sol, `${lv.name} solvable`);
  let s = lv.start;
  for (const m of sol) s = J.apply(lv, s, m);
  assert.ok(J.done(lv, s), lv.name);
  assert.ok(!J.done(lv, lv.start));
  console.log(`${lv.name}: ${sol.length} moves`);
  if (expected[i] !== undefined) assert.strictEqual(sol.length, expected[i], lv.name);
});
assert.deepStrictEqual(J.apply(J.LEVELS[0], [3, 3], { t: 'pour', i: 0, j: 1 }), [1, 5]);
assert.strictEqual(J.moves(J.LEVELS[1], [8, 0, 0]).every((m) => m.t === 'pour'), true);
console.log('jugs ok');
