'use strict';
// Fivefold: an original card-and-board line game for 2 to 12 players in teams.
// Play a card from your hand, put a chip on a board space showing that card,
// and race to complete lines of five.

const SUITS = ['S', 'H', 'D', 'C'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Q', 'K']; // jacks are special
const WILD = ['JD', 'JC'];   // place anywhere empty
const CUT = ['JS', 'JH'];    // remove an opposing chip
const OPTIONS = {
  teams: ['auto', 2, 3],
  lines: ['auto', 1, 2, 3],
  lineLen: [4, 5],
  layout: ['spiral', 'random'],
  turnSec: [30, 60, 120],
};
const DEFAULTS = { teams: 'auto', lines: 'auto', lineLen: 5, layout: 'spiral', turnSec: 60 };
const TEAM_NAMES = ['Ember', 'Tide', 'Grove'];
const N = 10;
const CORNERS = new Set([0, 9, 90, 99]);

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (arr, rand) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };

// Spiral path over the 10x10 board, outside in, skipping the four free corners.
function spiral() {
  const out = [];
  let top = 0, left = 0, bottom = N - 1, right = N - 1;
  while (top <= bottom && left <= right) {
    for (let x = left; x <= right; x++) out.push(top * N + x);
    for (let y = top + 1; y <= bottom; y++) out.push(y * N + right);
    if (top < bottom) for (let x = right - 1; x >= left; x--) out.push(bottom * N + x);
    if (left < right) for (let y = bottom - 1; y > top; y--) out.push(y * N + left);
    top++; left++; bottom--; right--;
  }
  return out.filter((i) => !CORNERS.has(i));
}
const FACES = SUITS.flatMap((s) => RANKS.map((r) => r + s)); // 48 cards, each on the board twice

function makeBoard(layout, rand) {
  const cells = Array(N * N).fill(null);
  const order = spiral();
  let cards;
  if (layout === 'random') {
    // Keep shuffling until no card sits next to its twin.
    for (;;) {
      cards = shuffle(FACES.concat(FACES), rand);
      const tmp = Array(N * N).fill(null);
      order.forEach((c, i) => { tmp[c] = cards[i]; });
      const twinNear = tmp.some((card, i) => card && [1, N].some((d) => tmp[i + d] === card && (d === N || (i % N) !== N - 1)));
      if (!twinNear) break;
    }
  } else cards = FACES.concat(FACES.map((_, i) => FACES[(i * 7 + 13) % 48]));
  order.forEach((c, i) => { cells[c] = cards[i]; });
  return cells; // null for the free corners
}

// Team layout: how many teams for n players.
function teamCount(n, pick) {
  if (pick === 2 || pick === 3) return Math.min(pick, n);
  if (n === 3 || n === 9) return 3;
  if (n === 6 || n === 12) return 2;
  return 2;
}
const handSize = (n) => (n <= 2 ? 7 : n <= 4 ? 6 : n <= 6 ? 5 : n <= 9 ? 4 : 3);

