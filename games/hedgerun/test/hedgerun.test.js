'use strict';
const assert = require('assert');
const { Hedgerun } = require('../game');

const ok = (e) => assert.strictEqual(e, null, e);
const P = (k) => [...Array(k)].map((_, i) => ({ id: `p${i}`, name: `P${i}` }));
const t = 1000;

// Setup: 2 players on a 9x9 garden with 10 hedges each.
{
  const g = new Hedgerun(P(2), { seed: 1 });
  assert.deepStrictEqual(g.players.map((p) => [p.x, p.y, p.hedges]), [[4, 8, 10], [4, 0, 10]]);
  assert.strictEqual(g.distance(g.players[0]), 8);
  assert.strictEqual(g.pawnMoves(0).length, 3);
  assert.ok(g.move('p1', 4, 1, t), 'not your turn');
  assert.ok(g.move('p0', 4, 6, t), 'too far');
  ok(g.move('p0', 4, 7, t));
  // A horizontal hedge right in front of P1 blocks the step down.
  ok(g.wall('p1', { x: 3, y: 6, o: 'h' }, t));
  assert.ok(g.blocked(4, 7, 4, 6));
  assert.ok(g.blocked(3, 7, 3, 6));
  assert.ok(!g.blocked(5, 7, 5, 6));
  assert.strictEqual(g.players[1].hedges, 9);
  assert.ok(!g.pawnMoves(0).some((m) => m.x === 4 && m.y === 6));
  // Overlap and crossing rules.
  assert.ok(g.wall('p0', { x: 4, y: 6, o: 'h' }, t), 'overlap');
  assert.ok(g.wall('p0', { x: 3, y: 6, o: 'v' }, t), 'cross');
  ok(g.wall('p0', { x: 5, y: 6, o: 'h' }, t));
}
// A hedge that seals someone in is refused.
{
  const g = new Hedgerun(P(2), { size: 7, seed: 2 });
  // Hedges cover the row 0/1 boundary for x = 1..6, so the only way down from row 0 is x = 0.
  g.walls = [{ x: 1, y: 0, o: 'h' }, { x: 3, y: 0, o: 'h' }, { x: 5, y: 0, o: 'h' }];
  assert.ok(g.distance(g.players[1]) < Infinity);
  assert.match(g.wallProblem({ x: 0, y: 0, o: 'v' }), /cut P1 off/);
  assert.ok(g.legalWalls(0).every((w) => g.players.every((p) => g.distance(p, g.walls.concat([w])) < Infinity)));
}
// Jumps: straight over a neighbour, side steps when blocked behind.
{
  const g = new Hedgerun(P(2), { seed: 3 });
  g.players[0].x = 4; g.players[0].y = 5;
  g.players[1].x = 4; g.players[1].y = 4;
  assert.ok(g.pawnMoves(0).some((m) => m.x === 4 && m.y === 3 && m.jump));
  g.walls = [{ x: 3, y: 3, o: 'h' }]; // hedge behind P1
  const ms = g.pawnMoves(0).map((m) => `${m.x},${m.y}`).sort();
  assert.ok(ms.includes('3,4') && ms.includes('5,4'), ms.join(' '));
  const g2 = new Hedgerun(P(2), { seed: 3, jumps: 'straight' });
  g2.players[0].x = 4; g2.players[0].y = 5; g2.players[1].x = 4; g2.players[1].y = 4; g2.walls = [{ x: 3, y: 3, o: 'h' }];
  assert.ok(!g2.pawnMoves(0).some((m) => m.y === 4));
}
// Winning.
{
  const g = new Hedgerun(P(2), { seed: 4 });
  g.players[0].y = 1; g.players[1].x = 0;
  ok(g.move('p0', 4, 0, t));
  assert.strictEqual(g.phase, 'over');
  assert.strictEqual(g.winner, 0);
}
// 3 and 4 players: sides and hedge counts; bots fill seats.
{
  const g = new Hedgerun(P(3), { seed: 5 });
  assert.deepStrictEqual(g.players.map((p) => p.side), [0, 2, 1]);
  assert.ok(g.players.every((p) => p.hedges === 5));
  const g4 = new Hedgerun(P(1), { bots: 3, seed: 6 });
  assert.strictEqual(g4.players.length, 4);
  assert.deepStrictEqual(g4.players.map((p) => !!p.bot), [false, true, true, true]);
  const solo = new Hedgerun(P(1), { seed: 7 });
  assert.strictEqual(solo.players.length, 2);
  assert.ok(solo.players[1].bot);
}
// Bot games always finish, and every hedge placed leaves everyone a path.
for (const [k, level, size] of [[2, 'hard', 9], [2, 'easy', 7], [4, 'hard', 9], [3, 'hard', 11]]) for (let seed = 1; seed <= 4; seed++) {
  const g = new Hedgerun([], { bots: k, botLevel: level, size, seed });
  let now = t, guard = 0;
  g.touch(now);
  while (!g.finished && guard++ < 600) { now += 1000; g.tick(now); }
  assert.ok(g.finished, `${k} ${level} ${size} ${seed} finished in ${guard}`);
  for (const p of g.players) assert.ok(g.distance(p) < Infinity);
}
// Timeout takes a step toward the goal.
{
  const g = new Hedgerun(P(2), { turnSec: 30, seed: 8 });
  g.touch(t);
  assert.ok(g.tick(t + 30000));
  assert.deepStrictEqual([g.players[0].x, g.players[0].y], [4, 7]);
  assert.ok(!JSON.stringify(g.state(0)).includes('"id"'));
}
console.log('hedgerun ok');
