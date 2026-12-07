'use strict';
// Cornerstone: an original corner-touch tile-laying game for 2 to 4 players.
// Each colour has a set of shapes. A new shape must touch a shape of the same
// colour at a corner, and never along a side. Whoever covers the most ground wins.
const { SHAPES, BY_ID, orient } = require('./public/shapes');

const OPTIONS = {
  board: ['meadow', 'lake', 'crossroads', 'diamond'],
  size: [14, 17, 20],
  twoMode: ['duo', 'four'],
  scoring: ['classic', 'count'],
  set: ['full', 'quick'],
  turnSec: [30, 60, 120],
};
const DEFAULTS = { board: 'meadow', size: 20, twoMode: 'four', scoring: 'classic', set: 'full', turnSec: 60 };
const BOARD_NAMES = { meadow: 'Open Meadow', lake: 'Moon Lake', crossroads: 'Crossroads', diamond: 'Diamond' };
const QUICK = ['o1', 'i2', 'i3', 'v3', 'i4', 'o4', 't4', 'l4', 's4'];

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Board shape: which cells exist, and the start corner for each of 4 colours.
function makeBoard(kind, size) {
  let n = size;
  if (kind === 'diamond' && n % 2 === 0) n += 1;
  const open = (x, y) => {
    if (kind === 'lake') { const a = Math.floor(n * 0.36), b = n - a; return !(x >= a && x < b && y >= a && y < b && (x - (n - 1) / 2) ** 2 + (y - (n - 1) / 2) ** 2 <= ((b - a) / 2) ** 2); }
    if (kind === 'crossroads') { const a = Math.floor(n * 0.25), b = n - a; return (x >= a && x < b) || (y >= a && y < b); }
    if (kind === 'diamond') { const c = (n - 1) / 2; return Math.abs(x - c) + Math.abs(y - c) <= c + 1; }
    return true;
  };
  const cells = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) cells.push(open(x, y) ? 0 : 1); // 1 = blocked
  let starts;
  if (kind === 'crossroads') { const a = Math.floor(n * 0.25), b = n - a; starts = [[a, 0], [n - 1, a], [b - 1, n - 1], [0, b - 1]]; }
  else if (kind === 'diamond') { const c = (n - 1) / 2; starts = [[c, 0], [n - 1, c], [c, n - 1], [0, c]]; }
  else starts = [[0, 0], [n - 1, 0], [n - 1, n - 1], [0, n - 1]];
  // Diamond tips may be off the shape for even sizes; check.
  for (const [x, y] of starts) if (cells[y * n + x]) throw new Error(`bad start on ${kind}`);
  return { kind, n, cells, starts };
}

