const assert = require('assert');
const { TwentyOrOne, evaluate, makeDeck, mulberry32 } = require('../game');
const ok = (e) => assert.strictEqual(e, null);
const num = (id, value, color = 0) => ({ id, kind: 'num', value, color });

// Deck: 44 numbers (0-10 x 4 colors) + 4 multiply + 4 root.
const deck = makeDeck(mulberry32(1));
assert.strictEqual(deck.length, 52);
assert.strictEqual(new Set(deck.map((c) => c.id)).size, 52);

// Evaluate: precedence, roots, multiply replacing a base op, errors.
const hand = { numbers: [num(1, 4), num(2, 3), num(3, 8), num(4, 2)], specials: [] };
assert.strictEqual(evaluate(hand, { order: [1, 2, 3, 4], ops: ['+', '-', '/'], roots: [] }).value, 4 + 3 - 4);
assert.strictEqual(evaluate(hand, { order: [3, 4, 1, 2], ops: ['/', '+', '-'], roots: [] }).value, 8 / 2 + 4 - 3);
assert.match(evaluate(hand, { order: [1, 2, 3, 4], ops: ['+', '+', '/'], roots: [] }).error, /at most once/);
assert.match(evaluate(hand, { order: [1, 2, 3, 4], ops: ['+', '*', '/'], roots: [] }).error, /×/);
assert.match(evaluate(hand, { order: [1, 1, 3, 4], ops: ['+', '-', '/'], roots: [] }).error, /exactly once/);
const zero = { numbers: [num(1, 4), num(2, 0), num(3, 8), num(4, 2)], specials: [] };
assert.match(evaluate(zero, { order: [1, 2, 3, 4], ops: ['/', '+', '-'], roots: [] }).error, /zero/);
const special = { numbers: [num(1, 4), num(2, 3), num(3, 9), num(4, 2)], specials: [{ id: 50, kind: 'x' }, { id: 51, kind: 'root' }] };
assert.strictEqual(evaluate(special, { order: [1, 2, 3, 4], ops: ['*', '+', '-'], roots: [3] }).value, 4 * 3 + 3 - 2);
assert.match(evaluate(special, { order: [1, 2, 3, 4], ops: ['*', '+', '-'], roots: [] }).error, /√/);

// A full hand with three players.
const P = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase() }));
let t = 0;
let g = new TwentyOrOne(P, { seed: 3, startChips: 10, maxHands: 3 });
g.startHand(t);
assert.strictEqual(g.pot, 3);
assert.ok(g.players.every((p) => p.chips === 9 && p.hand.numbers.length === 3));
// Hidden card stays hidden from others.
const sb = g.state('b');
assert.strictEqual(sb.players[0].numbers.find((c) => c.kind === 'hidden') !== undefined, true);
assert.strictEqual(sb.players[1].numbers.every((c) => c.kind === 'num'), true);
assert.ok(!JSON.stringify(sb).includes('"id":"a"'), 'no player ids leak');
// Betting: first to act is left of dealer (dealer 0 -> seat 1).
assert.strictEqual(g.turn, 1);
assert.match(g.act('a', { type: 'check' }, t), /turn/);
assert.match(g.act('b', { type: 'bet', amount: 50 }, t), /most/);
ok(g.act('b', { type: 'bet', amount: 2 }, t));
assert.match(g.act('c', { type: 'check' }, t), /call/);
ok(g.act('c', { type: 'bet', amount: 4 }, t)); // raise
ok(g.act('a', { type: 'fold' }, t));
ok(g.act('b', { type: 'call' }, t));
assert.strictEqual(g.street, 2);
assert.strictEqual(g.pot, 3 + 8);
assert.ok(g.players[1].hand.numbers.length === 4 && g.players[0].hand.numbers.length === 3);
ok(g.act('b', { type: 'check' }, t)); ok(g.act('c', { type: 'check' }, t));
assert.strictEqual(g.phase, 'build');

// Both pick a valid equation: b high, c low -> split.
function anyEq(h) {
  const ids = h.numbers.map((c) => c.id);
  const xs = h.specials.filter((c) => c.kind === 'x').length;
  const rs = h.specials.filter((c) => c.kind === 'root').length;
  const ops = [...Array(xs).fill('*'), '+', '-', '/'].slice(0, 3);
  for (let rot = 0; rot < 24; rot++) {
    const order = ids.slice(rot % 4).concat(ids.slice(0, rot % 4));
    const opsTry = rot < 12 ? ops : ops.slice().reverse();
    const eq = { order, ops: opsTry, roots: order.slice(0, rs) };
    if (!evaluate(h, eq).error) return eq;
  }
  throw new Error('no valid eq');
}
ok(g.submit('b', anyEq(g.players[1].hand), 'high', t));
assert.strictEqual(g.phase, 'build');
ok(g.submit('c', anyEq(g.players[2].hand), 'low', t));
assert.strictEqual(g.phase, 'result');
const r = g.result;
assert.strictEqual(r.highWinner, 1); assert.strictEqual(r.lowWinner, 2);
assert.strictEqual(r.payouts[1] + r.payouts[2], 11);
assert.strictEqual(g.players.reduce((s, p) => s + p.chips, 0), 30, 'chips conserved');
// Others now see revealed hands.
assert.ok(g.state('a').players[1].numbers.every((c) => c.kind === 'num'));

// Next hand by timer; everyone folds to a bet -> uncontested.
t += 20000; g.tick(t);
assert.strictEqual(g.handNo, 2);
const order = () => g.players[g.turn].id;
ok(g.act(order(), { type: 'bet', amount: 1 }, t));
ok(g.act(order(), { type: 'fold' }, t));
ok(g.act(order(), { type: 'fold' }, t));
assert.strictEqual(g.phase, 'result'); assert.ok(g.result.uncontested);
assert.strictEqual(g.players.reduce((s, p) => s + p.chips, 0), 30);

// Timeouts: slow bettor checks or folds; build timeout folds non-submitters.
t += 20000; g.tick(t);
assert.strictEqual(g.handNo, 3);
const first = g.turn;
t += 46000; g.tick(t);
assert.notStrictEqual(g.turn, first);
while (g.phase === 'betting') { t += 46000; g.tick(t); }
assert.strictEqual(g.phase, 'build');
t += 121000; g.tick(t);
assert.strictEqual(g.phase, 'result');
assert.strictEqual(g.carry, g.result.pot);
t += 20000; g.tick(t);
assert.ok(g.finished, 'ends after maxHands');

// Game ends when only one player has chips.
g = new TwentyOrOne(P.slice(0, 2), { seed: 9, startChips: 1 });
g.startHand(0); // both ante their last chip, cap 0
assert.strictEqual(g.cap, 0);
ok(g.act(g.players[g.turn].id, { type: 'fold' }, 0));
g.tick(100000);
assert.ok(g.finished);

console.log('all twentyorone tests passed');
