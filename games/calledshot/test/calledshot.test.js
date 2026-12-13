'use strict';
const assert = require('assert');
const { CalledShot, evaluate, label } = require('../game');

const P = (k) => [...Array(k)].map((_, i) => ({ id: `p${i}`, name: `P${i}` }));
const ok = (e) => assert.strictEqual(e, null, e);

// Hand names and ranks.
{
  const h = (a, b) => evaluate(a, b);
  assert.strictEqual(h([4, 5], [6, 7, 8, 1]).label, 'Straight to 8');
  assert.strictEqual(h([7, 7], [5, 5, 2, 1]).label, 'Two pair, 7s up');
  assert.strictEqual(h([3, 3], [3, 9, 9, 1]).label, 'Full house, 3s full');
  assert.strictEqual(h([9, 9], [9, 9, 1, 2]).label, 'Four 9s');
  assert.strictEqual(h([9, 2], [4, 6, 1, 7]).label, '9 high');
  assert.strictEqual(h([10, 10], [10, 6, 6, 6]).label, 'Full house, 10s full');
  // Two pair from three pairs uses the top two.
  assert.strictEqual(h([2, 2], [8, 8, 5, 5]).label, 'Two pair, 8s up');
  // Straight beats three of a kind; full house beats straight.
  assert.ok(h([4, 5], [6, 7, 8, 8]).full[0] > h([8, 1], [8, 8, 2, 3]).full[0]);
  // Same hand: higher private card wins.
  const a = h([9, 1], [5, 5, 3, 2]), b = h([8, 7], [5, 5, 3, 2]);
  assert.ok(a.full.join() > b.full.join() || a.full[a.full.length - 2] > b.full[b.full.length - 2]);
  assert.strictEqual(label('pair', 6), 'Pair of 6es');
}

// Rig a deal: set private cards and board directly after the hand starts.
function rig(g, hands, board) {
  hands.forEach((c, i) => { g.players[i].cards = c.slice().sort((x, y) => y - x); });
  g.board = board;
}

// A full hand: betting with no checking, then a called shot knocks out the best hand.
{
  const g = new CalledShot(P(3), { startChips: 60, turnSec: 0, seed: 3 });
  g.start(0);
  assert.strictEqual(g.phase, 'bet1');
  assert.strictEqual(g.pot, 3);
  assert.strictEqual(g.cap, 60);
  rig(g, [[4, 5], [9, 9], [1, 2]], [6, 7, 8, 9]);
  const first = g.players[g.turn].id;
  assert.strictEqual(first, 'p0');
  assert.ok(g.act('p0', { type: 'call' }));        // can't check
  ok(g.act('p0', { type: 'raise', to: 2 }));
  ok(g.act('p1', { type: 'raise', to: 5 }));
  ok(g.act('p2', { type: 'fold' }));
  ok(g.act('p0', { type: 'call' }));
  assert.strictEqual(g.phase, 'bet2');
  assert.strictEqual(g.pot, 13);
  ok(g.act('p0', { type: 'raise', to: 1 }));
  ok(g.act('p1', { type: 'call' }));
  assert.strictEqual(g.phase, 'shots');
  // p0 has a straight to 9 (5-9); p1 has four 9s? no: 9,9 + 9 on board = three 9s.
  assert.strictEqual(evaluate(g.players[0].cards, g.board).label, 'Straight to 9');
  assert.strictEqual(evaluate(g.players[1].cards, g.board).label, 'Three 9s');
  assert.ok(g.callShot('p1', null));                // not p1's turn yet
  ok(g.callShot('p0', null));
  ok(g.callShot('p1', { type: 'straight', num: 9 }));
  assert.strictEqual(g.phase, 'result');
  assert.deepStrictEqual(g.result.winners, [1]);
  assert.strictEqual(g.players[1].chips, 60 - 1 - 5 - 1 + 15);
  assert.strictEqual(g.players[0].chips, 60 - 7);
  assert.strictEqual(g.players[2].chips, 59);
  // Next hand: the opener moves on.
  g.tick(Date.now() + 1e6);
  assert.strictEqual(g.hand, 2);
  assert.strictEqual(g.dealer, 1);
}

// Bets are capped at the smallest stack, so there are no side pots.
{
  const g = new CalledShot(P(2), { startChips: 10, turnSec: 0, seed: 1 });
  g.players[1].chips = 4;
  g.start(0);
  assert.strictEqual(g.cap, 4);
  assert.strictEqual(g.maxBet(), 3);
  assert.ok(g.act('p0', { type: 'raise', to: 4 }));
  ok(g.act('p0', { type: 'raise', to: 3 }));
  ok(g.act('p1', { type: 'call' }));
  // Nobody can bet more, so round two is skipped and shots begin.
  assert.strictEqual(g.phase, 'shots');
}