class Cornerstone {
  constructor(players, opts = {}) {
    if (players.length < 2 || players.length > 4) throw new Error('Cornerstone needs 2 to 4 players');
    const o = { ...DEFAULTS };
    for (const k of Object.keys(OPTIONS)) if (OPTIONS[k].includes(opts[k])) o[k] = opts[k];
    this.opts = o;
    this.rand = mulberry32(opts.seed ?? Math.floor(Math.random() * 2 ** 31));
    this.players = players.map((p) => ({ id: p.id, name: p.name, resigned: false }));
    this.board = makeBoard(o.board, o.size);
    const n = this.board.n;
    // Colours: 4 for 4 players (or 2 players controlling two each), 3 for 3, 2 for duo.
    let owners;
    if (players.length === 2 && o.twoMode === 'four') owners = [0, 1, 0, 1];
    else owners = players.map((_, i) => i);
    let starts = this.board.starts;
    if (owners.length === 2) {
      // Duo: two colours start facing each other; on the open meadow, start inland.
      const k = o.board === 'meadow' ? Math.max(3, Math.floor(n * 0.29)) : 0;
      starts = o.board === 'meadow' ? [[k, k], [n - 1 - k, n - 1 - k]] : [starts[0], starts[2]];
    }
    const set = o.set === 'quick' ? QUICK : SHAPES.map((s) => s.id);
    this.colours = owners.map((owner, c) => ({ owner, start: starts[c], left: set.slice(), done: false, placed: 0, last: null }));
    this.grid = this.board.cells.map((b) => (b ? -2 : -1)); // -2 blocked, -1 empty, else colour
    this.turn = 0;
    this.moves = 0;
    this.lastMove = null;
    this.log = [];
    this.phase = 'play';
    this.turnMs = o.turnSec * 1000;
    this.deadline = null;
    this.winners = null;
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  get finished() { return this.phase === 'over'; }
  say(s) { this.log.push(s); this.log = this.log.slice(-20); }
  touch(now) { this.deadline = this.phase === 'over' ? null : now + this.turnMs; }
  at(x, y) { const n = this.board.n; return x < 0 || y < 0 || x >= n || y >= n ? -2 : this.grid[y * n + x]; }

  cellsFor(piece, r, f, x, y) {
    return orient(BY_ID[piece].cells, r, f).map(([dx, dy]) => [x + dx, y + dy]);
  }
  // Why a placement is illegal, or null.
  check(c, cells) {
    const col = this.colours[c];
    let corner = false, start = false;
    for (const [x, y] of cells) {
      if (this.at(x, y) !== -1) return 'That spot is taken or off the board';
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.at(x + dx, y + dy) === c) return 'Your own shapes may not touch side to side';
      for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) if (this.at(x + dx, y + dy) === c) corner = true;
      if (x === col.start[0] && y === col.start[1]) start = true;
    }
    if (col.placed === 0) return start ? null : 'Your first shape must cover your starting corner';
    return corner ? null : 'Each new shape must touch your colour at a corner';
  }

  // Every legal move for a colour (stops early when `one` is set).
  legal(c, one = false) {
    const col = this.colours[c], n = this.board.n, out = [];
    let anchors = [];
    if (col.placed === 0) anchors = [col.start];
    else {
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        if (this.at(x, y) !== -1) continue;
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => this.at(x + dx, y + dy) === c)) continue;
        if ([[1, 1], [-1, 1], [1, -1], [-1, -1]].some(([dx, dy]) => this.at(x + dx, y + dy) === c)) anchors.push([x, y]);
      }
    }
    const seen = new Set();
    for (const piece of col.left) {
      for (const f of [false, true]) for (let r = 0; r < 4; r++) {
        const shape = orient(BY_ID[piece].cells, r, f);
        for (const [ax, ay] of anchors) for (const [sx, sy] of shape) {
          const x = ax - sx, y = ay - sy, k = `${piece}:${r}:${f}:${x}:${y}`;
          if (seen.has(k)) continue;
          seen.add(k);
          if (!this.check(c, shape.map(([dx, dy]) => [x + dx, y + dy]))) {
            out.push({ piece, r, f, x, y });
            if (one) return out;
          }
        }
      }
    }
    return out;
  }
  // Corner cells where this colour could grow (for the board hints).
  anchors(c) {
    const col = this.colours[c], n = this.board.n, out = [];
    if (col.placed === 0) return [col.start];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (this.at(x, y) !== -1) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => this.at(x + dx, y + dy) === c)) continue;
      if ([[1, 1], [-1, 1], [1, -1], [-1, -1]].some(([dx, dy]) => this.at(x + dx, y + dy) === c)) out.push([x, y]);
    }
    return out;
  }

  place(id, { piece, r, f, x, y } = {}, now) {
    if (this.phase !== 'play') return 'The game is over';
    const p = this.idx(id);
    const c = this.turn, col = this.colours[c];
    if (p < 0 || col.owner !== p) return 'Not your turn';
    if (!col.left.includes(piece)) return 'You have already used that shape';
    if (![0, 1, 2, 3].includes(r) || typeof f !== 'boolean' || !Number.isInteger(x) || !Number.isInteger(y)) return 'Bad move';
    const cells = this.cellsFor(piece, r, f, x, y);
    const err = this.check(c, cells);
    if (err) return err;
    for (const [cx, cy] of cells) this.grid[cy * this.board.n + cx] = c;
    col.left = col.left.filter((q) => q !== piece);
    col.placed++;
    col.last = piece;
    this.moves++;
    this.lastMove = { colour: c, cells };
    this.advance(now);
    return null;
  }

  // Move to the next colour that can still play; finish when none can.
  advance(now) {
    const k = this.colours.length;
    for (let step = 1; step <= k; step++) {
      const c = (this.turn + step) % k, col = this.colours[c];
      if (col.done) continue;
      if (this.players[col.owner].resigned || !col.left.length || !this.legal(c, true).length) {
        col.done = true;
        this.say(`${this.colourName(c)} is out of moves`);
        continue;
      }
      this.turn = c;
      this.touch(now);
      return;
    }
    this.finish();
  }

  resign(id, now) {
    const p = this.idx(id);
    if (p < 0 || this.phase !== 'play') return 'Not now';
    this.players[p].resigned = true;
    this.say(`${this.players[p].name} stops playing`);
    for (const col of this.colours) if (col.owner === p) col.done = true;
    if (this.colours.every((col) => col.done)) this.finish();
    else if (this.colours[this.turn].owner === p) { this.turn = (this.turn + this.colours.length - 1) % this.colours.length; this.advance(now); }
    return null;
  }

  colourName(c) { return ['Coral', 'Lagoon', 'Saffron', 'Iris'][c]; }

  score(c) {
    const col = this.colours[c];
    const left = col.left.reduce((s, q) => s + BY_ID[q].cells.length, 0);
    if (this.opts.scoring === 'count') return this.grid.filter((g) => g === c).length;
    let s = -left;
    if (!col.left.length) s += col.last === 'o1' ? 20 : 15;
    return s;
  }
  playerScore(p) { return this.colours.reduce((s, col, c) => s + (col.owner === p ? this.score(c) : 0), 0); }

  finish() {
    this.phase = 'over';
    this.deadline = null;
    const scores = this.players.map((_, p) => this.playerScore(p));
    const best = Math.max(...scores);
    this.winners = scores.map((s, p) => (s === best ? p : -1)).filter((p) => p >= 0);
    this.say(this.winners.length > 1 ? `Tie between ${this.winners.map((p) => this.players[p].name).join(' and ')}` : `${this.players[this.winners[0]].name} wins with ${best}`);
  }

  // Too slow: the game places the largest legal shape for you.
  tick(now) {
    if (this.phase !== 'play' || this.deadline === null || now < this.deadline) return false;
    const c = this.turn;
    const moves = this.legal(c);
    const size = (m) => BY_ID[m.piece].cells.length;
    const big = Math.max(...moves.map(size));
    const pool = moves.filter((m) => size(m) === big);
    const m = pool[Math.floor(this.rand() * pool.length)];
    this.say(`${this.players[this.colours[c].owner].name} ran out of time`);
    this.place(this.players[this.colours[c].owner].id, m, now);
    return true;
  }

  state() {
    return {
      phase: this.phase,
      opts: this.opts,
      boardName: BOARD_NAMES[this.opts.board],
      n: this.board.n,
      grid: this.grid,
      turn: this.turn,
      deadline: this.deadline,
      turnMs: this.turnMs,
      lastMove: this.lastMove,
      anchors: this.phase === 'play' ? this.anchors(this.turn) : [],
      colours: this.colours.map((col, c) => ({ owner: col.owner, start: col.start, left: col.left, done: col.done, placed: col.placed, score: this.score(c), name: this.colourName(c) })),
      players: this.players.map((p, i) => ({ name: p.name, resigned: p.resigned, score: this.playerScore(i) })),
      winners: this.winners,
      log: this.log,
      moves: this.moves,
    };
  }
}

module.exports = { Cornerstone, OPTIONS, DEFAULTS, BOARD_NAMES, makeBoard };
