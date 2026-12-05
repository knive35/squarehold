const assert = require('assert');
const { Game, ORIENT } = require('../game');

function firstMove(g, p) {
  for (const slot of g.choices(p)) { const name = g.queue[slot];
    for (const o of ORIENT[name])
      for (let r = 0; r < g.size; r++) for (let c = 0; c < g.size; c++) {
        const cells = o.map(([dr, dc]) => [r + dr, c + dc]);
        if (!g.checkPlacement(p, cells)) return { slot, cells };
      } }
  return null;
}
let claimed = 0, knifed = 0, stoned = 0;
for (let seed = 1; seed <= 40; seed++) {
  const n = 2 + (seed % 5);
  const g = new Game(Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i })), { seed, size: [14, 20, 26, 30][seed % 4], rounds: 9 });
  assert.ok(g.specials.size >= 5);
  let guard = 0;
  while (!g.finished && guard++ < 2000) {
    const p = g.current;
    if (p.stones) {
      outer: for (let r = 0; r < g.size; r++) for (let c = 0; c < g.size; c++)
        if (g.board[r][c] === 0 && !g.specials.has(`${r},${c}`)) { assert.strictEqual(g.useStone(p.id, [r, c]), null); stoned++; break outer; }
      if (g.finished || g.current !== p) continue;
    }
    if (p.knives) {
      outer2: for (let r = 0; r < g.size; r++) for (let c = 0; c < g.size; c++)
        if (g.board[r][c] > 0 && g.board[r][c] !== p.idx + 1) { assert.strictEqual(g.useKnife(p.id, [r, c]), null); knifed++; break outer2; }
      if (g.finished || g.current !== p) continue;
    }
    const m = firstMove(g, p);
    if (!m) { assert.strictEqual(g.pass(p.id), null); continue; }
    const before = p.tickets;
    assert.strictEqual(g.place(p.id, m.slot, m.cells), null);
    if (m.slot > 0) assert.ok(p.tickets <= before);
  }
  assert.ok(g.finished, 'game ends');
  claimed += g.players.reduce((s, p) => s + p.gems + p.stones + p.knives, 0);
  const s = g.scores();
  for (const r of s) assert.strictEqual(r.total, r.side - 5 + r.gems + r.crown);
}
console.log('items used:', { stoned, knifed, claimedLeft: claimed });

// Targeted rule checks
const g = new Game([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], { seed: 7, size: 14 });
const p = g.current, other = g.players.find((x) => x !== p);
assert.strictEqual(g.place(other.id, 0, [[0, 0]]), 'Not your turn');
assert.match(g.place(p.id, 3, [[0, 0]]), /ticket|match/);
p.tickets = 0;
assert.match(g.place(p.id, 2, [[0, 0]]), /ticket/);
// Surround a special square and claim it
g.board = g.board.map((row) => row.map(() => 0)); g.specials.clear();
g.specials.set('5,5', 'gem');
for (const [r, c] of [[4, 5], [6, 5], [5, 4], [4, 6]]) g.board[r][c] = p.idx + 1;
g.queue[0] = 'mono'; g.board[10][10] = other.idx + 1;
assert.strictEqual(g.place(p.id, 0, [[5, 6]]), null);
assert.strictEqual(p.gems, 1);
assert.strictEqual(g.board[5][5], p.idx + 1);
// Knife on rival, stone placement validity
const q = g.current; q.knives = 1; q.stones = 1;
assert.match(g.useKnife(q.id, [0, 0]), /rival/);
assert.strictEqual(g.useKnife(q.id, [4, 5]), null);
assert.strictEqual(g.board[4][5], 0);
assert.strictEqual(g.useStone(q.id, [0, 0]), null);
q.tickets = 1;
assert.strictEqual(g.removeStone(q.id, [0, 0]), null);
assert.strictEqual(g.board[0][0], 0);
// Crown split
const h = new Game([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], { seed: 3, size: 14 });
const sc = h.scores();
assert.ok(sc.every((r) => r.side === 1 && r.crown === 1 && r.total === -3));
console.log('all game tests passed');
