'use strict';
const assert = require('assert');
const { Shardcall, binomAtLeast, countColor, autoFinish, nextToll, COLORS } = require('../game');

const P = (k) => [...Array(k)].map((_, i) => ({ id: `p${i}`, name: `P${i}` }));
const ok = (e) => assert.strictEqual(e, null, e);
const wealth = (g) => g.players.reduce((a, p) => a + p.coins + p.lenses, 0)
  + (g.claim && g.phase === 'claim' ? g.claim.stake.c + g.claim.stake.l : 0)
  + (g.duel ? g.duel.stake.dec.c + g.duel.stake.dec.l + g.duel.stake.dbt.c + g.duel.stake.dbt.l : 0);

// Helpers.
{
  assert.strictEqual(binomAtLeast(10, 0.5, 0), 1);
  assert.strictEqual(binomAtLeast(3, 0.5, 4), 0);
  assert.ok(Math.abs(binomAtLeast(2, 0.5, 1) - 0.75) < 1e-9);
  assert.ok(Math.abs(binomAtLeast(3, 0.5, 3) - 0.125) < 1e-9);
  assert.strictEqual(countColor(['ember', 'prism', 'tide', 'ember'], 'ember'), 3);
  assert.strictEqual(countColor(['prism'], 'moss'), 1);
  assert.deepStrictEqual([2, 3, 4, 5, 6, 8].map(autoFinish), [1, 1, 2, 2, 3, 3]);
  assert.deepStrictEqual([1, 9, 10, 11, 14, 15].map(nextToll), [10, 10, 15, 15, 15, 20]);
}

// Deal: one shard per lens, decks of 50 + prisms.
{
  const g = new Shardcall(P(3), { seed: 4, lenses: 4, prism: 15 });
  g.start(0);
  assert.strictEqual(g.deckSize, 65);
  assert.ok(g.players.every((p) => p.hand.length === 4));
  assert.strictEqual(g.totalCards, 12);
  const st = g.state('p1');
  assert.ok(st.players[1].hand && !st.players[0].hand && !st.players[2].hand);
}

// Trust, then a doubt that's called: the claim fails and the doubter wins.
{
  const g = new Shardcall(P(3), { seed: 7, coins: 8, lenses: 5, turnSec: 0 });
  g.start(0);
  g.starter = 0; g.setTurn(0, 0);
  // Rig the hands: 3 ember out in all, counting prisms.
  g.players[0].hand = ['ember', 'moss', 'moss', 'tide', 'dusk'];
  g.players[1].hand = ['ember', 'amber', 'amber', 'tide', 'dusk'];
  g.players[2].hand = ['prism', 'amber', 'moss', 'tide', 'tide'];
  const start = wealth(g);
  assert.ok(g.declare('p1', { color: 'ember', count: 2, c: 1 }, 0)); // not their turn
  assert.ok(g.declare('p0', { color: 'prism', count: 2, c: 1 }, 0)); // prism can't be named
  assert.ok(g.declare('p0', { color: 'ember', count: 16, c: 1 }, 0)); // only 15 out
  assert.ok(g.declare('p0', { color: 'ember', count: 2, l: 5 }, 0)); // must keep a lens
  ok(g.declare('p0', { color: 'ember', count: 2, c: 1, l: 1 }, 0));
  assert.strictEqual(g.players[0].coins, 7); assert.strictEqual(g.players[0].lenses, 4);
  assert.strictEqual(wealth(g), start);
  assert.ok(g.declare('p1', { color: 'tide', count: 2, c: 1 }, 0)); // must go higher
  ok(g.declare('p1', { color: 'ember', count: 4, c: 2 }, 0)); // trusts p0: p0's stake comes back
  assert.strictEqual(g.players[0].coins, 8); assert.strictEqual(g.players[0].lenses, 5);
  assert.ok(g.trail[0].trusted);
  assert.strictEqual(g.turn, 2);
  assert.ok(g.doubt('p2', { c: 1 }, 0)); // must match 2
  ok(g.doubt('p2', { c: 2 }, 0)); // call: showdown
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.result.actual, 3);
  assert.strictEqual(g.result.winner, 2);
  assert.strictEqual(g.players[2].coins, 10);
  assert.strictEqual(g.players[1].coins, 6);
  assert.strictEqual(g.starter, 1); // loser opens
  assert.strictEqual(wealth(g), start);
  const st = g.state('p0');
  assert.ok(st.players.every((p) => p.hand)); // a showdown shows every hand
  g.tick(g.phaseEnd);
  assert.strictEqual(g.round, 2);
  assert.strictEqual(g.turn, 1);
}

