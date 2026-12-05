const assert = require('assert');
const { Fleetfall, FLEET, buildFleet, randomPlacements } = require('../game');
const ok = (e) => assert.strictEqual(e, null);
const P = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
// Ships in rows 0, 2, 4, 6, 8 starting at column 0.
const rows = FLEET.map((_, k) => ({ r: k * 2, c: 0, dir: 'h' }));

// Placement validation.
assert.match(buildFleet(rows.slice(0, 4)).error, /every ship/);
assert.match(buildFleet([{ r: 0, c: 7, dir: 'h' }, ...rows.slice(1)]).error, /off the grid/);
assert.match(buildFleet([rows[0], { r: 0, c: 2, dir: 'v' }, ...rows.slice(2)]).error, /overlaps your Carrier/);
assert.ok(!buildFleet([rows[0], { r: 1, c: 0, dir: 'h' }, ...rows.slice(2)]).error);
assert.match(buildFleet([rows[0], { r: 1, c: 0, dir: 'h' }, ...rows.slice(2)], { noTouch: true }).error, /touches/);
for (let i = 0; i < 50; i++) {
  assert.ok(!buildFleet(randomPlacements()).error);
  assert.ok(!buildFleet(randomPlacements(Math.random, { noTouch: true }), { noTouch: true }).error);
}

// Full game.
const g = new Fleetfall(P);
assert.match(g.fire('a', 0, 0), /Not firing/);
ok(g.setFleet('a', rows));
assert.strictEqual(g.state(1).players[0].ships, null, 'enemy fleet hidden');
assert.ok(g.state(0).players[0].ships);
ok(g.clearFleet('a')); ok(g.setFleet('a', rows));
ok(g.setFleet('b', rows));
assert.strictEqual(g.phase, 'battle');
assert.match(g.setFleet('a', rows), /locked/);
assert.match(g.fire('b', 0, 0), /turn/);
ok(g.fire('a', 1, 0)); // miss
assert.strictEqual(g.last.result, 'miss');
ok(g.fire('b', 9, 9)); // miss
assert.match(g.fire('a', 1, 0), /already/);
assert.match(g.fire('a', 10, 0), /Off/);
// A sinks every ship; B keeps missing.
const targets = FLEET.flatMap((s, k) => Array.from({ length: s.len }, (_, i) => [k * 2, i]));
const misses = [];
for (let r = 1; r < 10; r += 2) for (let c = 0; c < 10; c++) misses.push([r, c]);
let sunkSeen = 0;
targets.forEach(([r, c], n) => {
  ok(g.fire('a', r, c));
  if (g.last.sunk) sunkSeen++;
  if (n < targets.length - 1) ok(g.fire('b', ...misses[n]));
});
assert.strictEqual(sunkSeen, 5);
assert.ok(g.finished); assert.strictEqual(g.winner, 0); assert.strictEqual(g.reason, 'sunk');
assert.ok(g.state(1).players[0].ships, 'fleets revealed at the end');
assert.strictEqual(g.state(0).players[0].sunkEnemy.length, 5);
assert.strictEqual(g.state(0).players[1].afloat, 0);

// Resign.
const g2 = new Fleetfall(P, { first: 1 });
ok(g2.resign('b')); assert.strictEqual(g2.winner, 0);

console.log('all fleetfall tests passed');
