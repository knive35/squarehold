'use strict';
// Hedgerun: an original race-and-block strategy game for 2 to 4 players (bots can fill seats).
// Each runner races to the far side of a garden. On your turn either move one step or plant a
// hedge (two squares long) between squares. A hedge may never cut anyone off completely.

const OPTIONS = {
  size: [7, 9, 11],
  hedges: ['auto', 5, 8, 10, 15],
  jumps: ['full', 'straight'],   // full: straight jumps plus side steps when blocked
  bots: [0, 1, 2, 3],
  botLevel: ['easy', 'hard'],
  turnSec: [0, 30, 60, 120],
};
const DEFAULTS = { size: 9, hedges: 'auto', jumps: 'full', bots: 0, botLevel: 'hard', turnSec: 60 };
const NAMES = ['Fox', 'Hare', 'Badger', 'Wren'];
// Start side and goal for each seat. 0: bottom -> top, 1: top -> bottom, 2: left -> right, 3: right -> left.
const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]];

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Which side each seat starts on, given the player count.
const seatSides = (n) => (n === 2 ? [0, 1] : n === 3 ? [0, 2, 1] : [0, 2, 1, 3]);

class Hedgerun {
  constructor(players, opts = {}) {
    const o = { ...DEFAULTS };
    for (const k of Object.keys(OPTIONS)) if (OPTIONS[k].includes(opts[k])) o[k] = opts[k];
    this.opts = o;
    this.rand = mulberry32(opts.seed ?? Math.floor(Math.random() * 2 ** 31));
    const ps = players.slice(0, 4).map((p) => ({ id: p.id, name: p.name }));
    for (let b = 0; b < o.bots && ps.length < 4; b++) ps.push({ id: `bot${b}`, name: `Bot ${b + 1}`, bot: true });
    if (ps.length < 2) ps.push({ id: 'bot0', name: 'Bot', bot: true });
    const n = (this.n = o.size);
    const sides = seatSides(ps.length);
    const mid = (n - 1) / 2;
    const perHedges = o.hedges === 'auto' ? (ps.length === 2 ? Math.round(10 * ((n - 1) / 8)) : Math.round(5 * ((n - 1) / 8))) : o.hedges;
    this.players = ps.map((p, i) => {
      const side = sides[i];
      const pos = side === 0 ? [mid, n - 1] : side === 1 ? [mid, 0] : side === 2 ? [0, mid] : [n - 1, mid];
      return { ...p, side, x: pos[0], y: pos[1], hedges: perHedges, name: p.name, animal: NAMES[side] };
    });
    this.walls = []; // { x, y, o: 'h' | 'v', by }
    this.turn = 0;
    this.phase = 'play';
    this.finished = false;
    this.winner = null;
    this.turnMs = o.turnSec * 1000;
    this.deadline = null;
    this.lastMove = null;
    this.moves = 0;
    this.log = [];
    this.say(`${this.players[0].name} goes first`);
  }
  idx(id) { return this.players.findIndex((p) => p.id === id); }
  say(m) { this.log.push(m); if (this.log.length > 60) this.log.shift(); }
  touch(now) {
    if (this.phase !== 'play') { this.deadline = null; return; }
    this.deadline = this.players[this.turn].bot ? now + 650 : this.turnMs ? now + this.turnMs : null;
  }

