// Squarehold game rules. Pure logic, no networking.
'use strict';

const PIECES = {
  mono: [[0, 0]],
  duo: [[0, 0], [0, 1]],
  tri_i: [[0, 0], [0, 1], [0, 2]],
  tri_l: [[0, 0], [1, 0], [1, 1]],
  quad_i: [[0, 0], [0, 1], [0, 2], [0, 3]],
  quad_o: [[0, 0], [0, 1], [1, 0], [1, 1]],
  quad_t: [[0, 0], [0, 1], [0, 2], [1, 1]],
  quad_l: [[0, 0], [1, 0], [2, 0], [2, 1]],
  quad_s: [[0, 1], [0, 2], [1, 0], [1, 1]],
  pent_i: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]],
  pent_l: [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1]],
  pent_p: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0]],
  pent_t: [[0, 0], [0, 1], [0, 2], [1, 1], [2, 1]],
  pent_u: [[0, 0], [0, 2], [1, 0], [1, 1], [1, 2]],
  pent_v: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]],
  pent_w: [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2]],
  pent_x: [[0, 1], [1, 0], [1, 1], [1, 2], [2, 1]],
  pent_z: [[0, 0], [0, 1], [1, 1], [2, 1], [2, 2]],
  pent_n: [[0, 0], [0, 1], [1, 1], [1, 2], [1, 3]],
  pent_y: [[0, 1], [1, 0], [1, 1], [2, 1], [3, 1]],
  pent_f: [[0, 1], [0, 2], [1, 0], [1, 1], [2, 1]],
};
// Bigger pieces are more common so territory grows at a decent pace.
const PIECE_WEIGHTS = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 4 };
const WALL = [[0, 0], [0, 1], [0, 2]];

const COLORS = ['#e4572e', '#2e86de', '#17a589', '#f1c40f', '#9b59b6', '#ec5f9c'];

