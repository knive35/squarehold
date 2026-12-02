const assert = require('assert');
const { Game, ORIENT } = require('../game');

// Simulate full random games: always place the first legal move.
function firstMove(g, p) {
  for (const name of g.offer) for (const o of ORIENT[name])
    for (let r = 0; r < g.size; r++) for (let c = 0; c < g.size; c++) {
      const cells = o.map(([dr, dc]) => [r + dr, c + dc]);
      if (!g.checkPlacement(p, cells)) return { name, cells };
    }
  return null;
}
for (let seed = 1; seed <= 30; seed++) {
  const n = 2 + (seed % 5);
  const g = new Game(Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i })), { seed, size: 20, rounds: 14 });
  let moves = 0;
  while (!g.finished && moves < 1000) {
    const p = g.current;
    if (p.walls && seed % 2) {
      // try a wall somewhere empty
      outer: for (let r = 0; r < g.size; r++) for (let c = 0; c + 2 < g.size; c++)
        if ([0,1,2].every(d => g.board[r][c+d] === 0)) { assert.strictEqual(g.placeWall(p.id, [[r,c],[r,c+1],[r,c+2]]), null); break outer; }
      if (g.finished || g.current !== p) continue;
    }
    const m = firstMove(g, p);
    assert.ok(m, 'current player must have a move');
    assert.strictEqual(g.place(p.id, m.name, m.cells), null);
    moves++;
  }
  assert.ok(g.finished, 'game ends');
  const s = g.scores();
  assert.ok(s[0].side >= 1);
}
// Rule checks
const g = new Game([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], { seed: 7 });
const p = g.current;
assert.strictEqual(g.place(p.id === 'a' ? 'b' : 'a', g.offer[0], [[0, 0]]), 'Not your turn');
assert.strictEqual(g.place(p.id, g.offer[0], [[0, 0], [5, 5]]).length > 0, true);
assert.match(g.place(p.id, g.offer[0], ORIENT[g.offer[0]][0].map(([r, c]) => [r + 100, c])) || '', /bounds|match/);
console.log('all game tests passed');