// Raises, lens stakes and folds. Lenses won become coins.
{
  const g = new Shardcall(P(2), { seed: 3, coins: 8, lenses: 5, turnSec: 0 });
  g.start(0);
  g.setTurn(0, 0);
  ok(g.declare('p0', { color: 'moss', count: 3, c: 1 }, 0));
  ok(g.doubt('p1', { c: 1, l: 2 }, 0)); // raise to 3
  assert.strictEqual(g.phase, 'duel');
  assert.strictEqual(g.turn, 0);
  assert.ok(g.respond('p0', { act: 'raise', c: 1 }, 0)); // 2 isn't above 3
  ok(g.respond('p0', { act: 'raise', c: 1, l: 3 }, 0)); // to 5
  assert.strictEqual(g.turn, 1);
  ok(g.respond('p1', { act: 'fold' }, 0));
  assert.strictEqual(g.result.kind, 'fold');
  assert.strictEqual(g.result.winner, 0);
  assert.strictEqual(g.players[0].coins, 8 + 3); // 1 coin + 2 lenses won, as coins
  assert.strictEqual(g.players[0].lenses, 5);
  assert.strictEqual(g.players[1].lenses, 3);
  assert.strictEqual(g.players[1].coins, 7);
  assert.ok(!g.state('p1').players[0].hand); // a fold shows nothing
}

// Raise cap and all-in calls.
{
  const g = new Shardcall(P(2), { seed: 5, coins: 5, lenses: 3, turnSec: 0 });
  g.start(0);
  g.setTurn(0, 0);
  g.players[1].coins = 1; g.players[1].lenses = 1;
  ok(g.declare('p0', { color: 'tide', count: 1, c: 3 }, 0));
  assert.ok(g.doubt('p1', { c: 2 }, 0)); // not enough coins
  ok(g.doubt('p1', { c: 1 }, 0)); // all in for 1
  assert.ok(g.phase === 'reveal' || g.phase === 'over');
  // The extra 2 went back to p0.
  assert.ok(g.players[0].coins + g.players[1].coins === 6);
}

// Lens buying.
{
  const g = new Shardcall(P(2), { seed: 1, coins: 3, lenses: 4 });
  g.start(0);
  assert.ok(g.buyLens('p0')); // already at max
  g.players[0].lenses = 2;
  ok(g.buyLens('p0'));
  assert.strictEqual(g.players[0].lenses, 3); assert.strictEqual(g.players[0].coins, 2);
  ok(g.buyLens('p0'));
  assert.ok(g.buyLens('p0')); // max again
  g.players[0].lenses = 1; g.players[0].coins = 1;
  assert.ok(g.buyLens('p0')); // no coin to spare
  const h = new Shardcall(P(2), { buy: false });
  h.start(0);
  h.players[0].lenses = 2;
  assert.ok(h.buyLens('p0'));
}

// Bot games always finish, keep wealth (minus tolls), and stop at the right size.
for (let seed = 1; seed <= 60; seed++) {
  const n = 2 + (seed % 7);
  const g = new Shardcall([{ id: 'h', name: 'H' }], { seed, bots: n - 1, botMs: [10, 20], revealMs: 50, turnSec: 5, limit: seed % 3 ? 0 : 20, toll: seed % 2 === 0, coins: [5, 8, 12][seed % 3], lenses: [3, 4, 5, 6][seed % 4] });
  g.start(0);
  let t = 0, prevRound = 0, base = wealth(g);
  let steps = 0;
  while (!g.finished && steps < 400000) {
    t += 25;
    const before = g.round;
    g.tick(t);
    if (g.round !== before && g.o.toll) {
      // Recount after toll days (a toll costs each player still in a coin).
      base = wealth(g);
    }
    assert.ok(g.round >= prevRound);
    prevRound = g.round;
    if (g.round === before && !g.finished) assert.strictEqual(wealth(g), base, `seed ${seed} wealth`);
    for (const p of g.players) { assert.ok(p.coins >= 0 && p.lenses >= 1, `seed ${seed} purse`); if (p.alive) assert.ok(p.hand.length >= 1); }
    steps++;
  }
  assert.ok(g.finished, `seed ${seed} didn't finish (round ${g.round})`);
  const left = g.players.filter((p) => p.alive).length;
  if (!g.o.limit) assert.strictEqual(left, Math.max(1, Math.min(autoFinish(n), n - 1)), `seed ${seed} left ${left}`);
  assert.ok(g.winners.length >= 1 && g.winners.every((i) => g.players[i].alive));
  assert.strictEqual(g.standing.length, n);
}

// Timeouts play for a human; a full table of 8 deals 40 shards from 60.
{
  const g = new Shardcall(P(8), { seed: 9, turnSec: 30, botMs: [10, 20] });
  g.start(0);
  assert.strictEqual(g.totalCards, 40);
  const t0 = g.players[g.turn].actAt;
  assert.strictEqual(t0, 30000);
  g.tick(t0);
  assert.ok(g.claim && g.claim.seat >= 0);
  assert.ok(COLORS.includes(g.claim.color));
}

console.log('shardcall tests passed');
