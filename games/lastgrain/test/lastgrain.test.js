'use strict';
const assert = require('assert');
const { LastGrain } = require('../game');

const P = (k) => [...Array(k)].map((_, i) => ({ id: `p${i}`, name: `P${i}` }));
const ok = (e) => assert.strictEqual(e, null, e);

// A full round: everyone holds, one sits out in the countdown, the longest holder wins.
{
  const g = new LastGrain(P(3), { bankSec: 60, rounds: 3, countdownSec: 5, seed: 1 });
  g.start(0);
  assert.strictEqual(g.phase, 'ready');
  ok(g.press('p0', 100)); ok(g.press('p1', 200));
  assert.strictEqual(g.phase, 'ready');
  assert.deepStrictEqual(g.state('p2').players.map((p) => p.ready), [true, true, false]);
  ok(g.press('p2', 300));
  assert.strictEqual(g.phase, 'countdown');
  g.takeNotify();
  // Letting go in the countdown is free and only the player who let go hears about it.
  ok(g.release('p2', 1000));
  assert.deepStrictEqual(g.takeNotify(), { all: false, ids: ['p2'] });
  // Nobody can see who is still holding.
  assert.deepStrictEqual(g.state('p0').players.map((p) => p.ready), [null, null, null]);
  g.tick(5300);
  assert.strictEqual(g.phase, 'auction');
  assert.strictEqual(g.auctionStart, 5300);
  g.takeNotify();
  ok(g.release('p0', 9300));
  assert.strictEqual(g.players[0].bank, 56000);
  assert.deepStrictEqual(g.takeNotify(), { all: false, ids: ['p0'] });
  assert.strictEqual(g.phase, 'auction');
  ok(g.release('p1', 15300));
  assert.strictEqual(g.phase, 'result');
  assert.strictEqual(g.players[1].gems, 1);
  assert.strictEqual(g.players[1].bank, 50000);
  assert.strictEqual(g.players[2].bank, 60000);
  const h = g.history[0];
  assert.strictEqual(h.winner, 1); assert.strictEqual(h.winTime, 10000);
  // Default reveal shows the winning time but not everyone's times.
  const s = g.state('p0');
  assert.strictEqual(s.history[0].winTime, 10000);
  assert.strictEqual(s.history[0].times, null);
  assert.strictEqual(s.history[0].mine, 4000);
  // Banks of others stay hidden.
  assert.deepStrictEqual(s.players.map((p) => p.bank), [56000, null, null]);
  g.tick(15300 + 6000);
  assert.strictEqual(g.phase, 'ready'); assert.strictEqual(g.round, 2);
}
// Running out of sand stops you automatically; equal holds are a tie and nobody wins.
{
  const g = new LastGrain(P(2), { bankSec: 60, rounds: 2, countdownSec: 3, seed: 2 });
  g.start(0);
  g.players[0].bank = 2000; g.players[1].bank = 2000;
  g.press('p0', 0); g.press('p1', 0);
  g.tick(3000);
  assert.strictEqual(g.phase, 'auction');
  g.tick(5000);
  assert.strictEqual(g.phase, 'over', 'no sand left ends the game');
  assert.strictEqual(g.history[0].winner, null);
  assert.ok(g.history[0].tie);
  assert.deepStrictEqual(g.players.map((p) => [p.bank, p.gems]), [[0, 0], [0, 0]]);
}
// The ready timer starts the countdown without stragglers; they sit the round out.
{
  const g = new LastGrain(P(3), { rounds: 2, seed: 3 });
  g.start(0);
  g.press('p0', 10);
  g.tick(20000);
  assert.strictEqual(g.phase, 'countdown');
  g.tick(25000);
  g.release('p0', 25100);
  assert.strictEqual(g.phase, 'result');
  assert.strictEqual(g.history[0].winner, 0);
  assert.strictEqual(g.history[0].winTime, 100);
}
// Disconnecting while holding lets go; an offline player doesn't hold up the ready phase.
{
  const g = new LastGrain(P(2), { rounds: 2, countdownSec: 3, seed: 4 });
  g.start(0);
  g.setOnline('p1', false, 0);
  g.press('p0', 50);
  assert.strictEqual(g.phase, 'countdown');
}
// Final round counts double when chosen; most gems wins, more sand left breaks ties.
{
  const g = new LastGrain(P(2), { bankSec: 60, rounds: 2, countdownSec: 3, finalDouble: 'yes', resultSec: 1, seed: 5 });
  g.start(0);
  g.press('p0', 0); g.press('p1', 0); g.tick(3000);
  g.release('p1', 4000); g.release('p0', 6000);
  assert.strictEqual(g.players[0].gems, 1);
  g.tick(7000);
  assert.strictEqual(g.value(), 2);
  g.press('p0', 7000); g.press('p1', 7000); g.tick(10000);
  g.release('p0', 11000); g.release('p1', 12000);
  assert.strictEqual(g.phase, 'over');
  assert.deepStrictEqual(g.players.map((p) => p.gems), [1, 2]);
  const s = g.state('p0');
  assert.deepStrictEqual(s.players.map((p) => p.place), [2, 1]);
  assert.ok(s.history[0].times, 'everything is revealed at the end');
}
// Bots play whole games on their own, never overspend, and always finish.
for (let seed = 1; seed <= 30; seed++) {
  const g = new LastGrain([], { bots: 5, bankSec: 60, rounds: 9, seed });
  g.start(0);
  let t = 0;
  while (!g.finished && t < 3e6) { t += 50; g.tick(t); }
  assert.ok(g.finished, `seed ${seed} finished`);
  assert.ok(g.history.length === 9 || g.players.every((p) => p.bank === 0), 'all rounds played unless every hourglass ran dry');
  for (const p of g.players) assert.ok(p.bank >= 0 && p.bank <= 60000);
  const gems = g.players.reduce((a, p) => a + p.gems, 0);
  assert.strictEqual(gems, g.history.filter((h) => h.winner != null).length);
}
// A human plus bots: bots hold during ready, and the human's quiet release doesn't wake others.
{
  const g = new LastGrain(P(1), { bots: 2, rounds: 3, seed: 9 });
  g.start(0);
  g.tick(2000);
  assert.deepStrictEqual(g.players.map((p) => p.holding), [false, true, true]);
  g.press('p0', 2100);
  assert.strictEqual(g.phase, 'countdown');
}
console.log('lastgrain ok');