class Fivefold {
  constructor(players, opts = {}) {
    if (players.length < 2 || players.length > 12) throw new Error('Fivefold needs 2 to 12 players');
    const o = { ...DEFAULTS };
    for (const k of Object.keys(OPTIONS)) if (OPTIONS[k].includes(opts[k])) o[k] = opts[k];
    this.opts = o;
    this.rand = mulberry32(opts.seed ?? Math.floor(Math.random() * 2 ** 31));
    const n = players.length;
    this.teamCount = teamCount(n, o.teams);
    // Seats alternate teams around the table.
    this.players = players.map((p, i) => ({ id: p.id, name: p.name, team: i % this.teamCount, hand: [] }));
    this.need = o.lines === 'auto' ? (this.teamCount === 3 ? 1 : 2) : o.lines;
    this.len = o.lineLen;
    this.board = makeBoard(o.layout, this.rand);
    this.chips = Array(N * N).fill(null);   // team index
    this.locked = Array(N * N).fill(0);     // how many of the team's lines use this chip
    this.lines = [...Array(this.teamCount)].map(() => []);
    this.deck = shuffle(SUITS.flatMap((s) => [...RANKS, 'J'].map((r) => r + s)).concat(SUITS.flatMap((s) => [...RANKS, 'J'].map((r) => r + s))), this.rand);
    this.discard = [];
    const hs = handSize(n);
    for (let k = 0; k < hs; k++) for (const p of this.players) p.hand.push(this.draw());
    this.turn = 0;
    this.traded = false;
    this.lastMove = null;
    this.phase = 'play';
    this.winner = null;
    this.log = [];
    this.turnMs = o.turnSec * 1000;
    this.deadline = null;
    this.say(`${this.teamCount} teams, ${hs} cards each. Complete ${this.need} line${this.need > 1 ? 's' : ''} of ${this.len} to win.`);
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  get finished() { return this.phase === 'over'; }
  say(s) { this.log.push(s); this.log = this.log.slice(-20); }
  touch(now) { this.deadline = this.phase === 'over' ? null : now + this.turnMs; }
  draw() {
    if (!this.deck.length) { this.deck = shuffle(this.discard, this.rand); this.discard = []; }
    return this.deck.pop() || null;
  }
  isDead(card) {
    if (WILD.includes(card) || CUT.includes(card)) return false;
    return this.board.every((c, i) => c !== card || this.chips[i] !== null);
  }
  // Which spaces a card can be used on.
  targets(card, team) {
    if (WILD.includes(card)) return this.board.map((c, i) => (c && this.chips[i] === null ? i : -1)).filter((i) => i >= 0);
    if (CUT.includes(card)) return this.chips.map((t, i) => (t !== null && t !== team && !this.locked[i] ? i : -1)).filter((i) => i >= 0);
    return this.board.map((c, i) => (c === card && this.chips[i] === null ? i : -1)).filter((i) => i >= 0);
  }

  play(id, card, cell, now) {
    if (this.phase !== 'play') return 'The game is over';
    const p = this.idx(id);
    if (p < 0 || p !== this.turn) return 'Not your turn';
    const me = this.players[p];
    const k = me.hand.indexOf(card);
    if (k < 0) return 'You don\'t hold that card';
    if (!this.targets(card, me.team).includes(cell)) return CUT.includes(card) ? 'Pick an opposing chip that is not part of a finished line' : 'That space doesn\'t match your card';
    me.hand.splice(k, 1);
    this.discard.push(card);
    const label = this.board[cell];
    if (CUT.includes(card)) {
      const was = this.chips[cell];
      this.chips[cell] = null;
      this.lastMove = { cell, team: me.team, removed: was, by: p };
      this.say(`${me.name} cut a ${TEAM_NAMES[was]} chip from ${label}`);
    } else {
      this.chips[cell] = me.team;
      this.lastMove = { cell, team: me.team, by: p };
      const made = this.findLines(cell, me.team);
      this.say(`${me.name} played ${WILD.includes(card) ? `a wild jack on ${label}` : label}${made ? ` and completed ${made > 1 ? `${made} lines` : 'a line'}!` : ''}`);
      if (this.lines[me.team].length >= this.need) {
        this.phase = 'over'; this.winner = me.team; this.deadline = null;
        this.say(`Team ${TEAM_NAMES[me.team]} wins!`);
        return null;
      }
    }
    const c = this.draw();
    if (c) me.hand.push(c);
    this.next(now);
    return null;
  }

  // Swap a dead card (both of its spaces taken) once per turn.
  trade(id, card) {
    if (this.phase !== 'play') return 'The game is over';
    const p = this.idx(id);
    if (p !== this.turn) return 'Not your turn';
    if (this.traded) return 'You can swap only one dead card per turn';
    const me = this.players[p];
    const k = me.hand.indexOf(card);
    if (k < 0) return 'You don\'t hold that card';
    if (!this.isDead(card)) return 'That card still has an open space';
    me.hand.splice(k, 1);
    this.discard.push(card);
    const c = this.draw();
    if (c) me.hand.push(c);
    this.traded = true;
    this.say(`${me.name} swapped a dead card`);
    return null;
  }

  next(now) {
    this.turn = (this.turn + 1) % this.players.length;
    this.traded = false;
    // If nobody can ever move again (no cards anywhere), end in a draw.
    if (this.players.every((pl) => pl.hand.every((c) => !this.targets(c, pl.team).length)) && !this.deck.length && !this.discard.length) {
      this.phase = 'over'; this.winner = -1; this.deadline = null; this.say('No moves left: a draw');
      return;
    }
    this.touch(now);
  }

  // Lines through `cell` for `team`. A new line may share at most one chip with
  // the team's earlier lines. Free corners count for everyone.
  findLines(cell, team) {
    const L = this.len, x0 = cell % N, y0 = Math.floor(cell / N);
    const mine = (x, y) => x >= 0 && y >= 0 && x < N && y < N && (CORNERS.has(y * N + x) || this.chips[y * N + x] === team);
    let made = 0;
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      // The run of own chips through the cell, as a list of cells.
      let sx = x0, sy = y0;
      while (mine(sx - dx, sy - dy)) { sx -= dx; sy -= dy; }
      const run = [];
      for (let x = sx, y = sy; mine(x, y); x += dx, y += dy) run.push(y * N + x);
      if (run.length < L) continue;
      const pos = run.indexOf(cell);
      // Try windows that include the new chip; take as many as the overlap rule allows.
      for (let start = Math.max(0, pos - L + 1); start <= Math.min(pos, run.length - L); start++) {
        const win = run.slice(start, start + L);
        const overlap = win.filter((c) => !CORNERS.has(c) && this.locked[c] && this.lineOf(c, team)).length;
        if (overlap > 1) continue;
        if (this.lines[team].some((ln) => ln.filter((c) => win.includes(c)).length > 1)) continue;
        this.lines[team].push(win);
        for (const c of win) if (!CORNERS.has(c)) this.locked[c]++;
        made++;
      }
    }
    return made;
  }
  lineOf(c, team) { return this.lines[team].some((ln) => ln.includes(c)); }

