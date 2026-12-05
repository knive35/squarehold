'use strict';
// Nine Men's Morris rules engine. Player 0 (light) moves first.
// Points are numbered 0-23 on three nested squares; COORDS are on a 7x7 grid.
const COORDS = [
  [0, 0], [3, 0], [6, 0], [1, 1], [3, 1], [5, 1], [2, 2], [3, 2], [4, 2],
  [0, 3], [1, 3], [2, 3], [4, 3], [5, 3], [6, 3], [2, 4], [3, 4], [4, 4],
  [1, 5], [3, 5], [5, 5], [0, 6], [3, 6], [6, 6],
];
const MILLS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], [9, 10, 11], [12, 13, 14], [15, 16, 17], [18, 19, 20], [21, 22, 23],
  [0, 9, 21], [3, 10, 18], [6, 11, 15], [1, 4, 7], [16, 19, 22], [8, 12, 17], [5, 13, 20], [2, 14, 23],
];
const ADJ = COORDS.map(() => new Set());
for (const [a, b, c] of MILLS) { ADJ[a].add(b); ADJ[b].add(a); ADJ[b].add(c); ADJ[c].add(b); }

const NO_CAPTURE_DRAW = 50; // moves in the moving phase with no capture

class Morris {
  constructor(players, { flying = true } = {}) {
    if (players.length !== 2) throw new Error('Morris needs exactly 2 players');
    this.players = players;
    this.flying = flying;
    this.board = Array(24).fill(-1);
    this.toPlace = [9, 9];
    this.captured = [0, 0];      // pieces each player has taken
    this.turn = 0;
    this.mustRemove = false;
    this.quiet = 0;              // moving-phase moves since last capture
    this.last = null;            // { from, to, removed }
    this.finished = false;
    this.winner = null;
    this.reason = null;
  }

  count(p) { return this.board.filter((v) => v === p).length; }
  inMill(i) { const p = this.board[i]; return p !== -1 && MILLS.some((m) => m.includes(i) && m.every((j) => this.board[j] === p)); }
  canFly(p) { return this.flying && this.toPlace[p] === 0 && this.count(p) === 3; }
  idx(id) { return this.players.findIndex((x) => x.id === id); }

  movesFor(p) {
    if (this.toPlace[p] > 0) return this.board.map((v, i) => (v === -1 ? [null, i] : null)).filter(Boolean);
    const out = [];
    this.board.forEach((v, from) => {
      if (v !== p) return;
      const targets = this.canFly(p) ? this.board.map((w, i) => (w === -1 ? i : -1)).filter((i) => i >= 0) : [...ADJ[from]].filter((i) => this.board[i] === -1);
      for (const to of targets) out.push([from, to]);
    });
    return out;
  }

  removable(p) { // pieces of p the opponent may take
    const mine = this.board.map((v, i) => (v === p ? i : -1)).filter((i) => i >= 0);
    const free = mine.filter((i) => !this.inMill(i));
    return free.length ? free : mine;
  }

  check(id) {
    if (this.finished) return 'The game is over';
    if (this.idx(id) !== this.turn) return 'Not your turn';
    return null;
  }

  // Place (from = null) or move a piece.
  play(id, from, to) {
    const err = this.check(id); if (err) return err;
    if (this.mustRemove) return 'Remove one of your opponent\'s pieces first';
    const p = this.turn;
    const ok = (i) => Number.isInteger(i) && i >= 0 && i < 24;
    if (!ok(to) || this.board[to] !== -1) return 'Pick an empty point';
    if (this.toPlace[p] > 0) {
      if (from != null) return 'Place all your pieces before moving';
      this.board[to] = p; this.toPlace[p]--;
    } else {
      if (!ok(from) || this.board[from] !== p) return 'Pick one of your pieces';
      if (!this.canFly(p) && !ADJ[from].has(to)) return 'Pieces move to a neighbouring point';
      this.board[from] = -1; this.board[to] = p;
      this.quiet++;
    }
    this.last = { from: from ?? null, to, removed: null };
    if (this.inMill(to)) { this.mustRemove = true; return null; }
    this.endTurn();
    return null;
  }

  remove(id, i) {
    const err = this.check(id); if (err) return err;
    if (!this.mustRemove) return 'You have not formed a mill';
    const opp = 1 - this.turn;
    if (this.board[i] !== opp) return 'Pick one of your opponent\'s pieces';
    if (!this.removable(opp).includes(i)) return 'Pieces in a mill are safe while others are free';
    this.board[i] = -1;
    this.captured[this.turn]++;
    this.mustRemove = false;
    this.quiet = 0;
    this.last.removed = i;
    this.endTurn();
    return null;
  }

  endTurn() {
    const p = this.turn, opp = 1 - p;
    if (this.toPlace[opp] === 0 && this.count(opp) < 3) return this.finish(p, 'pieces');
    if (this.movesFor(opp).length === 0) return this.finish(p, 'blocked');
    if (this.quiet >= NO_CAPTURE_DRAW) return this.finish(null, 'draw');
    this.turn = opp;
  }

  finish(winner, reason) { this.finished = true; this.winner = winner; this.reason = reason; }

  resign(id) {
    if (this.finished) return 'The game is over';
    const i = this.idx(id);
    if (i < 0) return 'You are not playing';
    this.finish(1 - i, 'resign');
    return null;
  }

  state() {
    const p = this.turn;
    return {
      board: this.board,
      toPlace: this.toPlace,
      onBoard: [this.count(0), this.count(1)],
      captured: this.captured,
      turn: p,
      mustRemove: this.mustRemove,
      removable: this.mustRemove ? this.removable(1 - p) : [],
      moves: this.finished || this.mustRemove ? [] : this.movesFor(p),
      flying: [this.canFly(0), this.canFly(1)],
      quiet: this.quiet,
      last: this.last,
      mills: MILLS.filter((m) => m.every((j) => this.board[j] !== -1 && this.board[j] === this.board[m[0]])),
      finished: this.finished,
      winner: this.winner,
      reason: this.reason,
    };
  }
}

module.exports = { Morris, COORDS, MILLS, ADJ, NO_CAPTURE_DRAW };
