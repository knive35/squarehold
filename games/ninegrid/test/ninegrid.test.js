'use strict';
const assert = require('assert');
const { Ninegrid, linesFor, winner } = require('../game');

const ok = (e) => assert.strictEqual(e, null, e);
const P = [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Ben' }];
const t = 1000;

// Line tables.
assert.strictEqual(linesFor(3, 3).length, 8);
assert.strictEqual(linesFor(6, 4).length, 3 * 6 * 2 + 3 * 3 * 2);
assert.deepStrictEqual(winner([0, 0, 0, null, 1, 1, null, null, null], 3, 3).line, [0, 1, 2]);

// Classic: Sun wins the top row.
{
  const g = new Ninegrid(P, { mode: 'classic', bestOf: 1, seed: 1 });
  assert.strictEqual(g.turn, 0);
  assert.ok(g.move('b', 0, t), 'not your turn');
  ok(g.move('a', 0, t)); ok(g.move('b', 4, t));
  assert.ok(g.move('a', 4, t), 'taken');
  ok(g.move('a', 1, t)); ok(g.move('b', 5, t)); ok(g.move('a', 2, t));
  assert.strictEqual(g.phase, 'over');
  assert.strictEqual(g.winner, 0);
  assert.deepStrictEqual(g.winLine, [0, 1, 2]);
}

// Best of 3: rounds alternate the opener, roundEnd advances on tick.
{
  const g = new Ninegrid(P, { mode: 'classic', bestOf: 3, seed: 1 });
  g.touch(t);
  for (const c of [0, 3, 1, 4, 2]) ok(g.move(g.players[g.turn].id, c, t));
  assert.strictEqual(g.phase, 'roundEnd');
  assert.deepStrictEqual(g.score, [1, 0]);
  assert.ok(g.tick(t + 4000));
  assert.strictEqual(g.round, 2);
  assert.strictEqual(g.turn, 1, 'Moon opens round 2');
  for (const c of [0, 3, 1, 4, 2]) ok(g.move(g.players[g.turn].id, c, t));
  assert.deepStrictEqual(g.score, [1, 1]);
  g.tick(t + 9000);
  // A draw round still ends a best of 3 when no rounds are left.
  for (const c of [0, 1, 2, 4, 3, 5, 7, 6, 8]) ok(g.move(g.players[g.turn].id, c, t));
  assert.strictEqual(g.phase, 'over');
  assert.strictEqual(g.winner, null);
}

// Nested: your cell sends the rival to that board.
{
  const g = new Ninegrid(P, { mode: 'nested', bestOf: 1, seed: 2 });
  assert.strictEqual(g.legal().length, 81);
  ok(g.move('a', 4 * 9 + 2, t));          // board 5, cell 3 -> Ben goes to board 3
  assert.strictEqual(g.next, 2);
  assert.ok(g.move('b', 0, t), 'wrong board');
  assert.ok(g.legal().every((c) => Math.floor(c / 9) === 2));
  // Ana takes board 1 (cells 0,1,2) while Ben replies elsewhere.
  const fill = (b, c) => b * 9 + c;
  g.cells.fill(null); g.next = 0; g.turn = 0;
  ok(g.move('a', fill(0, 0), t)); // -> board 1
  ok(g.move('b', fill(0, 4), t)); // -> board 5
  ok(g.move('a', fill(4, 0), t)); // -> board 1
  ok(g.move('b', fill(0, 8), t)); // -> board 9
  ok(g.move('a', fill(8, 0), t)); // -> board 1
  ok(g.move('b', fill(0, 3), t)); // -> board 4
  ok(g.move('a', fill(3, 0), t)); // -> board 1
  ok(g.move('b', fill(0, 6), t)); // -> board 7
  ok(g.move('a', fill(6, 1), t)); // -> board 2
  ok(g.move('b', fill(1, 0), t)); // -> board 1
  ok(g.move('a', fill(0, 1), t)); // -> board 2
  ok(g.move('b', fill(1, 1), t)); // -> board 2
  ok(g.move('a', fill(1, 2), t)); // -> board 3
  ok(g.move('b', fill(2, 0), t)); // -> board 1
  ok(g.move('a', fill(0, 2), t)); // board 1: 0,1,2 Ana? cells 0,1,2 = a,a,a
  assert.strictEqual(g.small[0], 0);
  // Sent to a finished board -> free choice.
  assert.strictEqual(g.next, 2, 'cell 3 sends Ben to board 3');
  ok(g.move('b', fill(2, 5), t)); // -> board 6
  ok(g.move('a', fill(5, 0), t)); // cell 1 -> board 1, which is won
  assert.strictEqual(g.next, -1, 'sent to a finished board means free choice');
  assert.ok(g.legal().every((c) => Math.floor(c / 9) !== 0));
}

// Fading: the 4th mark removes the oldest.
{
  const g = new Ninegrid(P, { mode: 'fading', bestOf: 1, seed: 3 });
  for (const c of [0, 4, 1, 3, 8]) ok(g.move(g.players[g.turn].id, c, t));
  ok(g.move('b', 6, t));
  ok(g.move('a', 7, t));
  assert.strictEqual(g.faded, 0);
  assert.strictEqual(g.cells[0], null);
  assert.deepStrictEqual(g.history[0], [1, 8, 7]);
  assert.strictEqual(g.state(0).fading[0], 1);
}

// Wide: 4 in a row on 6x6.
{
  const g = new Ninegrid(P, { mode: 'wide', wideSize: 6, bestOf: 1 });
  assert.strictEqual(g.cells.length, 36);
  for (const c of [0, 6, 1, 7, 2, 8, 3]) ok(g.move(g.players[g.turn].id, c, t));
  assert.strictEqual(g.winner, 0);
}

// Bot: a solo player gets a bot that takes a win and blocks.
{
  const g = new Ninegrid([P[0]], { mode: 'classic', bestOf: 1, seed: 4 });
  assert.strictEqual(g.players[1].bot, true);
  g.cells = [0, 0, null, 1, null, null, null, null, null]; g.turn = 1;
  assert.strictEqual(g.botMove(), 2, 'block');
  g.cells = [0, 0, null, 1, 1, null, 0, null, null];
  assert.strictEqual(g.botMove(), 5, 'win');
}
// Bot plays whole games in every mode without errors.
for (const mode of ['nested', 'fading', 'wide', 'classic']) for (let seed = 1; seed <= 6; seed++) {
  const g = new Ninegrid([P[0]], { mode, bestOf: 5, seed, bigWin: seed % 2 ? 'line' : 'most', sendFull: seed % 3 ? 'free' : 'any', keep: seed % 2 ? 3 : 4 });
  let now = t, guard = 0;
  g.touch(now);
  while (!g.finished && guard++ < 5000) {
    now += 1000;
    if (g.phase === 'play' && !g.players[g.turn].bot) {
      const L = g.legal();
      ok(g.move('a', L[(guard * 7) % L.length], now));
    } else g.tick(now + 60000);
  }
  assert.ok(g.finished, `${mode} ${seed} finished`);
}

// Timeout plays a random legal move; state hides nothing secret but has no ids.
{
  const g = new Ninegrid(P, { mode: 'nested', turnSec: 15 });
  g.touch(t);
  assert.strictEqual(g.deadline, t + 15000);
  assert.ok(g.tick(t + 15000));
  assert.strictEqual(g.cells.filter((v) => v !== null).length, 1);
  assert.ok(!JSON.stringify(g.state(0)).includes('"id"'));
}
console.log('ninegrid ok');
