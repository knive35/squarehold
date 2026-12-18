'use strict';
const assert = require('assert');
const L = require('../public/logic');
const { FangFlock } = require('../game');

// Courtyard lines: corners have 3 neighbours, the centre 8, odd points 3 or 4.
{
  const B = L.BOARDS.square;
  assert.strictEqual(B.n, 25);
  assert.deepStrictEqual(B.adj[0], [1, 5, 6]);
  assert.strictEqual(B.adj[12].length, 8);
  assert.deepStrictEqual(B.adj[1], [0, 2, 6]);
  assert.strictEqual(B.adj[7].length, 4);           // C2: odd point, no diagonals
  assert.strictEqual(B.adj[6].length, 8);
  assert.deepStrictEqual(B.jumps[0].map(([, t]) => t).sort((a, b) => a - b), [2, 10, 12]);
  const lines = B.adj.reduce((s, a) => s + a.length, 0) / 2;
  assert.strictEqual(lines, 56);                    // 40 orthogonal + 16 diagonal segments
}

// Other boards build cleanly and are symmetric.
for (const id of ['hill', 'wide']) {
  const B = L.BOARDS[id];
  B.adj.forEach((a, i) => a.forEach((j) => assert.ok(B.adj[j].includes(i))));
  assert.ok(B.goats + B.tigers.length < B.n);
}
assert.strictEqual(L.BOARDS.hill.n, 21);

// Placement first, tigers jump and take, goats can't move while the pen has goats.
{
  let S = L.initial('square');
  assert.strictEqual(S.side, L.GOATS);
  assert.strictEqual(L.moves(S).length, 21);
  assert.ok(L.moves(S).every((m) => m.from === -1));
  S = L.apply(S, L.findMove(S, -1, 1));            // goat on B1, next to the A1 tiger
  assert.strictEqual(S.toPlace, 19);
  const jump = L.findMove(S, 0, 2);
  assert.ok(jump && jump.over === 1);
  assert.deepStrictEqual(L.threats(S).danger, [1]);
  S = L.apply(S, jump);
  assert.strictEqual(S.captured, 1);
  assert.strictEqual(S.cells[1], L.EMPTY);
  assert.strictEqual(S.cells[2], L.TIGER);
  assert.strictEqual(L.findMove(S, 0, 1), null);    // the A1 tiger has gone
}

// Goats win when no tiger can move; tigers win at the capture target.
{
  const S = L.initial('square');
  S.toPlace = 0; S.side = L.TIGERS;
  S.cells.fill(L.GOAT);
  for (const t of [0, 4, 20, 24]) S.cells[t] = L.TIGER;
  S.cells[7] = L.EMPTY;                             // the only hole is on C2, out of reach
  assert.deepStrictEqual(L.result(S), { winner: L.GOATS, why: 'trapped' });
  assert.deepStrictEqual(L.threats(S).stuck.sort((a, b) => a - b), [0, 4, 20, 24]);
  const T = L.initial('square'); T.captured = 5;
  assert.deepStrictEqual(L.result(T), { winner: L.TIGERS, why: 'captures' });
}

// The bot takes a free goat and blocks an obvious jump.
{
  let S = L.initial('square');
  S = L.apply(S, L.findMove(S, -1, 1));
  const m = L.botMove(S, 'normal', () => 0.5);
  assert.strictEqual(m.over, 1);
  // Goat to place with a goat on B1 hanging: hard bot fills C1 behind it.
  let G = L.initial('square');
  G.cells[1] = L.GOAT; G.toPlace = 19;
  assert.strictEqual(L.botMove(G, 'hard', () => 0.5).to, 2);
}

// A full match against bots: sides swap, points add up, finishes.
{
  let now = 0;
  const g = new FangFlock([{ id: 'a', name: 'Ann' }], { opponent: 'easy', games: 2, first: 'host', botMs: [5, 5], breakMs: 10, turnSec: 1, seed: 7 });
  g.start(now);
  assert.strictEqual(g.tigerSeat, 0);
  assert.strictEqual(g.players[1].bot, 'easy');
  assert.strictEqual(g.move('a', -1, 3, now), 'Not your turn');  // host is the tigers, goats move first
  for (let k = 0; k < 5000 && !g.finished; k++) { now += 1000; g.tick(now); }
  assert.ok(g.finished);
  assert.strictEqual(g.history.length, 2);
  assert.strictEqual(g.history[0].tigerSeat, 0);
  assert.strictEqual(g.history[1].tigerSeat, 1);
  assert.strictEqual(g.players[0].points + g.players[1].points, 2);
  assert.ok(g.winners.length >= 1);
  const st = g.state('a');
  assert.strictEqual(st.phase, 'over');
}

// Two humans: wrong turn, illegal move, resign gives the game away, watchers can't move.
{
  const g = new FangFlock([{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bo' }], { games: 1, first: 'guest', turnSec: 0 });
  g.start(0);
  assert.strictEqual(g.tigerSeat, 1);
  assert.strictEqual(g.move('b', 0, 1, 0), 'Not your turn');
  assert.strictEqual(g.move('x', -1, 1, 0), 'You are watching');
  assert.ok(g.move('a', 3, 2, 0));                  // goats must place first
  assert.strictEqual(g.move('a', -1, 12, 0), null);
  assert.strictEqual(g.turn, 1);
  assert.strictEqual(g.move('b', 0, 1, 0), null);
  assert.strictEqual(g.deadline, null);             // no clock
  assert.strictEqual(g.resign('a', 0), null);
  assert.ok(g.finished);
  assert.deepStrictEqual(g.winners, [1]);
}

// Three repeats of a position is a draw.
{
  const g = new FangFlock([{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bo' }], { games: 1, first: 'host', turnSec: 0, board: 'square' });
  g.start(0);
  g.S.toPlace = 0;
  g.S.cells[12] = L.GOAT;
  g.seen = new Map([[L.key(g.S), 1]]);
  const seq = [['b', 12, 13], ['a', 0, 1], ['b', 13, 12], ['a', 1, 0]];
  for (let r = 0; r < 2 && !g.finished; r++) for (const [who, f, t] of seq) if (!g.finished) assert.strictEqual(g.move(who, f, t, 0), null);
  assert.ok(g.finished);
  assert.strictEqual(g.lastWhy, 'repeat');
  assert.deepStrictEqual(g.winners, []);
}

console.log('fangflock tests passed');
