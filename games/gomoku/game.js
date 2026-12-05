'use strict';
// Gomoku rules engine. Two players, black (0) moves first.
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

class Gomoku {
  constructor(players, { size = 15, blind = false, exactFive = false } = {}) {
    if (players.length !== 2) throw new Error('Gomoku needs exactly 2 players');
    this.players = players; // [black, white]
    this.size = size;
    this.blind = blind;
    this.exactFive = exactFive;
    this.board = Array.from({ length: size }, () => Array(size).fill(-1));
    this.turn = 0;
    this.moves = [];
    this.finished = false;
    this.winner = null;   // 0 | 1 | null (draw)
    this.winLine = null;
    this.reason = null;   // five | resign | draw
  }

  get current() { return this.players[this.turn]; }

  place(playerId, r, c) {
    if (this.finished) return 'The game is over';
    if (this.current.id !== playerId) return 'Not your turn';
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r >= this.size || c >= this.size) return 'Off the board';
    if (this.board[r][c] !== -1) return 'That point is taken';
    this.board[r][c] = this.turn;
    this.moves.push([r, c, this.turn]);
    const line = this.lineAt(r, c);
    if (line) {
      this.finished = true; this.winner = this.turn; this.winLine = line; this.reason = 'five';
    } else if (this.moves.length === this.size * this.size) {
      this.finished = true; this.reason = 'draw';
    } else {
      this.turn = 1 - this.turn;
    }
    return null;
  }

  // Returns the winning run through (r, c), or null.
  lineAt(r, c) {
    const who = this.board[r][c];
    for (const [dr, dc] of DIRS) {
      const run = [[r, c]];
      for (const s of [1, -1]) {
        let rr = r + dr * s, cc = c + dc * s;
        while (rr >= 0 && cc >= 0 && rr < this.size && cc < this.size && this.board[rr][cc] === who) {
          run.push([rr, cc]); rr += dr * s; cc += dc * s;
        }
      }
      if (this.exactFive ? run.length === 5 : run.length >= 5) {
        return run.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      }
    }
    return null;
  }

  resign(playerId) {
    if (this.finished) return 'The game is over';
    const idx = this.players.findIndex((p) => p.id === playerId);
    if (idx < 0) return 'You are not playing';
    this.finished = true; this.winner = 1 - idx; this.reason = 'resign';
    return null;
  }

  // In blind mode nobody sees whose stones are whose until the game ends.
  state() {
    const hide = this.blind && !this.finished;
    const last = this.moves[this.moves.length - 1];
    return {
      size: this.size,
      blind: this.blind,
      exactFive: this.exactFive,
      board: hide ? this.board.map((row) => row.map((v) => (v === -1 ? -1 : 2))) : this.board,
      turn: this.turn,
      moveCount: this.moves.length,
      lastMove: last ? [last[0], last[1]] : null,
      finished: this.finished,
      winner: this.winner,
      winLine: this.winLine,
      reason: this.reason,
    };
  }
}

module.exports = { Gomoku };
