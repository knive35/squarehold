'use strict';
// Ninegrid: an original take on three-in-a-row for 2 players (or 1 against the bot).
// Modes:
//   nested  - nine small boards inside a big one; the cell you pick sends your rival to that board
//   fading  - 3x3, each side keeps only 3 marks; your oldest one fades when you place a 4th
//   wide    - a bigger open board (5x5, 6x6 or 7x7), 4 in a row wins
//   classic - plain 3x3

const OPTIONS = {
  mode: ['nested', 'fading', 'wide', 'classic'],
  bigWin: ['line', 'most'],      // nested: 3 boards in a line, or most boards once all are decided
  sendFull: ['free', 'any'],     // nested: when sent to a finished board -> free choice anywhere ("free"), or every board is always open ("any")
  wideSize: [5, 6, 7],
  keep: [3, 4],                  // fading: marks each side keeps (4 uses a 4x4 board, 4 in a row)
  bestOf: [1, 3, 5],
  turnSec: [0, 15, 30, 60],
  opponent: ['human', 'bot'],
};
const DEFAULTS = { mode: 'nested', bigWin: 'line', sendFull: 'free', wideSize: 6, keep: 3, bestOf: 3, turnSec: 30, opponent: 'human' };
const MARKS = ['Sun', 'Moon'];
const FADE_CAP = 80; // fading rounds end in a draw after this many moves

