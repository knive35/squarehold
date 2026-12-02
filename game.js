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
  hex_o: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]],
  hex_c: [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0], [2, 1]],
  hex_s: [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2], [2, 3]],
  hept_h: [[0, 0], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 2]],
  hept_e: [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0], [2, 1], [2, 2]],
};
const PIECE_WEIGHTS = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 2, 7: 1 };

// Special squares. Surround one on all four sides with your own land to claim it.
const SPECIALS = {
  ticket: { label: 'Swap ticket', perArea: 1 / 100 },
  stone: { label: 'Stone', perArea: 1 / 100 },
  knife: { label: 'Knife', perArea: 1 / 130 },
  gem: { label: 'Gem', perArea: 1 / 200, min: 2 },
};
const QUEUE_VIEW = 5;

const COLORS = ['#e4572e', '#2e86de', '#17a589', '#f1c40f', '#9b59b6', '#ec5f9c'];
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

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

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Points for your largest square: 5x5 is par.
const squarePoints = (side) => side - 5;

class Game {
  constructor(playerList, opts = {}) {
    this.size = opts.size || 20;
    this.totalRounds = opts.rounds || 9;
    this.rng = mulberry32(opts.seed ?? Math.floor(Math.random() * 2 ** 31));
    this.players = playerList.map(({ id, name }, i) => ({
      id, name, idx: i, color: COLORS[i], cells: 0,
      tickets: 1, stones: 0, knives: 0, gems: 0,
    }));
    // board: 0 empty, 1..n player index+1, -1 stone
    this.board = Array.from({ length: this.size }, () => new Array(this.size).fill(0));
    this.specials = new Map(); // "r,c" -> type
    this.queue = [];
    this.round = 1;
    this.order = [];
    this.turnPos = 0;
    this.finished = false;
    this.log = [];
    this.lastMove = null;
    this._placeSeeds();
    this._placeSpecials();
    this._startRound();
  }

  _placeSeeds() {
    const n = this.players.length;
    const mid = (this.size - 1) / 2;
    const rad = this.size * 0.34;
    const off = this.rng() * Math.PI * 2;
    this.players.forEach((p, i) => {
      const a = off + (i / n) * Math.PI * 2;
      const r = Math.round(mid + rad * Math.sin(a));
      const c = Math.round(mid + rad * Math.cos(a));
      this.board[r][c] = p.idx + 1;
      p.cells = 1;
    });
  }

