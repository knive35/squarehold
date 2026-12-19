'use strict';
const assert = require('assert');
const L = require('../public/logic');
const { Glimpse } = require('../game');

const C = (t) => t.split(' ').map((x) => ({ r: { A: 14, K: 13, Q: 12, J: 11, T: 10 }[x[0]] || Number(x[0]), s: x[1] }));
const ev = (t) => L.evaluate(C(t));
const ok = (e) => assert.strictEqual(e, null, e);
const P = (k) => [...Array(k)].map((_, i) => ({ id: `p${i}`, name: `P${i}` }));

// Hand ranking: categories, kickers, the wheel, suits never break ties.
{
  const order = ['As Ks Qs Js Ts', '9h 9d 9c 9s 2h', 'Kh Kd Kc 4s 4h', '2h 7h 9h Jh Ah', '6d 7h 8c 9s Th', 'Ah 2d 3c 4s 5h', 'Qh Qd Qc 7s 2h', 'Jh Jd 4c 4s Ah', 'Th Td 8c 4s 2h', 'Ah Jd 8c 4s 2h'];
  for (let i = 1; i < order.length; i++) assert.ok(L.cmp(ev(order[i - 1]), ev(order[i])) > 0, `${order[i - 1]} > ${order[i]}`);
  assert.ok(L.cmp(ev('Th Td Ac 4s 2h'), ev('Ts Tc Kd 4h 2c')) > 0); // kicker
  assert.strictEqual(L.cmp(ev('Th Td Ac 4s 2h'), ev('Ts Tc Ad 4h 2c')), 0); // suits don't count
  assert.ok(L.cmp(ev('2h 3d 4c 5s 6h'), ev('Ah 2d 3c 4s 5h')) > 0); // six-high beats the wheel
  assert.strictEqual(L.describe(ev('Kh Kd Kc 4s 4h')), 'Full house, kings over fours');
  assert.strictEqual(L.label(5, 16), 'B2');
  assert.strictEqual(L.label(19, 20), 'E4');
  const b = L.bestPicks([...C('2c 9d Kh Ks'), null], C('Kc 4d 7s'));
  assert.deepStrictEqual(b.picks, [2, 3]);
}

// Table mode: board hidden during picks, a deal resolves, first to target wins.
{
  const g = new Glimpse(P(2), { target: 2, seed_: 7, readyMs: 10, revealMs: 10 });
  g.start(0);
  assert.strictEqual(g.state('p0').board, null);
  g.tick(10); // glimpse
  assert.strictEqual(g.phase, 'glimpse');
  assert.ok(g.state('p0').board.every(Boolean));
  assert.strictEqual(g.state('p0').river, null); // river comes after by default
  ok(g.ready('p0', 20)); ok(g.ready('p1', 20));
  assert.strictEqual(g.phase, 'pick');
  assert.ok(g.state('p0').board.every((c) => c === null));
  assert.strictEqual(g.state('p0').river.length, 3);
  assert.ok(g.pick('p0', { cards: [1, 1] }, 30));
  let deals = 0;
  while (!g.finished && deals < 40) {
    if (g.phase !== 'pick') { g.tick(g.deadline); for (const id of ['p0', 'p1']) if (g.phase === 'glimpse') g.ready(id, g.deadline - 1); continue; }
    const best = L.bestPicks(g.deal.board, g.deal.river).picks;
    const t = g.phaseEnd - 5;
    ok(g.pick('p0', { cards: best, lock: true }, t));
    ok(g.pick('p1', { cards: [0, 1].includes(best[0]) || [0, 1].includes(best[1]) ? [2, 3] : [0, 1], lock: true }, t));
    assert.ok(['reveal', 'over'].includes(g.phase));
    const r = g.state('p1').result;
    assert.ok(r.top.includes(0));
    deals++;
  }
  assert.ok(g.finished);
  assert.deepStrictEqual(g.winners, [0]);
  assert.strictEqual(g.players[0].points, 2);
}

