'use strict';
// Fivefold bot: scores every space by the lines its team could still finish there and the rival
// lines it would stop, and saves jacks for when they matter.
const { between, pick } = require('../_shared/brain');
const { WILD, CUT, CORNERS, N } = require('./game');

const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];

// How much a line is worth by how many chips it still needs after this one.
const OWN = [3000, 180, 30, 5, 1];
const STOP = [1500, 110, 12, 2, 0];

// Value of a chip on `cell` for `team`, looking at every line that passes through it.
function worth(g, cell, team, level, hand = null) {
  const L = g.len, x0 = cell % N, y0 = Math.floor(cell / N);
  let v = 0;
  for (const [dx, dy] of DIRS) for (let s = 1 - L; s <= 0; s++) {
    const xe = x0 + dx * (s + L - 1), ye = y0 + dy * (s + L - 1), xs = x0 + dx * s, ys = y0 + dy * s;
    if (xs < 0 || ys < 0 || xe < 0 || ye < 0 || xs >= N || ys >= N || xe >= N || ye >= N) continue;
    let own = 0, mine = 0, rival = null, rivals = 0, mixed = false, used = 0, held = 0;
    for (let k = 0; k < L; k++) {
      const i = (ys + dy * k) * N + xs + dx * k;
      if (i === cell) continue;
      if (CORNERS.has(i)) { own++; rivals++; continue; }
      const t = g.chips[i];
      if (t === team) { own++; mine++; if (g.locked[i]) used++; }
      else if (t !== null) { if (rival !== null && rival !== t) mixed = true; rival = t; rivals++; }
      else if (hand && hand.includes(g.board[i])) held++;
    }
    // Holding the cards for the gaps makes a line far more likely to happen.
    if (rival === null && used <= 1) v += OWN[L - 1 - own] * (1 + 0.5 * held);
    if (rival !== null && !mine && !mixed && level !== 'easy') v += STOP[L - 1 - rivals];
  }
  return v;
}
function choose(g, seat, level) {
  const me = g.players[seat], jack = 250;
  const values = new Map();
  const at = (cell) => { if (!values.has(cell)) values.set(cell, worth(g, cell, me.team, level, level === 'hard' ? me.hand : null)); return values.get(cell); };
  const moves = [];
  for (const card of new Set(me.hand)) for (const cell of g.targets(card, me.team)) {
    let v;
    if (CUT.includes(card)) {
      // Cutting is worth what the chip gives its owner, and only when it is really hurting.
      const owner = g.chips[cell];
      v = worth(g, cell, owner, 'easy') * 0.9 - jack;
    } else {
      v = at(cell);
      if (WILD.includes(card)) v -= jack; // hold wild jacks for big moments
    }
    moves.push({ card, cell, v: v * (level === 'hard' ? 1 : between(level === 'easy' ? 0.3 : 0.8, 1)) });
  }
  if (!moves.length) return null;
  if (level === 'easy' && Math.random() < 0.35) return pick(moves);
  const top = Math.max(...moves.map((m) => m.v));
  return pick(moves.filter((m) => m.v >= top - 1e-9));
}

module.exports = {
  pending(g, id) {
    return g.phase === 'play' && g.turn === g.idx(id) ? { key: `${g.discard.length}:${g.deck.length}:${g.turn}`, delay: between(900, 1900) } : null;
  },
  act(g, id, level, now) {
    const seat = g.idx(id), me = g.players[seat];
    const dead = !g.traded && (g.deck.length || g.discard.length) && me.hand.find((c) => g.isDead(c));
    if (dead) return g.trade(id, dead);
    const m = choose(g, seat, level);
    if (!m) { g.next(now); return null; } // nothing playable: pass, as the turn timer would
    return g.play(id, m.card, m.cell, now);
  },
  choose,
};
