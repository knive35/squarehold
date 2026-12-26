'use strict';
// Twenty or One bot. It deals out the unseen cards many times to see how often its best High or
// Low would win a share of the pot, then bets on that. It only uses cards it could really see.
const { between, best } = require('../_shared/brain');
const { makeDeck } = require('./game');

const ORDERS = [];
(function perm(rest, out) { if (!rest.length) ORDERS.push(out); rest.forEach((x, i) => perm(rest.filter((_, j) => j !== i), [...out, x])); })([0, 1, 2, 3], []);

const opSets = new Map(); // times cards held -> every legal run of three operators
function ops(xs) {
  if (!opSets.has(xs)) {
    const out = [];
    for (const a of '+-/*') for (const b of '+-/*') for (const c of '+-/*') {
      const run = [a, b, c], base = run.filter((o) => o !== '*');
      if (3 - base.length === xs && new Set(base).size === base.length) out.push(run);
    }
    opSets.set(xs, out);
  }
  return opSets.get(xs);
}
const rootSets = [...Array(16).keys()].map((m) => [0, 1, 2, 3].filter((i) => m & (1 << i)));

function value(v, o) {
  let sum = 0, term = v[0], sign = 1;
  for (let i = 0; i < 3; i++) {
    const x = v[i + 1];
    if (o[i] === '*') term *= x;
    else if (o[i] === '/') { if (x === 0) return NaN; term /= x; }
    else { sum += sign * term; sign = o[i] === '+' ? 1 : -1; term = x; }
  }
  return sum + sign * term;
}
// Closest this hand can get to 20 and to 1. With `full`, also returns the equations.
function reach(numbers, specials, full) {
  const xs = specials.filter((c) => c.kind === 'x').length, roots = specials.length - xs;
  const out = { high: Infinity, low: Infinity, eqHigh: null, eqLow: null };
  for (const set of rootSets) {
    if (set.length !== roots) continue;
    const vals = numbers.map((c, i) => (set.includes(i) ? Math.sqrt(c.value) : c.value));
    for (const ord of ORDERS) {
      const v = [vals[ord[0]], vals[ord[1]], vals[ord[2]], vals[ord[3]]];
      for (const o of ops(xs)) {
        const x = value(v, o);
        if (Number.isNaN(x)) continue;
        const h = Math.abs(x - 20), l = Math.abs(x - 1);
        const eq = () => (full ? { order: ord.map((i) => numbers[i].id), ops: o.slice(), roots: set.map((i) => numbers[i].id) } : null);
        if (h < out.high) { out.high = h; out.eqHigh = eq(); }
        if (l < out.low) { out.low = l; out.eqLow = eq(); }
      }
    }
  }
  return out;
}

// How often this seat would win each side, by dealing the unseen cards at random.
function chances(g, seat, rounds) {
  const st = g.state(g.players[seat].id);
  const rivals = st.players.filter((p, i) => i !== seat && p.inHand && !p.folded);
  const mine = st.players[seat];
  const seen = new Set(st.players.flatMap((p) => p.numbers).filter((c) => c.kind === 'num').map((c) => c.id));
  const pool = makeDeck(Math.random).filter((c) => c.kind === 'num' && !seen.has(c.id));
  const fill = (cards) => {
    const have = cards.filter((c) => c.kind === 'num');
    while (have.length < 4) { const k = Math.floor(Math.random() * pool.length); if (!have.includes(pool[k])) have.push(pool[k]); }
    return have;
  };
  const top = (h) => Math.max(...h.map((c) => c.value * 4 + c.color)), bottom = (h) => Math.min(...h.map((c) => c.value * 4 + 3 - c.color));
  let high = 0, low = 0;
  for (let k = 0; k < rounds; k++) {
    const hand = fill(mine.numbers), me = reach(hand, mine.specials);
    let h = me.high < Infinity ? 1 : 0, l = me.low < Infinity ? 1 : 0;
    for (const r of rivals) {
      const theirs = fill(r.numbers), x = reach(theirs, r.specials);
      // A rival goes for whichever side they are closer on. Ties go to the best single card.
      if (x.high <= x.low) { if (x.high < me.high || (x.high === me.high && top(theirs) > top(hand))) h = 0; }
      else if (x.low < me.low || (x.low === me.low && bottom(theirs) < bottom(hand))) l = 0;
    }
    high += h; low += l;
  }
  return { high: high / rounds, low: low / rounds };
}

const ROUNDS = { easy: 12, normal: 24, hard: 50 };

function bet(g, id, level) {
  const seat = g.idx(id), h = g.players[seat].hand;
  const toCall = g.currentBet - h.bet;
  const { high, low } = chances(g, seat, ROUNDS[level]);
  let strength = Math.max(high, low);
  if (level === 'easy') strength += between(-0.4, 0.4);
  if (level === 'normal') strength += between(-0.1, 0.1);
  const bluff = Math.random() < { easy: 0.03, normal: 0.06, hard: 0.09 }[level];
  const room = g.cap - g.currentBet;
  const again = h.bet === 0 || strength > 0.92; // re-raise only with a near-certain hand
  if (room > 0 && (strength > { easy: 0.6, normal: 0.66, hard: 0.7 }[level] || (bluff && toCall <= 1)) && again) {
    const size = Math.max(1, Math.round((g.pot + toCall) * between(0.15, 0.2 + strength * 0.3)));
    return { type: 'bet', amount: Math.min(g.cap, g.currentBet + size) };
  }
  if (toCall <= 0) return { type: 'check' };
  // A winner usually takes a bit over half, because High and Low share the pot.
  const price = toCall / (g.pot + toCall);
  return strength * 0.6 >= price + 0.05 || bluff ? { type: 'call' } : { type: 'fold' };
}

module.exports = {
  pending(g, id) {
    const p = g.players[g.idx(id)];
    if (g.phase === 'betting' && g.turn === g.idx(id)) return { key: `bet${g.handNo}:${g.street}:${g.currentBet}:${p.hand.bet}`, delay: between(1200, 2600) };
    if (g.phase === 'build' && p.hand && !p.hand.folded && !p.hand.eq) return { key: `build${g.handNo}`, delay: between(3000, 8000) };
    return null;
  },
  act(g, id, level, now) {
    if (g.phase === 'betting') return g.act(id, bet(g, id, level), now);
    const seat = g.idx(id), h = g.players[seat].hand;
    const r = reach(h.numbers, h.specials, true);
    if (!r.eqHigh) return g.phase === 'build' ? null : 'No equation';
    const c = chances(g, seat, ROUNDS[level]);
    const side = best(['high', 'low'], (s) => c[s] - 0.02 * (s === 'high' ? r.high : r.low));
    return g.submit(id, side === 'high' ? r.eqHigh : r.eqLow, side, now);
  },
  bet, reach,
};
