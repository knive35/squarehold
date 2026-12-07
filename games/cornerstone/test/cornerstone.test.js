'use strict';
const assert = require('assert');
const { Cornerstone, OPTIONS, makeBoard } = require('../game');
const { SHAPES } = require('../public/shapes');

const ok = (e) => assert.strictEqual(e, null, e);
const P = (n) => [...Array(n)].map((_, i) => ({ id: `p${i}`, name: `P${i}` }));
const t = 1000;

assert.strictEqual(SHAPES.length, 21);
assert.strictEqual(SHAPES.reduce((s, p) => s + p.cells.length, 0), 89);

// Boards: starts are open, and every board/size makes a valid shape.
for (const b of OPTIONS.board) for (const s of OPTIONS.size) {
  const bd = makeBoard(b, s);
  assert.strictEqual(bd.cells.length, bd.n * bd.n);
  for (const [x, y] of bd.starts) assert.strictEqual(bd.cells[y * bd.n + x], 0);
}
assert.ok(makeBoard('lake', 20).cells.some((c) => c === 1), 'lake has water');

// Basic rules on a 4-player meadow.
const g = new Cornerstone(P(4), { seed: 1 });
assert.strictEqual(g.colours.length, 4);
assert.ok(g.place('p1', { piece: 'o1', r: 0, f: false, x: 0, y: 0 }, t), 'not your turn');
assert.ok(g.place('p0', { piece: 'o1', r: 0, f: false, x: 5, y: 5 }, t), 'must cover start');
ok(g.place('p0', { piece: 'i2', r: 0, f: false, x: 0, y: 0 }, t));
assert.strictEqual(g.turn, 1);
ok(g.place('p1', { piece: 'o1', r: 0, f: false, x: 19, y: 0 }, t));
ok(g.place('p2', { piece: 'o1', r: 0, f: false, x: 19, y: 19 }, t));
ok(g.place('p3', { piece: 'o1', r: 0, f: false, x: 0, y: 19 }, t));
assert.ok(g.place('p0', { piece: 'o1', r: 0, f: false, x: 2, y: 0 }, t), 'side touch');
assert.ok(g.place('p0', { piece: 'o1', r: 0, f: false, x: 5, y: 5 }, t), 'no corner');
assert.ok(g.place('p0', { piece: 'i2', r: 0, f: false, x: 2, y: 1 }, t), 'used shape');
ok(g.place('p0', { piece: 'o1', r: 0, f: false, x: 2, y: 1 }, t));
assert.strictEqual(g.colours[0].left.length, 19);

// Two-player modes.
const duo = new Cornerstone(P(2), { twoMode: 'duo', size: 14 });
assert.strictEqual(duo.colours.length, 2);
assert.deepStrictEqual(duo.colours[0].start, [4, 4]);
const four = new Cornerstone(P(2), {});
assert.deepStrictEqual(four.colours.map((c) => c.owner), [0, 1, 0, 1]);
const three = new Cornerstone(P(3), {});
assert.strictEqual(three.colours.length, 3);

// Random full games on every board finish, and the scoring adds up.
function playOut(g2) {
  let guard = 0;
  while (g2.phase === 'play' && guard++ < 500) {
    const c = g2.turn, moves = g2.legal(c);
    assert.ok(moves.length, 'current colour has a move');
    const m = moves[Math.floor(g2.rand() * moves.length)];
    ok(g2.place(g2.players[g2.colours[c].owner].id, m, t));
  }
  assert.strictEqual(g2.phase, 'over');
}
for (const board of OPTIONS.board) {
  for (const [n, extra] of [[4, {}], [3, {}], [2, { twoMode: 'duo', size: 14 }], [2, { twoMode: 'four' }]]) {
    const g2 = new Cornerstone(P(n), { board, seed: 7, ...extra });
    playOut(g2);
    g2.colours.forEach((col, c) => {
      const left = col.left.reduce((s, q) => s + SHAPES.find((x) => x.id === q).cells.length, 0);
      assert.strictEqual(g2.score(c), col.left.length ? -left : (col.last === 'o1' ? 20 : 15));
    });
    assert.ok(g2.winners.length >= 1);
  }
}
// Count scoring and the quick set.
const q = new Cornerstone(P(2), { set: 'quick', scoring: 'count', twoMode: 'duo', size: 14, seed: 3 });
assert.strictEqual(q.colours[0].left.length, 9);
playOut(q);
assert.strictEqual(q.score(0), q.grid.filter((x) => x === 0).length);

// Timeouts place the biggest legal shape.
const g3 = new Cornerstone(P(2), { seed: 4 });
g3.touch(t);
assert.ok(g3.tick(t + 60001));
assert.strictEqual(g3.colours[0].placed, 1);
assert.ok(g3.grid.filter((x) => x === 0).length === 5);

// Resigning ends that player's colours.
const g4 = new Cornerstone(P(3), { seed: 5 });
ok(g4.resign('p1', t));
assert.ok(g4.colours[1].done);
ok(g4.resign('p0', t)); ok(g4.resign('p2', t));
assert.strictEqual(g4.phase, 'over');

console.log('all cornerstone tests passed');