// Peeks show one card to that player only; picks still count when time runs out.
{
  const g = new Glimpse(P(2), { peeks: 1, seed_: 3, readyMs: 10, revealMs: 10, river: 'before' });
  g.start(0); g.tick(10);
  assert.strictEqual(g.state('p0').river.length, 3); // river shown during the glimpse
  g.tick(g.phaseEnd);
  assert.strictEqual(g.phase, 'pick');
  ok(g.peek('p0', { card: 4 }, g.phaseEnd - 100));
  assert.ok(g.state('p0').board[4]);
  assert.strictEqual(g.state('p1').board[4], null);
  assert.ok(g.peek('p0', { card: 5 }, g.phaseEnd - 100));
  ok(g.pick('p0', { cards: [4, 5] }, g.phaseEnd - 50));
  g.tick(g.phaseEnd);
  assert.strictEqual(g.phase, 'reveal');
  assert.ok(g.last.hands[0]);
  assert.ok(!g.last.hands[1]);
  assert.strictEqual(g.last.winner, 0);
}

// Ladder: the bottom two duel, the winner climbs, the game ends with the same pair at the bottom.
{
  const g = new Glimpse(P(4), { mode: 'ladder', seed: 'random', seed_: 11, readyMs: 10, revealMs: 10 });
  g.start(0);
  assert.strictEqual(g.stage, 'duel');
  const order = g.ladder.slice();
  assert.deepStrictEqual(g.deal.playing, [order[3], order[2]].sort());
  // The challenger from the bottom always plays the best cards: they must climb to the top.
  const climber = order[3];
  let n = 0;
  while (!g.finished && n++ < 60) {
    if (g.phase !== 'pick') { g.tick(g.deadline); continue; }
    const best = L.bestPicks(g.deal.board, g.deal.river).picks;
    for (const s of g.deal.playing) {
      const other = [...Array(g.o.cards).keys()].filter((i) => !best.includes(i)).slice(0, 2);
      const cards = s === climber ? best : other;
      // Make sure the loser's two cards can't tie the best hand.
      ok(g.pick(g.players[s].id, { cards, lock: true }, g.phaseEnd - 5));
    }
    if (g.phase === 'reveal' && g.last.winner == null && g.last.draw) continue;
  }
  assert.ok(g.finished);
  assert.strictEqual(g.ladder[0], climber);
  assert.ok(g.duels.length >= 3);
  assert.strictEqual(g.falls.length, 1);
}

// Seeding deal: everyone plays once and the hands set the ladder; bots finish games alone.
{
  const g = new Glimpse(P(1), { mode: 'ladder', bots: 5, skill: 'sharp', peeks: 1, seed_: 5, readyMs: 10, revealMs: 10, glimpseSec: 10, pickSec: 30 });
  g.start(0);
  assert.strictEqual(g.stage, 'seed');
  assert.strictEqual(g.deal.playing.length, 6);
  let t = 0;
  while (!g.finished && t < 4e6) {
    t = g.deadline ?? t + 1000;
    if (g.phase === 'glimpse') g.ready('p0', t - 1);
    if (g.phase === 'pick' && g.plays(0) && !g.deal.locked[0]) g.pick('p0', { cards: [0, 1], lock: true }, t - 1);
    g.tick(t);
  }
  assert.ok(g.finished, 'ladder with bots finishes');
  assert.strictEqual(g.standing.length, 6);
  assert.strictEqual(g.falls.length, 2); // six or more: the bottom two fall
  const s = g.state('p0');
  assert.ok(s.board.every(Boolean));
}

// Two players can't ladder; table mode with bots runs to a winner.
{
  const g = new Glimpse(P(1), { mode: 'ladder', bots: 1, seed_: 9, readyMs: 10, revealMs: 10 });
  assert.strictEqual(g.o.mode, 'table');
  const h = new Glimpse(P(1), { bots: 3, target: 3, ties: 'split', seed_: 2, readyMs: 10, revealMs: 10 });
  h.start(0);
  h.setOnline('p0', false, 0); // away players don't hold the table up
  let t = 0;
  while (!h.finished && t < 4e6) { t = h.deadline ?? t + 1000; h.tick(t); }
  assert.ok(h.finished);
  assert.ok(h.winners.every((w) => h.players[w].points >= 3) || h.dealNo >= 18);
}

console.log('glimpse tests passed');