// All winning lines of length k on an s x s board.
const lineCache = new Map();
function linesFor(s, k) {
  const key = `${s}:${k}`;
  if (lineCache.has(key)) return lineCache.get(key);
  const out = [];
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const ex = x + dx * (k - 1), ey = y + dy * (k - 1);
      if (ex < 0 || ex >= s || ey < 0 || ey >= s) continue;
      out.push([...Array(k)].map((_, i) => (y + dy * i) * s + x + dx * i));
    }
  }
  lineCache.set(key, out);
  return out;
}
// Who owns a full line on this grid (array of null|0|1|'d'), and which line.
function winner(grid, s, k) {
  for (const ln of linesFor(s, k)) {
    const v = grid[ln[0]];
    if (v !== 0 && v !== 1) continue;
    if (ln.every((i) => grid[i] === v)) return { side: v, line: ln };
  }
  return null;
}

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Ninegrid {
  constructor(players, opts = {}) {
    const o = { ...DEFAULTS };
    for (const k of Object.keys(OPTIONS)) if (OPTIONS[k].includes(opts[k])) o[k] = opts[k];
    this.opts = o;
    this.rand = mulberry32(opts.seed ?? Math.floor(Math.random() * 2 ** 31));
    const ps = players.slice(0, 2).map((p) => ({ id: p.id, name: p.name }));
    if (o.opponent === 'bot' || ps.length < 2) {
      ps.length = 1;
      ps.push({ id: 'bot', name: 'Bot', bot: true });
      o.opponent = 'bot';
    }
    if (ps.length !== 2) throw new Error('Ninegrid needs 2 players');
    this.players = ps;
    this.score = [0, 0];
    this.draws = 0;
    this.round = 0;
    this.turnMs = o.turnSec * 1000;
    this.deadline = null;
    this.finished = false;
    this.log = [];
    this.startRound(null);
  }
  idx(id) { return this.players.findIndex((p) => p.id === id); }
  say(m) { this.log.push(m); if (this.log.length > 60) this.log.shift(); }

  // Board geometry for the current mode.
  get size() { const o = this.opts; return o.mode === 'nested' ? 9 : o.mode === 'wide' ? o.wideSize : o.mode === 'fading' && o.keep === 4 ? 4 : 3; }
  get need() { const o = this.opts; return o.mode === 'wide' || (o.mode === 'fading' && o.keep === 4) ? 4 : 3; }

  startRound(now) {
    this.round++;
    // Seats alternate who opens: Sun (seat 0) opens odd rounds.
    this.first = (this.round - 1) % 2;
    this.turn = this.first;
    const n = this.opts.mode === 'nested' ? 81 : this.size * this.size;
    this.cells = Array(n).fill(null);
    this.small = Array(9).fill(null);     // nested: null | 0 | 1 | 'd'
    this.smallLine = Array(9).fill(null);
    this.next = -1;                       // nested: board you must play in, -1 = any
    this.history = [[], []];              // fading: each side's marks, oldest first
    this.moves = 0;
    this.lastMove = null;
    this.faded = null;
    this.winLine = null;
    this.roundWinner = null;
    this.phase = 'play';
    this.say(`Round ${this.round}: ${this.players[this.turn].name} (${MARKS[this.turn]}) opens`);
    if (now != null) this.touch(now);
  }

  touch(now) {
    if (this.phase === 'play') {
      const bot = this.players[this.turn].bot;
      this.deadline = bot ? now + 700 : this.turnMs ? now + this.turnMs : null;
    } else if (this.phase === 'roundEnd') this.deadline = now + 3500;
    else this.deadline = null;
  }

  // Legal cells for the side to move.
  legal() {
    if (this.phase !== 'play') return [];
    const out = [];
    if (this.opts.mode === 'nested') {
      const open = (b) => this.small[b] === null;
      const boards = this.next >= 0 && open(this.next) ? [this.next] : [...Array(9).keys()].filter(open);
      for (const b of boards) for (let c = 0; c < 9; c++) if (this.cells[b * 9 + c] === null) out.push(b * 9 + c);
    } else this.cells.forEach((v, i) => { if (v === null) out.push(i); });
    return out;
  }

  move(id, cell, now) {
    if (this.phase !== 'play') return 'The round is not in play';
    const seat = this.idx(id);
    if (seat < 0) return 'You are watching this game';
    if (seat !== this.turn) return 'Not your turn';
    cell = Number(cell);
    if (!this.legal().includes(cell)) return this.opts.mode === 'nested' && this.next >= 0 ? 'Play in the highlighted board' : 'That space is taken';
    this.apply(cell, now);
    return null;
  }

  apply(cell, now) {
    const side = this.turn, o = this.opts;
    this.cells[cell] = side;
    this.moves++;
    this.faded = null;
    this.lastMove = cell;
    if (o.mode === 'nested') {
      const b = Math.floor(cell / 9), c = cell % 9;
      const sub = this.cells.slice(b * 9, b * 9 + 9);
      const w = winner(sub, 3, 3);
      if (w) {
        this.small[b] = side;
        this.smallLine[b] = w.line.map((i) => b * 9 + i);
        this.say(`${this.players[side].name} takes board ${b + 1}`);
      } else if (sub.every((v) => v !== null)) {
        this.small[b] = 'd';
        this.say(`Board ${b + 1} is a draw`);
      }
      this.next = o.sendFull === 'any' ? -1 : c;
      if (o.sendFull !== 'any' && this.small[c] !== null) this.next = -1;
      const done = this.small.every((v) => v !== null);
      const big = o.bigWin === 'line' ? winner(this.small, 3, 3) : null;
      if (big) return this.endRound(side, big.line, now);
      if (done || this.legal().length === 0) {
        const a = this.small.filter((v) => v === 0).length, z = this.small.filter((v) => v === 1).length;
        return this.endRound(a > z ? 0 : z > a ? 1 : null, null, now, `${a} boards to ${z}`);
      }
    } else {
      if (o.mode === 'fading') {
        const h = this.history[side];
        h.push(cell);
        if (h.length > o.keep) { this.faded = h.shift(); this.cells[this.faded] = null; }
      }
      const w = winner(this.cells, this.size, this.need);
      if (w) return this.endRound(w.side, w.line, now);
      if (this.cells.every((v) => v !== null) || (o.mode === 'fading' && this.moves >= FADE_CAP)) return this.endRound(null, null, now);
    }
    this.turn = 1 - side;
    if (now != null) this.touch(now);
  }

  endRound(side, line, now, note) {
    this.winLine = line;
    this.roundWinner = side;
    if (side === null) { this.draws++; this.say(`Round ${this.round} is a draw${note ? ` (${note})` : ''}`); }
    else { this.score[side]++; this.say(`${this.players[side].name} wins round ${this.round}${note ? ` (${note})` : ''}`); }
    const need = Math.ceil(this.opts.bestOf / 2);
    const left = this.opts.bestOf - this.round;
    const lead = Math.abs(this.score[0] - this.score[1]);
    if (this.score.some((s) => s >= need) || left <= 0 || lead > left) {
      this.phase = 'over';
      this.finished = true;
      this.winner = this.score[0] > this.score[1] ? 0 : this.score[1] > this.score[0] ? 1 : null;
      this.say(this.winner === null ? 'The match is a draw' : `${this.players[this.winner].name} wins the match ${this.score[this.winner]}-${this.score[1 - this.winner]}`);
    } else this.phase = 'roundEnd';
    if (now != null) this.touch(now);
    else this.deadline = null;
  }

  // ---------- bot ----------
  // Score a move: win > block > don't hand over a win > centre-ish.
  botMove() {
    const moves = this.legal();
    const side = this.turn, foe = 1 - side;
    let best = [], bestScore = -Infinity;
    for (const m of moves) {
      const s = this.scoreMove(m, side, foe) + this.rand() * 0.5;
      if (s > bestScore) { bestScore = s; best = [m]; }
    }
    return best[0];
  }
  scoreMove(m, side, foe) {
    const o = this.opts;
    let s = 0;
    if (o.mode === 'nested') {
      const b = Math.floor(m / 9), c = m % 9;
      const sub = this.cells.slice(b * 9, b * 9 + 9);
      const wins = (grid, who, i) => { const g = grid.slice(); g[i] = who; return !!winner(g, 3, 3); };
      if (wins(sub, side, c)) {
        s += 50;
        const big = this.small.slice(); big[b] = side;
        if (winner(big, 3, 3)) s += 1000;
      }
      if (wins(sub, foe, c)) s += 30;
      // Where do we send them?
      const dest = o.sendFull === 'any' ? -1 : this.small[c] !== null || (c === b && wins(sub, side, c)) ? -1 : c;
      if (dest === -1) s -= 25;
      else {
        const d = this.cells.slice(dest * 9, dest * 9 + 9);
        if (dest === b) d[c] = side;
        if (d.some((v, i) => v === null && wins(d, foe, i))) s -= 40;
      }
      if (c === 4) s += 3;
      if (b === 4) s += 2;
      if ([0, 2, 6, 8].includes(c)) s += 1;
      return s;
    }
    const S = this.size, K = this.need;
    const g = this.cells.slice();
    if (o.mode === 'fading' && this.history[side].length >= o.keep) g[this.history[side][0]] = null;
    g[m] = side;
    if (winner(g, S, K)) return 1000;
    const f = this.cells.slice(); f[m] = foe;
    if (winner(f, S, K)) s += 500;
    // Lines still open for us through m, weighted by how full they are.
    for (const ln of linesFor(S, K)) {
      if (!ln.includes(m)) continue;
      const mine = ln.filter((i) => g[i] === side).length, theirs = ln.filter((i) => g[i] === foe).length;
      if (!theirs) s += mine * mine;
      if (!mine || mine === 1) s += theirs * theirs * 0.8;
    }
    return s;
  }

  tick(now) {
    if (this.deadline === null || now < this.deadline) return false;
    if (this.phase === 'roundEnd') { this.startRound(now); return true; }
    if (this.phase !== 'play') return false;
    const p = this.players[this.turn];
    if (!p.bot) this.say(`${p.name} ran out of time`);
    const m = p.bot ? this.botMove() : this.legal()[Math.floor(this.rand() * this.legal().length)];
    this.apply(m, now);
    return true;
  }

  state(viewer) {
    const o = this.opts;
    return {
      phase: this.phase,
      opts: o,
      size: this.size,
      need: this.need,
      cells: this.cells,
      small: this.small,
      smallLine: this.smallLine,
      next: this.next,
      legal: this.legal(),
      turn: this.turn,
      first: this.first,
      round: this.round,
      score: this.score,
      draws: this.draws,
      lastMove: this.lastMove,
      faded: this.faded,
      fading: o.mode === 'fading' ? this.history.map((h) => (h.length >= o.keep ? h[0] : null)) : null,
      winLine: this.winLine,
      roundWinner: this.roundWinner,
      winner: this.finished ? this.winner : undefined,
      deadline: this.deadline,
      turnMs: this.phase === 'roundEnd' ? 3500 : this.players[this.turn].bot ? 0 : this.turnMs,
      log: this.log,
      players: this.players.map((p) => ({ name: p.name, bot: !!p.bot })),
      seat: viewer,
    };
  }
}

module.exports = { Ninegrid, OPTIONS, DEFAULTS, MARKS, linesFor, winner };
