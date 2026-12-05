const assert = require('assert');
const { Gomoku } = require('../game');
const P = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
const play = (g, moves) => moves.forEach(([r, c], i) => assert.strictEqual(g.place(P[i % 2].id, r, c), null, `move ${i}`));

// Horizontal five wins for black.
let g = new Gomoku(P);
play(g, [[7, 3], [0, 0], [7, 4], [0, 1], [7, 5], [0, 2], [7, 6], [0, 3], [7, 7]]);
assert.ok(g.finished); assert.strictEqual(g.winner, 0); assert.strictEqual(g.winLine.length, 5);

// Diagonal (anti) five for white.
g = new Gomoku(P);
play(g, [[0, 0], [4, 4], [0, 2], [5, 3], [0, 4], [6, 2], [0, 6], [7, 1], [0, 8], [8, 0]]);
assert.strictEqual(g.winner, 1);

// Turn order, occupied points, bounds.
g = new Gomoku(P);
assert.strictEqual(g.place('b', 1, 1), 'Not your turn');
assert.strictEqual(g.place('a', 1, 1), null);
assert.strictEqual(g.place('b', 1, 1), 'That point is taken');
assert.strictEqual(g.place('b', 15, 0), 'Off the board');

// Overline: six wins by default, not in exact-five mode.
const six = [[3, 0], [9, 0], [3, 1], [9, 1], [3, 2], [9, 2], [3, 4], [9, 4], [3, 5], [10, 9], [3, 3]];
g = new Gomoku(P); play(g, six); assert.strictEqual(g.winner, 0); assert.strictEqual(g.winLine.length, 6);
g = new Gomoku(P, { exactFive: true }); play(g, six); assert.ok(!g.finished);

// Blind mode hides owners until the end.
g = new Gomoku(P, { blind: true });
play(g, [[7, 7], [8, 8]]);
let s = g.state();
assert.strictEqual(s.board[7][7], 2); assert.strictEqual(s.board[8][8], 2);
g.resign('b');
s = g.state();
assert.strictEqual(s.board[7][7], 0); assert.strictEqual(s.board[8][8], 1); assert.strictEqual(s.winner, 0);

// Full board without five is a draw (tiny board for speed).
g = new Gomoku(P, { size: 5 });
const order = [];
for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) order.push([r, c]);
// Fill with a pattern that never makes five: color = ((c + 2*r) % 4) < 2
const want = ([r, c]) => (((c + 2 * r) % 4) < 2 ? 0 : 1);
const b = order.filter((m) => want(m) === 0), w = order.filter((m) => want(m) === 1);
const seq = []; while (b.length || w.length) { if (b.length) seq.push(b.shift()); if (w.length) seq.push(w.shift()); }
assert.strictEqual(b.length + w.length, 0);
for (let i = 0; i < seq.length && !g.finished; i++) assert.strictEqual(g.place(P[g.turn].id, ...seq[i]), null);
assert.ok(g.finished); assert.strictEqual(g.reason, 'draw'); assert.strictEqual(g.winner, null);

console.log('all gomoku tests passed');
