'use strict';
const assert = require('assert');
const Q = require('../public/logic');

assert.deepStrictEqual([4, 5, 6, 7, 8, 9, 10].map(Q.count), [2, 10, 4, 40, 92, 352, 724]);
assert.deepStrictEqual(Q.conflicts([{ r: 0, c: 0 }, { r: 3, c: 3 }, { r: 1, c: 6 }]), [[0, 1]]);
const sol = Q.complete([{ r: 0, c: 0 }], 8);
assert.ok(sol && sol[0] === 0);
const qs = sol.map((c, r) => ({ r, c }));
assert.strictEqual(Q.conflicts(qs).length, 0);
assert.strictEqual(Q.complete([{ r: 0, c: 0 }, { r: 1, c: 2 }], 4), null, 'dead end on 4x4');
// Skipping found solutions gives a new one.
const a = Q.complete([], 6), b = Q.complete([], 6, new Set([a.join(',')]));
assert.notStrictEqual(a.join(), b.join());
assert.strictEqual(Q.attacked([{ r: 0, c: 0 }], 4).size, 10);
console.log('queens ok');