  _placeSpecials() {
    const area = this.size * this.size;
    for (const [type, def] of Object.entries(SPECIALS)) {
      const want = Math.max(def.min || 1, Math.round(area * def.perArea));
      let placed = 0, tries = 0;
      while (placed < want && tries++ < 5000) {
        // Never on the edge, so every special can be surrounded on four sides.
        const r = 1 + Math.floor(this.rng() * (this.size - 2));
        const c = 1 + Math.floor(this.rng() * (this.size - 2));
        if (this.board[r][c] !== 0 || this.specials.has(`${r},${c}`)) continue;
        let bad = false;
        for (let dr = -3; dr <= 3 && !bad; dr++)
          for (let dc = -3; dc <= 3 && !bad; dc++) {
            const rr = r + dr, cc = c + dc;
            if (!this._in(rr, cc)) continue;
            if (this.board[rr][cc] > 0 && Math.abs(dr) + Math.abs(dc) < 4) bad = true;
            if (this.specials.has(`${rr},${cc}`) && Math.abs(dr) + Math.abs(dc) < 4) bad = true;
          }
        if (bad) continue;
        this.specials.set(`${r},${c}`, type);
        placed++;
      }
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

  _fillQueue() {
    while (this.queue.length < QUEUE_VIEW + 1) this.queue.push(this._pickPiece());
  }

  _startRound() {
    const n = this.players.length;
    const first = (this.round - 1) % n;
    this.order = Array.from({ length: n }, (_, i) => (first + i) % n);
    this.turnPos = 0;
    this.roundPlaced = 0;
    this._fillQueue();
    this._skipStuck();
  }

  get current() {
    return this.finished ? null : this.players[this.order[this.turnPos]];
  }

  _in(r, c) { return r >= 0 && c >= 0 && r < this.size && c < this.size; }

  // Which queue slots this player may take right now.
  choices(p) {
    return p.tickets > 0 ? this.queue.slice(0, QUEUE_VIEW).map((_, i) => i) : [0];
  }

  // Returns null if legal, otherwise an error string.
  checkPlacement(p, cells) {
    let touchesOwn = false;
    const own = p.idx + 1;
    for (const [r, c] of cells) {
      if (!this._in(r, c)) return 'Out of bounds';
      if (this.specials.has(`${r},${c}`)) return 'Special squares must be surrounded, not covered';
      if (this.board[r][c] !== 0) return 'Cell is taken';
      for (const [dr, dc] of DIRS) {
        const rr = r + dr, cc = c + dc;
        if (!this._in(rr, cc)) continue;
        const v = this.board[rr][cc];
        if (v === own) touchesOwn = true;
        else if (v > 0) return 'Cannot touch another player\'s land';
      }
    }
    return touchesOwn ? null : 'Must touch your own land';
  }

  _matchesShape(cells, orients) {
    if (!Array.isArray(cells) || cells.length !== orients[0].length) return false;
    if (!cells.every((c) => Array.isArray(c) && c.length === 2 && c.every(Number.isInteger))) return false;
    const k = key(cells);
    return orients.some((o) => key(o) === k);
  }

  canPlace(p, name) {
    for (const o of ORIENT[name])
      for (let r = 0; r < this.size; r++)
        for (let c = 0; c < this.size; c++)
          if (!this.checkPlacement(p, o.map(([dr, dc]) => [r + dr, c + dc]))) return true;
    return false;
  }

  hasAnyMove(p) {
    return this.choices(p).some((i) => this.canPlace(p, this.queue[i]));
  }

  _skipStuck() {
    // Auto-pass players who can't place and have no stone or knife to use.
    let guard = 0;
    while (!this.finished && guard++ < 50) {
      const p = this.current;
      if (this.hasAnyMove(p) || p.stones > 0 || p.knives > 0) return;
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
    this._fillQueue();
    this._skipStuck();
  }

  _claimSpecials(p) {
    const own = p.idx + 1;
    for (const [k, type] of [...this.specials]) {
      const [r, c] = k.split(',').map(Number);
      if (!DIRS.every(([dr, dc]) => this._in(r + dr, c + dc) && this.board[r + dr][c + dc] === own)) continue;
      this.specials.delete(k);
      this.board[r][c] = own;
      p.cells++;
      if (type === 'ticket') p.tickets++;
      if (type === 'stone') p.stones++;
      if (type === 'knife') p.knives++;
      if (type === 'gem') p.gems++;
      this.log.push(`${p.name} surrounded a ${SPECIALS[type].label.toLowerCase()}`);
    }
  }

  place(playerId, slot, cells) {
    const p = this.current;
    if (!p || p.id !== playerId) return 'Not your turn';
    if (!Number.isInteger(slot) || !this.choices(p).includes(slot)) return slot > 0 ? 'You need a swap ticket to take a later tile' : 'Invalid tile';
    const name = this.queue[slot];
    if (!this._matchesShape(cells, ORIENT[name])) return 'Shape does not match the tile';
    const err = this.checkPlacement(p, cells);
    if (err) return err;
    for (const [r, c] of cells) this.board[r][c] = p.idx + 1;
    p.cells += cells.length;
    this.queue.splice(slot, 1);
    if (slot > 0) { p.tickets--; this.log.push(`${p.name} used a swap ticket`); }
    this.lastMove = { player: p.idx, cells };
    this.log.push(`${p.name} placed a ${cells.length}-cell tile`);
    this._claimSpecials(p);
    this._advance(true);
    return null;
  }

  _validCell(cell) {
    return Array.isArray(cell) && cell.length === 2 && cell.every(Number.isInteger) && this._in(cell[0], cell[1]);
  }

  // Free actions: don't end the turn.
  useStone(playerId, cell) {
    const p = this.current;
    if (!p || p.id !== playerId) return 'Not your turn';
    if (p.stones < 1) return 'You have no stones';
    if (!this._validCell(cell)) return 'Invalid cell';
    const [r, c] = cell;
    if (this.board[r][c] !== 0 || this.specials.has(`${r},${c}`)) return 'Stones go on empty squares';
    this.board[r][c] = -1;
    p.stones--;
    this.lastMove = { player: p.idx, cells: [cell] };
    this.log.push(`${p.name} dropped a stone`);
    this._afterFreeAction(p);
    return null;
  }

  removeStone(playerId, cell) {
    const p = this.current;
    if (!p || p.id !== playerId) return 'Not your turn';
    if (p.tickets < 1) return 'Breaking a stone costs a swap ticket';
    if (!this._validCell(cell) || this.board[cell[0]][cell[1]] !== -1) return 'That is not a stone';
    this.board[cell[0]][cell[1]] = 0;
    p.tickets--;
    this.log.push(`${p.name} broke a stone with a swap ticket`);
    return null;
  }

  useKnife(playerId, cell) {
    const p = this.current;
    if (!p || p.id !== playerId) return 'Not your turn';
    if (p.knives < 1) return 'You have no knives';
    if (!this._validCell(cell)) return 'Invalid cell';
    const [r, c] = cell;
    const v = this.board[r][c];
    if (v <= 0 || v === p.idx + 1) return 'Cut a square of a rival\'s land';
    const victim = this.players[v - 1];
    this.board[r][c] = 0;
    victim.cells--;
    p.knives--;
    this.lastMove = { player: p.idx, cells: [cell] };
    this.log.push(`${p.name} cut a square from ${victim.name}`);
    this._afterFreeAction(p);
    return null;
  }

  _afterFreeAction(p) {
    if (!this.hasAnyMove(p) && p.stones < 1 && p.knives < 1) {
      this.log.push(`${p.name} has no legal move and passed`);
      this._advance(false);
    }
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
    const rows = this.players.map((p) => {
      const sq = this.largestSquare(p.idx);
      return { name: p.name, idx: p.idx, side: sq.side, at: sq.at, cells: p.cells, gems: p.gems, squarePts: squarePoints(sq.side), crown: 0 };
    });
    // Crown bonus: 3 points to the biggest square, split if tied, none if 4+ tie.
    const best = Math.max(...rows.map((r) => r.side));
    const leaders = rows.filter((r) => r.side === best);
    if (leaders.length < 4) for (const r of leaders) r.crown = Math.floor(3 / leaders.length);
    for (const r of rows) r.total = r.squarePts + r.gems + r.crown;
    return rows.sort((a, b) => b.total - a.total || b.side - a.side || b.cells - a.cells);
  }

  finish() {
    this.finished = true;
    this.log.push('Game over');
  }

  state() {
    return {
      size: this.size,
      board: this.board,
      specials: [...this.specials].map(([k, type]) => [...k.split(',').map(Number), type]),
      round: this.round,
      totalRounds: this.totalRounds,
      queue: this.queue.slice(0, QUEUE_VIEW).map((n) => ({ name: n, cells: PIECES[n] })),
      current: this.current ? this.current.idx : null,
      players: this.players.map((p) => ({
        idx: p.idx, name: p.name, color: p.color, cells: p.cells,
        tickets: p.tickets, stones: p.stones, knives: p.knives, gems: p.gems,
      })),
      scores: this.scores(),
      finished: this.finished,
      lastMove: this.lastMove,
      log: this.log.slice(-10),
    };
  }
}

module.exports = { Game, PIECES, ORIENT, COLORS };
