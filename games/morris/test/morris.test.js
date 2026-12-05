const assert = require('assert');
const { Morris, ADJ, MILLS } = require('../game');
const P = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
const ok = (e) => assert.strictEqual(e, null);
// Build a moving-phase position directly.
function pos(light, dark, turn = 0) {
  const g = new Morris(P);
  g.toPlace = [0, 0];
  light.forEach((i) => (g.board[i] = 0));
  dark.forEach((i) => (g.board[i] = 1));
  g.turn = turn;
  return g;
}

assert.strictEqual(MILLS.length, 16);
assert.strictEqual(ADJ.reduce((s, a) => s + a.size, 0) / 2, 32);

// Mill while placing, then a removal.
let g = new Morris(P);
ok(g.play('a', null, 0)); ok(g.play('b', null, 9));
ok(g.play('a', null, 1)); ok(g.play('b', null, 10));
assert.strictEqual(g.play('b', null, 3), 'Not your turn');
assert.match(g.play('a', null, 1), /empty/);
ok(g.play('a', null, 2));
assert.ok(g.mustRemove);
assert.match(g.play('a', null, 5), /Remove/);
assert.match(g.remove('a', 1), /opponent/);
ok(g.remove('a', 9));
assert.strictEqual(g.turn, 1); assert.deepStrictEqual(g.captured, [1, 0]);
assert.match(g.play('b', 10, 9), /Place all/);

// Pieces in a mill are protected while others are free.
g = new Morris(P);
for (const [p, i] of [['a', 0], ['b', 3], ['a', 1], ['b', 4], ['a', 2]]) ok(g.play(p, null, i));
ok(g.remove('a', 3));
for (const [p, i] of [['b', 3], ['a', 21], ['b', 5]]) ok(g.play(p, null, i)); // b mill 3-4-5
assert.deepStrictEqual(g.state().removable, [21]);
assert.match(g.remove('b', 0), /safe/);
ok(g.remove('b', 21));
// ...but any piece can go when all are in mills.
g = pos([0, 1, 2], [3, 4, 23], 1);
ok(g.play('b', 23, 5)); // flying (3 pieces) into mill 3-4-5
assert.deepStrictEqual(g.state().removable, [0, 1, 2]);

// Moving: only to neighbours unless flying.
g = pos([0, 1, 9, 22], [3, 4, 23, 16]);
assert.match(g.play('a', 9, 12), /neighbouring/);
ok(g.play('a', 22, 19)); // b has 4: no flying
assert.ok(!g.canFly(1));
assert.match(g.play('b', 23, 5), /neighbouring/);
ok(g.play('b', 23, 14));

// Reducing the opponent to two pieces wins.
g = pos([0, 21, 10, 7], [3, 5, 23]);
ok(g.play('a', 10, 9)); // mill 0-9-21
ok(g.remove('a', 23));
assert.ok(g.finished); assert.strictEqual(g.winner, 0); assert.strictEqual(g.reason, 'pieces');

// Leaving the opponent with no legal move wins.
g = new Morris(P, { flying: false });
g.toPlace = [0, 0];
[1, 9, 14, 19].forEach((i) => (g.board[i] = 0));
[0, 2, 21].forEach((i) => (g.board[i] = 1));
ok(g.play('a', 19, 22));
assert.ok(g.finished); assert.strictEqual(g.winner, 0); assert.strictEqual(g.reason, 'blocked');

// No captures for 50 moving-phase moves is a draw.
g = pos([0, 2, 23, 8], [21, 18, 16, 12]);
for (let k = 0; k < 50; k++) {
  assert.ok(!g.finished);
  const p = g.turn;
  const m = g.movesFor(p).find(([f, t]) => {
    g.board[f] = -1; g.board[t] = p; const mill = g.inMill(t); g.board[t] = -1; g.board[f] = p; return !mill;
  });
  ok(g.play(P[p].id, m[0], m[1]));
}
assert.ok(g.finished); assert.strictEqual(g.reason, 'draw'); assert.strictEqual(g.winner, null);

// Resign.
g = new Morris(P); ok(g.resign('a')); assert.strictEqual(g.winner, 1);

console.log('all morris tests passed');
