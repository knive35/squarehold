'use strict';
const assert = require('assert');
const { Fivefold, FACES, makeBoard, spiral, teamCount, handSize, mulberry32, CORNERS, N } = require('../game');

const ok = (e) => assert.strictEqual(e, null, e);
const P = (n) => [...Array(n)].map((_, i) => ({ id: `p${i}`, name: `P${i}` }));
const t = 1000;

// Board: 96 card spaces, every non-jack card twice, free corners.
assert.strictEqual(spiral().length, 96);
for (const layout of ['spiral', 'random']) {
  const b = makeBoard(layout, mulberry32(3));
  assert.deepStrictEqual([...CORNERS].map((i) => b[i]), [null, null, null, null]);
  for (const f of FACES) assert.strictEqual(b.filter((c) => c === f).length, 2, `${layout} ${f}`);
  assert.ok(!b.some((c) => c && c[0] === 'J'));
}
// Teams and hands scale with players.
assert.deepStrictEqual([2, 3, 4, 6, 8, 9, 12].map((n) => teamCount(n)), [2, 3, 2, 2, 2, 3, 2]);
assert.strictEqual(teamCount(6, 3), 3);
assert.deepStrictEqual([2, 3, 4, 6, 8, 12].map(handSize), [7, 6, 6, 5, 4, 3]);

const g = new Fivefold(P(4), { seed: 1 });
assert.strictEqual(g.teamCount, 2); assert.strictEqual(g.need, 2);
assert.deepStrictEqual(g.players.map((p) => p.team), [0, 1, 0, 1]);
assert.ok(g.players.every((p) => p.hand.length === 6));
assert.strictEqual(g.deck.length, 104 - 24);
// Privacy.
const s = g.state(1);
assert.strictEqual(s.players[0].hand, undefined); assert.ok(s.hand.length === 6);
assert.ok(!JSON.stringify(s).includes('"id":'));

// Playing a matching card.
const me = g.players[0];
me.hand = ['5H', 'JD', 'JS', '2C', '3C', '4C'];
const cells5H = g.board.map((c, i) => (c === '5H' ? i : -1)).filter((i) => i >= 0);
assert.ok(g.play('p1', '5H', cells5H[0], t), 'not your turn');
ok(g.play('p0', '5H', cells5H[0], t));
assert.strictEqual(g.chips[cells5H[0]], 0);
assert.strictEqual(me.hand.length, 6, 'drew a card');
assert.strictEqual(g.turn, 1);

// Cutting: team 1 removes team 0's chip.
g.players[1].hand[0] = 'JH';
ok(g.play('p1', 'JH', cells5H[0], t));
assert.strictEqual(g.chips[cells5H[0]], null);
// Dead cards: fill both spaces of a card, then swap it.
g.players[2].hand[0] = '7S';
for (const i of g.board.map((c, j) => (c === '7S' ? j : -1)).filter((j) => j >= 0)) g.chips[i] = 1;
assert.ok(g.isDead('7S'));
ok(g.trade('p2', '7S'));
assert.ok(g.trade('p2', g.players[2].hand[0]), 'only one swap per turn');

// Lines: build five in a row for team 0 along row 1 with wild jacks.
const g2 = new Fivefold(P(2), { seed: 2 });
const row = [11, 12, 13, 14, 15];
g2.players[0].hand = ['JD', 'JC', 'JD', 'JC', 'JD', 'JC', 'JD'];
g2.players[1].hand = ['JD', 'JC', 'JD', 'JC', 'JD', 'JC', 'JD'];
const far = [80, 82, 84, 86, 88, 61, 63];
row.forEach((c, k) => {
  ok(g2.play('p0', g2.players[0].hand[0], c, t));
  if (k < 4) ok(g2.play('p1', g2.players[1].hand[0], far[k], t));
});
assert.strictEqual(g2.lines[0].length, 1);
assert.ok(row.every((c) => g2.locked[c]));
// Locked chips can't be cut.
g2.players[1].hand[0] = 'JS';
assert.ok(g2.play('p1', 'JS', 13, t));
ok(g2.play('p1', g2.players[1].hand.find((c) => c !== 'JS') || 'JD', 77, t));
// A second line may share one chip: column through 15 (5,25,35,45 + 15).
g2.players[0].hand = ['JD', 'JC', 'JD', 'JC', 'JD', 'JC', 'JD'];
g2.players[1].hand = ['JD', 'JC', 'JD', 'JC', 'JD', 'JC', 'JD'];
const col = [5, 25, 35, 45];
col.forEach((c, k) => {
  ok(g2.play('p0', g2.players[0].hand[0], c, t));
  if (g2.phase === 'play') ok(g2.play('p1', g2.players[1].hand[0], [70, 72, 74, 76][k], t));
});
assert.strictEqual(g2.phase, 'over'); assert.strictEqual(g2.winner, 0);

// Corners count: row 0 with corner 0 + cells 1..4 gives a line.
const g3 = new Fivefold(P(3), { seed: 4 });
assert.strictEqual(g3.teamCount, 3); assert.strictEqual(g3.need, 1);
const plays = [1, 2, 3, 4];
for (const c of plays) {
  g3.players[0].hand[0] = 'JD';
  ok(g3.play('p0', 'JD', c, t));
  if (g3.phase !== 'play') break;
  for (const p of [1, 2]) { g3.players[p].hand[0] = 'JC'; ok(g3.play(`p${p}`, 'JC', 50 + c * 2 + p, t)); }
}
assert.strictEqual(g3.winner, 0);

// Short lines of 4 and timeouts.
const g4 = new Fivefold(P(2), { seed: 5, lineLen: 4, lines: 1 });
g4.touch(t);
assert.ok(g4.tick(t + 61000));
assert.strictEqual(g4.turn, 1);
assert.strictEqual(g4.chips.filter((c) => c !== null).length, 1);

// Random full games always end.
for (let sd = 0; sd < 15; sd++) {
  const n = [2, 3, 4, 6, 8, 12][sd % 6];
  const gr = new Fivefold(P(n), { seed: sd, layout: sd % 2 ? 'random' : 'spiral' });
  let guard = 0;
  gr.touch(0);
  while (gr.phase === 'play' && guard++ < 3000) gr.tick(gr.deadline);
  assert.strictEqual(gr.phase, 'over', `game ${sd} ended`);
}
console.log('all fivefold tests passed');
