'use strict';
// Nine Men's Morris bot: looks ahead with alpha-beta, one level deeper at a time, within a fixed
// number of positions so a move never holds up the server.
const { between, pick, best } = require('../_shared/brain');
const { MILLS, ADJ } = require('./game');

const LEVEL = { easy: { depth: 1, nodes: 2000 }, normal: { depth: 3, nodes: 5000 }, hard: { depth: 8, nodes: 9000 } };
const WIN = 1e6;
const NEAR = ADJ.map((s) => [...s]);
const MILLS_AT = NEAR.map((_, i) => MILLS.filter((m) => m.includes(i)));

const inMill = (b, i) => MILLS_AT[i].some((m) => b[m[0]] === b[i] && b[m[1]] === b[i] && b[m[2]] === b[i]);
const count = (b, p) => { let n = 0; for (const v of b) if (v === p) n++; return n; };

function removable(b, p) {
  const all = [];
  for (let i = 0; i < 24; i++) if (b[i] === p) all.push(i);
  const free = all.filter((i) => !inMill(b, i));
  return free.length ? free : all;
}
// Whole moves: from (null while placing), to, and the piece taken if it makes a mill.
function moves(s, p) {
  const { b, hand, flying } = s, out = [];
  const add = (from, to) => {
    if (from !== null) b[from] = -1;
    b[to] = p;
    if (inMill(b, to)) for (const x of removable(b, 1 - p)) out.push({ from, to, x });
    else out.push({ from, to, x: null });
    b[to] = -1;
    if (from !== null) b[from] = p;
  };
  const placing = hand[p] > 0, fly = flying && !placing && count(b, p) === 3;
  for (let i = 0; i < 24; i++) {
    if (placing) { if (b[i] === -1) add(null, i); } else if (b[i] === p) {
      if (fly) { for (let t = 0; t < 24; t++) if (b[t] === -1) add(i, t); } else for (const t of NEAR[i]) if (b[t] === -1) add(i, t);
    }
  }
  return out.sort((a, z) => (z.x !== null) - (a.x !== null));
}
function apply(s, p, m) { if (m.from !== null) s.b[m.from] = -1; else s.hand[p]--; s.b[m.to] = p; if (m.x !== null) s.b[m.x] = -1; }
function undo(s, p, m) { if (m.x !== null) s.b[m.x] = 1 - p; s.b[m.to] = -1; if (m.from !== null) s.b[m.from] = p; else s.hand[p]++; }

function evaluate(s, p) {
  const { b, hand } = s;
  let v = 0;
  const side = (q) => {
    let t = (count(b, q) + hand[q]) * 30;
    for (const m of MILLS) {
      let mine = 0, empty = 0;
      for (const i of m) { if (b[i] === q) mine++; else if (b[i] === -1) empty++; }
      if (mine === 3) t += 9; else if (mine === 2 && empty === 1) t += 6;
    }
    for (let i = 0; i < 24; i++) if (b[i] === q) { t += NEAR[i].length * 0.6; for (const n of NEAR[i]) if (b[n] === -1) t += 1; }
    return t;
  };
  v = side(p) - side(1 - p);
  return v;
}
function search(s, p, depth, alpha, beta, budget) {
  if (s.hand[p] === 0 && count(s.b, p) < 3) return -WIN - depth;
  if (depth === 0 || budget.left-- <= 0) return evaluate(s, p);
  const ms = moves(s, p);
  if (!ms.length) return -WIN - depth;
  for (const m of ms) {
    apply(s, p, m);
    const v = -search(s, 1 - p, depth - 1, -beta, -alpha, budget);
    undo(s, p, m);
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

function choose(g, level) {
  const { depth, nodes } = LEVEL[level], p = g.turn;
  const s = { b: g.board.slice(), hand: g.toPlace.slice(), flying: g.flying };
  let ms = moves(s, p).map((m) => ({ ...m, v: 0, r: Math.random() }));
  ms.sort((a, b) => a.r - b.r);
  if (level === 'easy' && Math.random() < 0.3) return pick(ms);
  const budget = { left: nodes };
  for (let d = 1; d <= depth; d++) {
    let alpha = -Infinity;
    const values = [];
    for (const m of ms) {
      apply(s, p, m);
      const v = -search(s, 1 - p, d - 1, -Infinity, -alpha, budget);
      undo(s, p, m);
      values.push(v);
      if (v > alpha) alpha = v;
      if (budget.left <= 0) break;
    }
    if (budget.left <= 0 && d > 1) break; // half-searched levels don't count
    ms.forEach((m, i) => { m.v = values[i] ?? -Infinity; });
    ms = ms.slice().sort((a, b) => b.v - a.v);
    if (ms[0].v > WIN / 2) break;
  }
  return ms[0];
}

module.exports = {
  pending(g, id) {
    if (g.finished || g.idx(id) !== g.turn) return null;
    return { key: `${g.toPlace}:${g.quiet}:${g.captured}:${g.mustRemove}:${g.board}`, delay: g.mustRemove ? 700 : between(700, 1500) };
  },
  act(g, id, level) {
    const p = g.turn;
    if (g.mustRemove) {
      const s = { b: g.board.slice(), hand: g.toPlace.slice(), flying: g.flying };
      const budget = { left: LEVEL[level].nodes };
      return g.remove(id, best(removable(s.b, 1 - p), (x) => {
        s.b[x] = -1;
        const v = -search(s, 1 - p, level === 'easy' ? 0 : 2, -Infinity, Infinity, budget);
        s.b[x] = 1 - p;
        return v;
      }));
    }
    const m = choose(g, level);
    return g.play(id, m.from, m.to);
  },
  choose,
};