// Bluff mode: a fake hold lights your lantern, spends nothing, can't win, and is limited.
{
  const { LastGrain: LG } = require('../game');
  const g = new LG(P(3), { bankSec: 60, rounds: 3, countdownSec: 3, bluff: 3, resultSec: 1, seed: 11 });
  g.start(0);
  assert.strictEqual(g.press('p0', 0, 'fake'), null);
  g.press('p1', 0); g.press('p2', 0);
  assert.strictEqual(g.phase, 'countdown', 'a fake hold counts as ready');
  // Everyone sees lanterns; a fake one looks just like a real one.
  assert.deepStrictEqual(g.state('p1').players.map((p) => p.lit), [true, true, true]);
  assert.strictEqual(g.state('p1').players[0].fakesLeft, undefined, 'bluff counts stay private');
  g.tick(3000);
  assert.strictEqual(g.phase, 'auction');
  assert.ok(!g.players[0].inRound, 'a fake hold is not a bid');
  g.takeNotify();
  // Letting go for real is visible in bluff mode...
  g.release('p1', 4000);
  assert.strictEqual(g.takeNotify().all, true);
  assert.deepStrictEqual(g.state('p0').players.map((p) => p.lit), [true, false, true]);
  // ...unless you cover it with a fake hold first.
  g.press('p2', 4500, 'fake');
  assert.ok(g.players[2].holding && g.players[2].fake, 'can hold both at once');
  assert.deepStrictEqual(g.state('p0').players.map((p) => p.lit), [true, false, true]);
  g.release('p2', 4600);
  assert.strictEqual(g.phase, 'result', 'round ends when the last real hold ends');
  assert.strictEqual(g.history[0].winner, 2);
  assert.strictEqual(g.players[0].bank, 60000, 'fake holds are free');
  assert.deepStrictEqual(g.players.map((p) => p.fakesLeft), [2, 3, 2]);
  assert.ok(g.players.every((p) => !p.fake), 'lanterns go out between rounds');
  // Several fake presses in one round only use one bluff.
  g.tick(5600);
  g.press('p0', 5600, 'fake'); g.release('p0', 5700, 'fake'); g.press('p0', 5800, 'fake');
  assert.strictEqual(g.players[0].fakesLeft, 1);
  // Bluffs run out.
  const h = new LG(P(2), { bluff: 3, seed: 12 });
  h.start(0); h.players[0].fakesLeft = 0;
  assert.match(h.press('p0', 0, 'fake'), /No bluffs/);
  // Off by default.
  const k = new LG(P(2), { seed: 13 });
  k.start(0);
  assert.match(k.press('p0', 0, 'fake'), /off/);
  assert.strictEqual(k.state('p0').players[0].lit, null);
}
// Bots bluff and still finish games cleanly.
for (let seed = 1; seed <= 20; seed++) {
  const { LastGrain: LG } = require('../game');
  const g = new LG([], { bots: 5, bankSec: 60, rounds: 9, bluff: 'unlimited', seed });
  g.start(0);
  let t = 0, fakes = 0;
  while (!g.finished && t < 3e6) { t += 50; g.tick(t); fakes += g.players.filter((p) => p.fake).length; }
  assert.ok(g.finished);
  if (seed === 1) assert.ok(fakes > 0, 'bots use fake holds');
}
console.log('lastgrain bluff ok');
