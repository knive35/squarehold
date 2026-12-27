'use strict';
// Squarehold bot: plans the biggest square it can still complete, fills that square in, claims
// special squares on the way, and uses knives and stones against the leader.
const { between, pick, best } = require('../_shared/brain');
const { ORIENT } = require('./game');

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Which cells `own` could never fill: stones, rival land and cells beside rival land.
function closedMap(g, own) {
  const n = g.size, closed = new Uint8Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const v = g.board[r][c];
    if (v === own) continue;
    if (v !== 0) closed[r * n + c] = 1;
    else if (DIRS.some(([dr, dc]) => { const w = g.board[r + dr]?.[c + dc]; return w > 0 && w !== own; })) closed[r * n + c] = 1;
  }
  return closed;
}
function sums(n, at) {
  const S = new Int32Array((n + 1) * (n + 1));
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) S[(r + 1) * (n + 1) + c + 1] = at(r, c) + S[r * (n + 1) + c + 1] + S[(r + 1) * (n + 1) + c] - S[r * (n + 1) + c];
  return (r, c, k) => S[(r + k) * (n + 1) + c + k] - S[r * (n + 1) + c + k] - S[(r + k) * (n + 1) + c] + S[r * (n + 1) + c];
}
// Best square to aim for: large, mostly filled, and reachable in the tiles that are left.
function plan(g, own, closed, tilesLeft) {
  const n = g.size;
  const mine = sums(n, (r, c) => (g.board[r][c] === own ? 1 : 0));
  const shut = sums(n, (r, c) => closed[r * n + c]);
  let top = { v: -Infinity, r: 0, c: 0, k: 1 };
  for (let k = 1; k <= Math.min(n, 11); k++) for (let r = 0; r + k <= n; r++) for (let c = 0; c + k <= n; c++) {
    if (shut(r, c, k)) continue;
    const have = mine(r, c, k), missing = k * k - have;
    if (!have) continue;
    // Tiles average about 4 useful cells; asking for more than that is a long shot.
    const v = k - 1.1 * Math.max(0, missing / 4 - tilesLeft) - 0.045 * missing;
    if (v > top.v) top = { v, r, c, k, missing };
  }
  return top;
}

function placements(g, p, slot) {
  const out = [], own = p.idx + 1, n = g.size;
  for (const o of ORIENT[g.queue[slot]]) for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (g.board[r][c] !== 0 && o[0][0] === 0 && o[0][1] === 0) continue;
    const cells = o.map(([dr, dc]) => [r + dr, c + dc]);
    if (!g.checkPlacement(p, cells)) out.push({ slot, cells, own });
  }
  return out;
}

function choose(g, p, level) {
  const own = p.idx + 1, n = g.size;
  const left = g.totalRounds - g.round;
  const slots = level === 'easy' ? [0] : g.choices(p);
  let moves = slots.flatMap((s) => placements(g, p, s));
  if (!moves.length) moves = g.choices(p).flatMap((s) => placements(g, p, s));
  if (!moves.length) return null;
  const closed = closedMap(g, own);
  const goal = plan(g, own, closed, left + 1);
  const quick = (m) => {
    let inside = 0, touch = 0;
    for (const [r, c] of m.cells) {
      if (r >= goal.r && c >= goal.c && r < goal.r + goal.k && c < goal.c + goal.k) inside++;
      for (const [dr, dc] of DIRS) if (g.board[r + dr]?.[c + dc] === own) touch++;
    }
    return inside * 2 + touch * 0.6 + m.cells.length * 0.3 + Math.random() * (level === 'easy' ? 6 : 0.5);
  };
  for (const m of moves) m.q = quick(m) - (m.slot ? 1 : 0);
  moves.sort((a, b) => b.q - a.q);
  if (level === 'easy') return moves[0];

  // Look properly at the most promising placements.
  const slotCost = (s) => (s ? (left > 1 ? 0.25 : 0.02) : 0);
  return best(moves.slice(0, level === 'hard' ? 60 : 20), (m) => {
    for (const [r, c] of m.cells) g.board[r][c] = own;
    const claimed = [];
    for (const [k, type] of g.specials) {
      const [r, c] = k.split(',').map(Number);
      if (DIRS.every(([dr, dc]) => g.board[r + dr]?.[c + dc] === own)) claimed.push([r, c, type]);
    }
    for (const [r, c] of claimed) g.board[r][c] = own;
    const after = plan(g, own, closed, left);
    const bonus = claimed.reduce((s, [, , t]) => s + (t === 'gem' ? 1 : 0.35), 0);
    const v = after.v + g.largestSquare(p.idx).side * (0.15 + (left < 2 ? 1 : 0)) + bonus - slotCost(m.slot);
    for (const [r, c] of claimed) g.board[r][c] = 0;
    for (const [r, c] of m.cells) g.board[r][c] = 0;
    return v + Math.random() * 0.02;
  });
}

const leader = (g, p) => best(g.players.filter((q) => q !== p), (q) => g.largestSquare(q.idx).side * 100 + q.cells);

function act(g, id, level) {
  const p = g.current, n = g.size;
  // Free actions first. Knives keep best until late; stones go into a rival's planned square.
  if (level !== 'easy' || Math.random() < 0.3) {
    if (p.knives > 0 && g.totalRounds - g.round <= 2) {
      const foe = leader(g, p), sq = g.largestSquare(foe.idx);
      if (sq.at) { const mid = sq.side >> 1; return g.useKnife(id, [sq.at[0] + mid, sq.at[1] + mid]); }
    }
    if (p.stones > 0) {
      const foe = leader(g, p), own = foe.idx + 1;
      const goal = plan(g, own, closedMap(g, own), g.totalRounds - g.round + 1);
      const holes = [];
      for (let r = goal.r; r < goal.r + goal.k; r++) for (let c = goal.c; c < goal.c + goal.k; c++) if (g.board[r][c] === 0 && !g.specials.has(`${r},${c}`)) holes.push([r, c]);
      if (holes.length) {
        const mr = goal.r + (goal.k - 1) / 2, mc = goal.c + (goal.k - 1) / 2;
        return g.useStone(id, best(holes, ([r, c]) => -Math.hypot(r - mr, c - mc)));
      }
    }
  }
  const m = choose(g, p, level);
  if (m) return g.place(id, m.slot, m.cells);
  if (p.knives > 0) {
    const foe = leader(g, p), sq = g.largestSquare(foe.idx);
    if (sq.at) return g.useKnife(id, pick([sq.at]));
  }
  void n;
  return g.pass(id);
}

module.exports = {
  pending(g, id) {
    const p = g.current;
    return p && p.id === id ? { key: `${g.round}:${g.turnPos}:${p.stones}:${p.knives}`, delay: between(1100, 2200) } : null;
  },
  act,
  choose,
};
