'use strict';
const assert = require('assert');
const H = require('../public/logic');

let seed = 5;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (let trial = 0; trial < 200; trial++) {
  const rank = H.newField(rand);
  assert.strictEqual(new Set(rank).size, 25);
  const races = [];
  assert.strictEqual(H.proven(races), null);
  let r;
  while ((r = H.nextOptimalRace(races))) races.push(H.race(rank, r));
  assert.strictEqual(races.length, 7);
  assert.ok(races.every((x) => x.length === 5));
  const top = H.proven(races);
  const truth = [...Array(25).keys()].sort((a, b) => rank[a] - rank[b]).slice(0, 3);
  assert.deepStrictEqual(top, truth, 'seven races prove the top 3');
  assert.deepStrictEqual(H.proven(races.slice(0, 6)), null, 'six races are not enough with this plan');
}
// Candidates shrink as expected after the heats and the winners race.
{
  const rank = [...Array(25).keys()];
  const races = [];
  for (let i = 0; i < 6; i++) races.push(H.race(rank, H.nextOptimalRace(races)));
  assert.deepStrictEqual(H.candidates(races).sort((a, b) => a - b), [0, 1, 2, 5, 6, 10]);
}
// A single race of 5 proves nothing about 25.
assert.strictEqual(H.proven([[0, 1, 2, 3, 4]]), null);
// Small field: 3 horses, one race proves it.
assert.deepStrictEqual(H.proven([[2, 0, 1]], 3, 3), [2, 0, 1]);
console.log('horses ok');