  // Too slow: play a random playable card for them.
  tick(now) {
    if (this.phase !== 'play' || this.deadline === null || now < this.deadline) return false;
    const me = this.players[this.turn];
    const opts = [];
    for (const card of me.hand) for (const cell of this.targets(card, me.team)) if (!CUT.includes(card)) opts.push([card, cell]);
    this.say(`${me.name} ran out of time`);
    if (opts.length) {
      const [card, cell] = opts[Math.floor(this.rand() * opts.length)];
      this.play(me.id, card, cell, now);
    } else this.next(now);
    return true;
  }

  state(viewer) {
    const over = this.phase === 'over';
    const me = this.players[viewer];
    return {
      phase: this.phase,
      opts: this.opts,
      need: this.need,
      len: this.len,
      teamCount: this.teamCount,
      teamNames: TEAM_NAMES.slice(0, this.teamCount),
      board: this.board,
      chips: this.chips,
      locked: this.locked.map((v) => v > 0),
      lines: this.lines,
      turn: this.turn,
      traded: this.traded,
      deadline: this.deadline,
      turnMs: this.turnMs,
      lastMove: this.lastMove,
      deckLeft: this.deck.length,
      discardTop: this.discard[this.discard.length - 1] || null,
      winner: this.winner,
      log: this.log,
      hand: me ? me.hand : null,
      dead: me ? me.hand.filter((c) => this.isDead(c)) : [],
      players: this.players.map((p, i) => ({ name: p.name, team: p.team, cards: p.hand.length, hand: over || i === viewer ? p.hand : undefined })),
    };
  }
}

module.exports = { Fivefold, OPTIONS, DEFAULTS, TEAM_NAMES, WILD, CUT, FACES, makeBoard, spiral, teamCount, handSize, mulberry32, CORNERS, N };