  // ---------- geometry ----------
  // Is the step between neighbouring squares a and b blocked by a hedge?
  blocked(ax, ay, bx, by, walls = this.walls) {
    if (bx < 0 || by < 0 || bx >= this.n || by >= this.n) return true;
    if (ax === bx) { // vertical step crosses a horizontal hedge line at y = min
      const y = Math.min(ay, by);
      return walls.some((w) => w.o === 'h' && w.y === y && (w.x === ax || w.x === ax - 1));
    }
    const x = Math.min(ax, bx);
    return walls.some((w) => w.o === 'v' && w.x === x && (w.y === ay || w.y === ay - 1));
  }
  atGoal(p, x = p.x, y = p.y) {
    return p.side === 0 ? y === 0 : p.side === 1 ? y === this.n - 1 : p.side === 2 ? x === this.n - 1 : x === 0;
  }
  // Shortest path length to the goal ignoring other runners, or Infinity.
  distance(p, walls = this.walls, from = [p.x, p.y]) {
    const n = this.n, seen = new Uint8Array(n * n);
    let q = [from], d = 0;
    seen[from[1] * n + from[0]] = 1;
    while (q.length) {
      const nx = [];
      for (const [x, y] of q) {
        if (this.atGoal(p, x, y)) return d;
        for (const [dx, dy] of DIRS) {
          const a = x + dx, b = y + dy;
          if (a < 0 || b < 0 || a >= n || b >= n || seen[b * n + a] || this.blocked(x, y, a, b, walls)) continue;
          seen[b * n + a] = 1;
          nx.push([a, b]);
        }
      }
      q = nx; d++;
    }
    return Infinity;
  }
  // Next square along a shortest path (for timeouts and bots), ignoring runners.
  pathStep(p) {
    const moves = this.pawnMoves(this.idx(p.id));
    let best = null, bd = Infinity;
    for (const m of moves) {
      const d = this.distance(p, this.walls, [m.x, m.y]);
      if (d < bd || (d === bd && this.rand() < 0.5)) { bd = d; best = m; }
    }
    return best;
  }
  occupied(x, y) { return this.players.some((q) => q.x === x && q.y === y); }