// If every hand is shot down the pot is split, odd chip to the opener.
{
  const g = new CalledShot(P(2), { startChips: 60, turnSec: 0, seed: 5 });
  g.start(0);
  rig(g, [[1, 1], [2, 2]], [10, 9, 6, 3]);
  ok(g.act('p0', { type: 'raise', to: 2 }));
  ok(g.act('p1', { type: 'call' }));
  ok(g.act('p0', { type: 'raise', to: 1 }));
  ok(g.act('p1', { type: 'call' }));
  ok(g.callShot('p0', { type: 'pair', num: 2 }));
  ok(g.callShot('p1', { type: 'pair', num: 1 }));
  assert.ok(g.result.allShot);
  assert.strictEqual(g.players[0].chips + g.players[1].chips, 120);
  assert.strictEqual(g.players[0].chips, 60);
}

// Sealed shots: everyone chooses at once and nobody sees them until the showdown.
{
  const g = new CalledShot(P(2), { startChips: 60, turnSec: 0, shots: 'sealed', seed: 7 });
  g.start(0);
  ok(g.act('p0', { type: 'raise', to: 1 }));
  ok(g.act('p1', { type: 'call' }));
  ok(g.act('p0', { type: 'raise', to: 1 }));
  ok(g.act('p1', { type: 'call' }));
  ok(g.callShot('p1', { type: 'high', num: 10 }));
  assert.strictEqual(g.state('p0').players[1].shot, null);
  assert.strictEqual(g.state('p0').players[1].shotReady, true);
  assert.deepStrictEqual(g.state('p1').players[1].shot, { type: 'high', num: 10 });
  ok(g.callShot('p0', null));
  assert.strictEqual(g.phase, 'result');
}

// Escape line: 3 players with 60 each, line 90. Reaching it pays the line and shares the rest.
{
  const g = new CalledShot(P(3), { startChips: 60, turnSec: 0, seed: 9 });
  assert.strictEqual(g.line, 90);
  g.players[0].chips = 100; g.players[1].chips = 40; g.players[2].chips = 40;
  g.start(0);
  rig(g, [[10, 10], [1, 2], [3, 4]], [10, 10, 7, 6]);
  ok(g.act('p0', { type: 'raise', to: 1 }));
  ok(g.act('p1', { type: 'fold' }));
  ok(g.act('p2', { type: 'fold' }));
  // p0 had 99 + 3 pot = 102, escapes paying 90, 12 over shared 6/6.
  assert.strictEqual(g.players[0].status, 'safe');
  assert.strictEqual(g.players[0].place, 1);
  assert.strictEqual(g.players[1].chips, 45);
  assert.strictEqual(g.players[2].chips, 45);
  assert.strictEqual(g.phase, 'result');
}

// Running out of chips in escape mode means you're caught and the game ends.
{
  const g = new CalledShot(P(3), { startChips: 60, turnSec: 0, seed: 11 });
  g.players[2].chips = 2;
  g.start(0);
  rig(g, [[10, 10], [1, 2], [3, 4]], [10, 10, 7, 6]);
  ok(g.act('p0', { type: 'raise', to: 1 }));
  ok(g.act('p1', { type: 'fold' }));
  ok(g.act('p2', { type: 'call' }));
  assert.strictEqual(g.phase, 'shots');
  ok(g.callShot('p0', null)); ok(g.callShot('p2', null));
  assert.strictEqual(g.phase, 'over');
  assert.strictEqual(g.players[2].status, 'out');
  assert.strictEqual(g.players[2].place, 3);
  assert.strictEqual(g.players[0].place, 1);
}

// Timeouts fold; bots play whole games to the end.
{
  const g = new CalledShot(P(1), { startChips: 24, turnSec: 20, seed: 2, bots: 3, botMs: [10, 20], resultSec: 1 });
  g.start(0);
  let t = 0;
  for (let i = 0; i < 20000 && !g.finished; i++) {
    t += 500;
    if (g.waitingOn(0)) { t += 20000; }
    g.tick(t);
    const sum = g.players.reduce((a, p) => a + p.chips, 0) + g.pot + g.players.reduce((a, p) => a + (p.paid || 0), 0);
    assert.strictEqual(sum, 96, 'chips are conserved');
  }
  assert.ok(g.finished, 'bot game finishes');
  assert.deepStrictEqual(g.players.map((p) => p.place).filter((x) => x == null), []);
}
for (const goal of ['last', 'escape']) for (let seed = 1; seed <= 12; seed++) {
  const g = new CalledShot([], { startChips: 40, turnSec: 30, seed, bots: 2 + (seed % 4), goal, ante: seed % 2 ? 'rising' : 'flat', shots: seed % 3 ? 'open' : 'sealed', botMs: [10, 20], resultSec: 1 });
  g.start(0);
  let t = 0;
  for (let i = 0; i < 40000 && !g.finished; i++) { t += 100; g.tick(t); }
  assert.ok(g.finished, `bot game ${goal} ${seed} finishes`);
  assert.strictEqual(g.players.filter((p) => p.place === 1).length >= 1, true);
}

console.log('calledshot: all tests passed');