function normalize(cells) {
  const minR = Math.min(...cells.map((c) => c[0]));
  const minC = Math.min(...cells.map((c) => c[1]));
  return cells
    .map(([r, c]) => [r - minR, c - minC])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
const key = (cells) => normalize(cells).map((c) => c.join(',')).join(';');

function orientations(shape) {
  const out = new Map();
  let cur = shape;
  for (let flip = 0; flip < 2; flip++) {
    for (let rot = 0; rot < 4; rot++) {
      out.set(key(cur), normalize(cur));
      cur = cur.map(([r, c]) => [c, -r]);
    }
    cur = cur.map(([r, c]) => [r, -c]);
  }
  return [...out.values()];
}
const ORIENT = {};
for (const [name, shape] of Object.entries(PIECES)) ORIENT[name] = orientations(shape);
const WALL_ORIENT = orientations(WALL);

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Game {
  constructor(playerList, opts = {}) {
    this.size = opts.size || 20;
    this.totalRounds = opts.rounds || 14;
    this.rng = mulberry32(opts.seed ?? Math.floor(Math.random() * 2 ** 31));
    this.players = playerList.map(({ id, name }, i) => ({ id, name, idx: i, color: COLORS[i], walls: 0, cells: 0, passes: 0 }));
    // board: 0 empty, 1..n player index+1, -1 wall
    this.board = Array.from({ length: this.size }, () => new Array(this.size).fill(0));
    this.stars = new Set();
    this.round = 1;
    this.order = [];
    this.turnPos = 0;
    this.offer = [];
    this.finished = false;
    this.log = [];
    this.lastMove = null;
    this._placeSeeds();
    this._placeStars();
    this._startRound();
  }

  _placeSeeds() {
    const n = this.players.length;
    const mid = (this.size - 1) / 2;
    const rad = this.size * 0.36;
    const off = this.rng() * Math.PI * 2;
    this.players.forEach((p, i) => {
      const a = off + (i / n) * Math.PI * 2;
      const r = Math.round(mid + rad * Math.sin(a));
      const c = Math.round(mid + rad * Math.cos(a));
      this._claim(p, [[r, c]]);
    });
  }

  _placeStars() {
    const want = Math.round((this.size * this.size) / 45);
    let tries = 0;
    while (this.stars.size < want && tries++ < 5000) {
      const r = Math.floor(this.rng() * this.size);
      const c = Math.floor(this.rng() * this.size);
      if (this.board[r][c] !== 0) continue;
      let near = false;
      for (let dr = -3; dr <= 3 && !near; dr++)
        for (let dc = -3; dc <= 3 && !near; dc++) {
          const rr = r + dr, cc = c + dc;
          if (this._in(rr, cc) && this.board[rr][cc] > 0) near = true;
          if (this.stars.has(`${rr},${cc}`) && Math.abs(dr) + Math.abs(dc) < 3) near = true;
        }
      if (!near) this.stars.add(`${r},${c}`);
    }
  }

  _pickPiece() {
    const names = Object.keys(PIECES);
    const total = names.reduce((s, n) => s + PIECE_WEIGHTS[PIECES[n].length], 0);
    let x = this.rng() * total;
    for (const n of names) {
      x -= PIECE_WEIGHTS[PIECES[n].length];
      if (x <= 0) return n;
    }
    return names[names.length - 1];
  }

  _startRound() {
    const n = this.players.length;
    const first = (this.round - 1) % n;
    this.order = Array.from({ length: n }, (_, i) => (first + i) % n);
    this.turnPos = 0;
    const offer = new Set();
    while (offer.size < 3) offer.add(this._pickPiece());
    this.offer = [...offer];
    this.roundPlaced = 0;
    this._skipStuck();
  }

  get current() {
    return this.finished ? null : this.players[this.order[this.turnPos]];
  }

  _in(r, c) { return r >= 0 && c >= 0 && r < this.size && c < this.size; }

  _claim(p, cells) {
    for (const [r, c] of cells) {
      this.board[r][c] = p.idx + 1;
      p.cells++;
      const k = `${r},${c}`;
      if (this.stars.has(k)) { this.stars.delete(k); p.walls++; this.log.push(`${p.name} claimed a beacon and gained a wall`); }
    }
  }

  // Returns null if legal, otherwise an error string.
  checkPlacement(p, cells) {
    let touchesOwn = false;
    const own = p.idx + 1;
    for (const [r, c] of cells) {
      if (!this._in(r, c)) return 'Out of bounds';
      if (this.board[r][c] !== 0) return 'Cell is taken';
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const rr = r + dr, cc = c + dc;
        if (!this._in(rr, cc)) continue;
        const v = this.board[rr][cc];
        if (v === own) touchesOwn = true;
        else if (v > 0) return 'Cannot touch another player\'s territory';
      }
    }
    return touchesOwn ? null : 'Must touch your own territory';
  }

  _matchesShape(cells, orients) {
    if (!Array.isArray(cells) || cells.length !== orients[0].length) return false;
    if (!cells.every((c) => Array.isArray(c) && c.length === 2 && c.every(Number.isInteger))) return false;
    const k = key(cells);
    return orients.some((o) => key(o) === k);
  }

  hasAnyMove(p) {
    for (const name of this.offer)
      for (const o of ORIENT[name])
        for (let r = 0; r < this.size; r++)
          for (let c = 0; c < this.size; c++) {
            const cells = o.map(([dr, dc]) => [r + dr, c + dc]);
            if (!this.checkPlacement(p, cells)) return true;
          }
    return false;
  }

  _skipStuck() {
    // Auto-pass players with no legal move.
    let guard = 0;
    while (!this.finished && guard++ < 20) {
      const p = this.current;
      if (this.hasAnyMove(p)) return;
      this.log.push(`${p.name} had no legal move and passed`);
      this._advance(false);
    }
  }

  _advance(placed) {
    if (placed) this.roundPlaced++;
    this.turnPos++;
    if (this.turnPos >= this.order.length) {
      if (this.round >= this.totalRounds || this.roundPlaced === 0) { this.finish(); return; }
      this.round++;
      this._startRound();
      return;
    }
    this._skipStuck();
  }

  place(playerId, pieceName, cells) {
    const p = this.current;
    if (!p || p.id !== playerId) return 'Not your turn';
    if (!this.offer.includes(pieceName)) return 'That piece is not on offer';
    if (!this._matchesShape(cells, ORIENT[pieceName])) return 'Shape does not match the piece';
    const err = this.checkPlacement(p, cells);
    if (err) return err;
    this._claim(p, cells);
    this.lastMove = { player: p.idx, cells };
    this.log.push(`${p.name} placed a ${cells.length}-block piece`);
    this._advance(true);
    return null;
  }

  placeWall(playerId, cells) {
    const p = this.current;
    if (!p || p.id !== playerId) return 'Not your turn';
    if (p.walls < 1) return 'No walls left';
    if (!this._matchesShape(cells, WALL_ORIENT)) return 'A wall is 3 cells in a straight line';
    for (const [r, c] of cells) {
      if (!this._in(r, c)) return 'Out of bounds';
      if (this.board[r][c] !== 0) return 'Cell is taken';
    }
    for (const [r, c] of cells) { this.board[r][c] = -1; this.stars.delete(`${r},${c}`); }
    p.walls--;
    this.lastMove = { player: p.idx, cells, wall: true };
    this.log.push(`${p.name} built a wall`);
    // A wall is a free action; but the player might now be stuck.
    if (!this.hasAnyMove(p)) { this.log.push(`${p.name} has no legal move and passed`); this._advance(false); }
    return null;
  }

  pass(playerId) {
    const p = this.current;
    if (!p || p.id !== playerId) return 'Not your turn';
    this.log.push(`${p.name} passed`);
    this._advance(false);
    return null;
  }

  largestSquare(idx) {
    const n = this.size, own = idx + 1;
    const dp = Array.from({ length: n }, () => new Array(n).fill(0));
    let best = 0, at = null;
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        if (this.board[r][c] !== own) continue;
        dp[r][c] = r && c ? 1 + Math.min(dp[r - 1][c], dp[r][c - 1], dp[r - 1][c - 1]) : 1;
        if (dp[r][c] > best) { best = dp[r][c]; at = [r - best + 1, c - best + 1]; }
      }
    return { side: best, at };
  }

  scores() {
    return this.players
      .map((p) => ({ name: p.name, idx: p.idx, ...this.largestSquare(p.idx), cells: p.cells }))
      .sort((a, b) => b.side - a.side || b.cells - a.cells);
  }

  finish() {
    this.finished = true;
    this.log.push('Game over');
  }

  state() {
    return {
      size: this.size,
      board: this.board,
      stars: [...this.stars],
      round: this.round,
      totalRounds: this.totalRounds,
      offer: this.offer.map((n) => ({ name: n, cells: PIECES[n] })),
      current: this.current ? this.current.idx : null,
      players: this.players.map((p) => ({ idx: p.idx, name: p.name, color: p.color, walls: p.walls, cells: p.cells })),
      scores: this.scores(),
      finished: this.finished,
      lastMove: this.lastMove,
      log: this.log.slice(-8),
    };
  }
}

module.exports = { Game, PIECES, ORIENT, COLORS };
