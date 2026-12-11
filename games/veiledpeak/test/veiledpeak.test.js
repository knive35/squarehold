'use strict';
const assert = require('assert');
const { VeiledPeak, MAPS, LAWS, makeMountain, baseDistances, dealLaws, mulberry } = require('../game');

let passed = 0;
const test = (name, fn) => { fn(); passed++; };
const people = (k) => Array.from({ length: k }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));

// A game on a hand-made flat-ish board, with chosen laws, for exact rule checks.
function rig(lawIds, heights, starts, extra = {}) {
  const g = new VeiledPeak(people(starts.length), { practice: 0, size: heights.length, lawIds, turnSec: 0, ...extra }, 1);
  g.players.sort((a, b) => a.id.localeCompare(b.id));
  g.order = g.players.map((_, i) => i);
  const n = heights.length;
  g.n = n; g.c = (n - 1) / 2;
  g.mtn = { h: heights, terrain: heights.map((r) => r.map((v) => (v >= 4 ? 'rock' : 'meadow'))), top: Math.max(...heights.flat()), n };
  g.mtn.terrain[g.c][g.c] = 'peak';
  starts.forEach(([x, y], i) => g.pick(`p${i}`, x, y));
  return g;
}
const lastBy = (g, i) => g.log.filter((e) => e.who === i).at(-1);
// Others stay put until it's this climber's turn, then they move.
function go(g, id, x, y) {
  while (!g.finished && g.players[g.current].id !== id) g.stay(g.players[g.current].id);
  return g.move(id, x, y);
}
const H5 = [
  [1, 1, 1, 1, 1],
  [1, 2, 3, 2, 1],
  [1, 2, 5, 3, 1],
  [1, 2, 4, 2, 1],
  [1, 1, 1, 1, 1],
];

test('every map builds, the summit is reachable from at least half the edge', () => {
  for (const map of MAPS) for (const n of [9, 11, 13]) for (let s = 0; s < 5; s++) {
    const m = makeMountain(map, n, mulberry(s * 31 + n));
    const c = (n - 1) / 2;
    assert.strictEqual(m.h[c][c], m.top);
    assert.strictEqual(m.terrain[c][c], 'peak');
    const d = baseDistances(m.h);
    let ok = 0, edge = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (x === 0 || y === 0 || x === n - 1 || y === n - 1) { edge++; if (d[y][x] < Infinity) ok++; }
    assert.ok(ok >= edge / 2, `${map} ${n}`);
  }
});

test('dealt laws mix gifts and limits and avoid clashing pairs', () => {
  const rnd = mulberry(7);
  for (let i = 0; i < 300; i++) for (const k of [3, 5, 7]) {
    const ids = dealLaws(k, rnd);
    assert.strictEqual(new Set(ids).size, k);
    const gifts = ids.filter((x) => LAWS[x].kind === 'gift').length;
    assert.ok(gifts >= 2 && gifts < k);
    assert.ok(!(ids.includes('loner') && ids.includes('shove')));
  }
});

test('picking: edge only, no sharing, then play starts', () => {
  const g = new VeiledPeak(people(2), { practice: 0 }, 3);
  const first = g.players[g.current].id;
  assert.ok(g.pick(first, 3, 3));
  assert.strictEqual(g.pick(first, 0, 0), null);
  const second = g.players[g.current].id;
  assert.strictEqual(g.pick(second, 0, 0), 'Someone is already there');
  assert.strictEqual(g.pick(second, 0, 1), null);
  assert.strictEqual(g.phase, 'play');
});

test('base rule: side step at most 1 higher; illegal tries cost the turn', () => {
  const g = rig([], H5, [[1, 0], [4, 4]]);
  assert.strictEqual(g.current, 0);
  go(g, 'p0', 2, 1); // 1 -> 3: too steep
  assert.deepStrictEqual([g.players[0].x, g.players[0].y], [1, 0]);
  assert.strictEqual(g.current, 1);
  assert.ok(lastBy(g, 0).blocked);
  go(g, 'p0', 1, 1); // 1 -> 2 fine
  assert.deepStrictEqual([g.players[0].x, g.players[0].y], [1, 1]);
  go(g, 'p0', 2, 2); // diagonal: not allowed without Goat Path
  assert.deepStrictEqual([g.players[0].x, g.players[0].y], [1, 1]);
});