  pawnMoves(seat) {
    const p = this.players[seat], out = [];
    for (const [dx, dy] of DIRS) {
      const x = p.x + dx, y = p.y + dy;
      if (this.blocked(p.x, p.y, x, y)) continue;
      if (!this.occupied(x, y)) { out.push({ x, y }); continue; }
      // Another runner is next to us: jump over it.
      const jx = x + dx, jy = y + dy;
      if (!this.blocked(x, y, jx, jy) && !this.occupied(jx, jy)) { out.push({ x: jx, y: jy, jump: true }); continue; }
      if (this.opts.jumps !== 'full') continue;
      // Straight jump is blocked: step diagonally around it.
      for (const [sx, sy] of dx ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]]) {
        const ex = x + sx, ey = y + sy;
        if (!this.blocked(x, y, ex, ey) && !this.occupied(ex, ey) && !out.some((m) => m.x === ex && m.y === ey)) out.push({ x: ex, y: ey, jump: true });
      }
    }
    return out;
  }

  // Why a hedge can't go here, or null if it can.
  wallProblem(w, seat = this.turn) {
    const n = this.n;
    if (!['h', 'v'].includes(w.o) || !Number.isInteger(w.x) || !Number.isInteger(w.y)) return 'Bad hedge';
    if (w.x < 0 || w.y < 0 || w.x > n - 2 || w.y > n - 2) return 'Off the board';
    if (this.players[seat].hedges <= 0) return 'You have no hedges left';
    for (const v of this.walls) {
      if (v.x === w.x && v.y === w.y) return 'Hedges can\'t cross';
      if (v.o === w.o && w.o === 'h' && v.y === w.y && Math.abs(v.x - w.x) === 1) return 'That overlaps a hedge';
      if (v.o === w.o && w.o === 'v' && v.x === w.x && Math.abs(v.y - w.y) === 1) return 'That overlaps a hedge';
    }
    const walls = this.walls.concat([w]);
    for (const p of this.players) if (this.distance(p, walls) === Infinity) return `That would cut ${p.name} off from their goal`;
    return null;
  }

  // ---------- actions ----------
  check(id) {
    if (this.phase !== 'play') return 'The game is over';
    const s = this.idx(id);
    if (s < 0) return 'You are watching this game';
    if (s !== this.turn) return 'Not your turn';
    return null;
  }
  move(id, x, y, now) {
    const e = this.check(id);
    if (e) return e;
    const m = this.pawnMoves(this.turn).find((q) => q.x === x && q.y === y);
    if (!m) return 'You can\'t move there';
    const p = this.players[this.turn];
    this.lastMove = { kind: 'move', seat: this.turn, from: [p.x, p.y], to: [x, y] };
    p.x = x; p.y = y;
    if (this.atGoal(p)) return this.win(this.turn, now);
    this.next(now);
    return null;
  }
  wall(id, w, now) {
    const e = this.check(id);
    if (e) return e;
    w = { x: Number(w && w.x), y: Number(w && w.y), o: w && w.o };
    const prob = this.wallProblem(w);
    if (prob) return prob;
    const p = this.players[this.turn];
    this.walls.push({ ...w, by: this.turn });
    p.hedges--;
    this.lastMove = { kind: 'wall', seat: this.turn, wall: w };
    this.say(`${p.name} plants a hedge (${p.hedges} left)`);
    this.next(now);
    return null;
  }
  next(now) {
    this.moves++;
    this.turn = (this.turn + 1) % this.players.length;
    if (now != null) this.touch(now);
  }
  win(seat, now) {
    this.phase = 'over';
    this.finished = true;
    this.winner = seat;
    this.deadline = null;
    this.say(`${this.players[seat].name} reaches the far side and wins!`);
    return null;
  }

  // ---------- bot ----------
  legalWalls(seat) {
    const out = [];
    for (let y = 0; y < this.n - 1; y++) for (let x = 0; x < this.n - 1; x++) for (const o of ['h', 'v']) {
      const w = { x, y, o };
      if (!this.wallProblem(w, seat)) out.push(w);
    }
    return out;
  }
  botAction() {
    const seat = this.turn, me = this.players[seat];
    const step = this.pathStep(me);
    const myD = this.distance(me);
    if (this.opts.botLevel === 'easy') {
      if (me.hedges > 0 && this.rand() < 0.25) {
        const ws = this.legalWalls(seat);
        if (ws.length) return { wall: ws[Math.floor(this.rand() * ws.length)] };
      }
      return { move: step };
    }
    // The rival closest to winning, counting turn order.
    const rivals = this.players.filter((_, i) => i !== seat);
    const rd = rivals.map((r) => this.distance(r));
    const best = Math.min(...rd);
    // Ahead (or the rival is far): just run.
    if (myD <= best - 1 || me.hedges === 0 || (myD <= best && this.rand() < 0.6)) return { move: step };
    let bestW = null, bestGain = 0;
    for (const w of this.legalWalls(seat)) {
      const walls = this.walls.concat([w]);
      const nd = this.distance(me, walls);
      let gain = 0;
      rivals.forEach((r, i) => { const d = this.distance(r, walls); if (rd[i] === best) gain += d - rd[i]; });
      gain -= (nd - myD) * 1.1;
      gain += this.rand() * 0.2;
      if (gain > bestGain) { bestGain = gain; bestW = w; }
    }
    if (bestW && bestGain >= 1) return { wall: bestW };
    return { move: step };
  }

  tick(now) {
    if (this.phase !== 'play' || this.deadline === null || now < this.deadline) return false;
    const p = this.players[this.turn];
    if (p.bot) {
      const a = this.botAction();
      if (a.wall) {
        this.wall(p.id, a.wall, now);
      } else if (a.move) this.move(p.id, a.move.x, a.move.y, now);
      else this.next(now);
      return true;
    }
    this.say(`${p.name} ran out of time and takes a step`);
    const m = this.pathStep(p);
    if (m) this.move(p.id, m.x, m.y, now); else this.next(now);
    return true;
  }

  state(viewer) {
    return {
      phase: this.phase,
      opts: this.opts,
      n: this.n,
      walls: this.walls,
      turn: this.turn,
      winner: this.winner,
      deadline: this.deadline,
      turnMs: this.players[this.turn].bot ? 0 : this.turnMs,
      lastMove: this.lastMove,
      moves: this.phase === 'play' && viewer === this.turn ? this.pawnMoves(viewer) : [],
      log: this.log,
      players: this.players.map((p) => ({ name: p.name, side: p.side, x: p.x, y: p.y, hedges: p.hedges, bot: !!p.bot, dist: this.distance(p) })),
    };
  }
}

module.exports = { Hedgerun, OPTIONS, DEFAULTS, NAMES, seatSides };
