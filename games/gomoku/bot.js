'use strict';
// Gomoku bot. Every point is scored by the lines of five it could still be part of, for both
// colours. Hard also looks for wins by forcing: four after four until one can't be stopped.
const { between, pick, notes } = require('../_shared/brain');

// Lines of five by how many stones one colour has in them, with none of the other colour's.
const LINE = [0, 1, 12, 130, 1500, 1e6];
const FORGET = { easy: 0.3, normal: 0.12, hard: 0.03 };
const note = notes();

// The search uses a flat board with a border five wide, so lines never need bounds checks.
const EDGE = 9;
class Board {
  constructor(rows, exact) {
    this.n = rows.length;
    this.w = this.n + 10;
    this.exact = exact;
    this.a = new Int8Array(this.w * this.w).fill(EDGE);
    this.dirs = [1, this.w, this.w + 1, this.w - 1];
    this.near = [];
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) if (dr || dc) this.near.push(dr * this.w + dc);
    this.points = [];
    rows.forEach((row, r) => row.forEach((v, c) => { this.a[this.at(r, c)] = v; this.points.push(this.at(r, c)); }));
  }
  at(r, c) { return (r + 5) * this.w + c + 5; }
  rc(i) { return [Math.floor(i / this.w) - 5, (i % this.w) - 5]; }

  // What playing `me` on point i changes, in line values: lines grown plus rival lines spoiled.
  gain(i, me) {
    const { a, exact } = this;
    let s = 0;
    for (const d of this.dirs) for (let from = i - 4 * d, k = 0; k < 5; k++, from += d) {
      let mine = 0, theirs = 0, off = false;
      for (let j = 0, x = from; j < 5; j++, x += d) {
        const v = a[x];
        if (v === EDGE) { off = true; break; }
        if (x === i || v === -1) continue;
        if (v === me) mine++; else theirs++;
      }
      if (off || (mine && theirs)) continue;
      if (exact) { // a sixth stone on either end spoils the line for its owner
        const owner = theirs ? 1 - me : me;
        if (a[from - d] === owner || a[from + 5 * d] === owner) continue;
      }
      s += theirs ? LINE[theirs] : LINE[mine + 1] - LINE[mine];
    }
    return s;
  }
  // Points that would complete five for `me` in a line through i (or right on i when `here`).
  fives(i, me, here = false) {
    const { a, exact } = this, out = [];
    for (const d of this.dirs) for (let from = i - 4 * d, k = 0; k < 5; k++, from += d) {
      let mine = 0, gap = -1, bad = false;
      for (let j = 0, x = from; j < 5; j++, x += d) {
        const v = a[x];
        if (x === i && !here) mine++;
        else if (v === me) mine++;
        else if (v === -1 && gap < 0) gap = x;
        else { bad = true; break; }
      }
      if (bad || mine !== 4 || (here && gap !== i)) continue;
      if (exact && (a[from - d] === me || a[from + 5 * d] === me)) continue;
      if (!out.includes(gap)) out.push(gap);
    }
    return out;
  }
  wins(i, me) { return this.fives(i, me, true).length > 0; }
  candidates() {
    const { a, near } = this;
    return this.points.filter((i) => a[i] === -1 && near.some((d) => a[i + d] === 0 || a[i + d] === 1));
  }
}

// A winning first move made only of fours, or null.
function forcedWin(b, me, depth, budget) {
  if (depth === 0 || budget.left <= 0) return null;
  const cands = b.candidates();
  for (const i of cands) if (b.wins(i, me)) return i;
  // If the rival threatens five, the only useful four is one that also blocks it.
  const mustBlock = cands.filter((i) => b.wins(i, 1 - me));
  if (mustBlock.length > 1) return null;
  for (const i of mustBlock.length ? mustBlock : cands) {
    const open = b.fives(i, me);
    if (!open.length) continue;
    if (budget.left-- <= 0) return null;
    b.a[i] = me;
    let ok = open.length > 1;
    if (!ok && !b.wins(open[0], 1 - me)) {
      b.a[open[0]] = 1 - me;
      ok = forcedWin(b, me, depth - 1, budget) !== null;
      b.a[open[0]] = -1;
    }
    b.a[i] = -1;
    if (ok) return i;
  }
  return null;
}

const ranked = (b, me) => b.candidates().map((i) => ({ i, s: b.gain(i, me) })).sort((x, y) => y.s - x.s);

// Alpha-beta over the most promising moves; a position is worth the sum of the gains.
function look(b, me, depth, width, alpha, beta) {
  const moves = ranked(b, me).slice(0, width);
  if (!moves.length) return 0;
  if (depth <= 1 || moves[0].s >= 5e5) return moves[0].s;
  let top = -Infinity;
  for (const m of moves) {
    b.a[m.i] = me;
    const v = m.s - look(b, 1 - me, depth - 1, width, m.s - beta, m.s - Math.max(alpha, top));
    b.a[m.i] = -1;
    if (v > top) top = v;
    if (top >= beta) break;
  }
  return top;
}

// In Blind mode a bot misremembers some older stones, as a person would.
function remembered(g, id, level) {
  const b = g.board.map((row) => row.slice());
  if (!g.blind) return b;
  const memory = note(g, id);
  g.moves.forEach(([r, c, who], i) => {
    if (i >= g.moves.length - 4) return;
    if (memory[i] === undefined) memory[i] = Math.random() < FORGET[level] ? (Math.random() < 0.5 ? 0 : 1) : who;
    b[r][c] = memory[i];
  });
  return b;
}

function choose(g, id, level) {
  const n = g.size, me = g.turn;
  if (!g.moves.length) return [n >> 1, n >> 1];
  const b = new Board(remembered(g, id, level), g.exactFive);
  const moves = ranked(b, me);
  if (!moves.length) return b.rc(pick(b.points.filter((i) => b.a[i] === -1)));
  if (level === 'easy') {
    const obvious = moves[0].s >= 1500 && Math.random() < 0.8;
    return b.rc(obvious ? moves[0].i : pick(moves.slice(0, 5)).i);
  }
  if (moves[0].s >= 5e5) return b.rc(moves[0].i);
  const block = moves.find((m) => b.wins(m.i, 1 - me));
  if (level === 'normal') return b.rc(block ? block.i : pick(moves.filter((m) => m.s >= moves[0].s * 0.9)).i);

  const forced = forcedWin(b, me, 8, { left: 250 });
  if (forced !== null) return b.rc(forced);
  if (block) return b.rc(block.i);
  let top = -Infinity, choice = moves[0].i;
  for (const m of moves.slice(0, 10)) {
    b.a[m.i] = me;
    // Never leave the rival a win by fours.
    const lost = forcedWin(b, 1 - me, 6, { left: 60 }) !== null ? 1e7 : 0;
    const v = m.s - lost - (lost ? 0 : look(b, 1 - me, 3, 7, m.s - Infinity, m.s - top));
    b.a[m.i] = -1;
    if (v > top) { top = v; choice = m.i; }
  }
  return b.rc(choice);
}

module.exports = {
  pending(g, id) { return !g.finished && g.current.id === id ? { key: g.moves.length, delay: between(600, 1400) } : null; },
  act(g, id, level) { const [r, c] = choose(g, id, level); return g.place(id, r, c); },
  choose,
};