test('hidden gifts work before they are unveiled, and are flagged as surprises', () => {
  const g = rig(['rope', 'goat', 'noDown'], H5, [[1, 0], [4, 4]]);
  go(g, 'p0', 1, 1);
  assert.ok(lastBy(g, 0).surprise === false);
  go(g, 'p0', 2, 1); // 2 -> 3 base fine
  assert.ok(g.revealed >= 1);
  go(g, 'p0', 2, 2); // 3 -> 5 needs Rope, which is already unveiled
  assert.ok(g.finished && g.winner === 0);
  const h = rig(['goat', 'rope', 'noDown'], H5, [[2, 0], [4, 4]]);
  go(h, 'p0', 2, 1); // 1 -> 3 only works with the still-sealed Rope
  assert.deepStrictEqual([h.players[0].x, h.players[0].y], [2, 1]);
  assert.ok(lastBy(h, 0).surprise);
});

test('limits block moves the base rule allows', () => {
  const g = rig(['noDown', 'goat', 'rope'], H5, [[1, 0], [4, 4]]);
  go(g, 'p0', 1, 1);
  go(g, 'p0', 0, 1); // 2 -> 1 is downhill: No Descent
  assert.deepStrictEqual([g.players[0].x, g.players[0].y], [1, 1]);
  assert.ok(lastBy(g, 0).blocked);
});

test('shove pushes a neighbour along; vault jumps over', () => {
  const flat = Array.from({ length: 5 }, () => [1, 1, 1, 1, 1]); flat[2][2] = 3; flat[1][2] = 2; flat[2][1] = 2; flat[2][3] = 2; flat[3][2] = 2;
  let g = rig(['shove', 'goat', 'fresh'], flat, [[0, 0], [1, 0]]);
  g.move('p0', 1, 0);
  assert.deepStrictEqual([g.players[0].x, g.players[1].x], [1, 2]);
  g = rig(['vault', 'goat', 'fresh'], flat, [[0, 0], [1, 0]]);
  g.move('p0', 2, 0);
  assert.deepStrictEqual([g.players[0].x, g.players[1].x], [2, 1]);
});

test('laws unveil one per round, every two rounds on the slow pace', () => {
  const g = rig(['goat', 'rope', 'noDown'], H5, [[0, 0], [4, 4]]);
  g.stay('p0'); g.stay('p1');
  assert.strictEqual(g.revealed, 1);
  assert.strictEqual(g.round, 2);
  const s = rig(['goat', 'rope', 'noDown'], H5, [[0, 0], [4, 4]], { pace: 'two' });
  s.stay('p0'); s.stay('p1');
  assert.strictEqual(s.revealed, 0);
  s.stay(s.players[s.current].id); s.stay(s.players[s.current].id);
  assert.strictEqual(s.revealed, 1);
});

test('practice reveals nothing, then everyone returns to camp', () => {
  const g = rig(['goat', 'rope', 'noDown'], H5, [[0, 0], [4, 4]], { practice: 3 });
  assert.ok(g.practice);
  g.move('p0', 1, 0);
  for (let i = 0; i < 5; i++) g.stay(g.players[g.current].id);
  assert.ok(!g.practice);
  assert.strictEqual(g.round, 1);
  assert.strictEqual(g.revealed, 0);
  assert.deepStrictEqual([g.players[0].x, g.players[0].y], [0, 0]);
});

test('private mode hides other climbers\' blocked tries', () => {
  const g = rig([], H5, [[1, 0], [4, 4]], { blocked: 'private' });
  g.move('p0', 2, 1);
  const theirs = g.state(1), mine = g.state(0);
  assert.ok(!theirs.log.filter((e) => e.blocked).at(-1).to);
  assert.ok(mine.log.filter((e) => e.blocked).at(-1).to);
  assert.ok(theirs.lastMove.stay);
});

test('round limit ends with standings by height', () => {
  const g = rig([], H5, [[1, 0], [4, 4]], { rounds: 10 });
  g.maxRounds = 1;
  go(g, 'p0', 1, 1); g.stay('p1');
  assert.ok(g.finished);
  assert.strictEqual(g.winner, -1);
  assert.strictEqual(g.standings[0].seat, 0);
  assert.strictEqual(g.standings[0].stars, 1);
});

test('bot games always finish, across maps and player counts', () => {
  for (let s = 1; s <= 60; s++) {
    const g = new VeiledPeak(people(1), { bots: 1 + (s % 4), map: MAPS[s % 5], practice: s % 2 ? 3 : 0, laws: [3, 5, 7][s % 3] }, s);
    g.players.forEach((p) => (p.bot = true));
    g.touch(0);
    let t = 0;
    while (!g.finished && t++ < 5000) g.tick(g.deadline);
    assert.ok(g.finished, `seed ${s}`);
    const st = g.state(0);
    assert.strictEqual(st.laws.length, st.lawCount);
  }
});

console.log(`veiledpeak: ${passed} tests passed`);
