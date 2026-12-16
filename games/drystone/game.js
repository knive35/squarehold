'use strict';
// Drystone: 2 to 4 shepherds' families share a walled field. Place your shepherds, then take
// turns moving one shepherd up to 2 squares and building a stone wall beside it. An area walled
// off with only your shepherds inside is your pasture. When no area is shared, most land wins.
const L = require('./public/logic');

const OPTIONS = {
  board: ['auto', 6, 7, 9],
  pieces: ['auto', 2, 3, 4],
  opening: ['spots', 'draft'],
  breaks: ['auto', 'on', 'off'],
  turnSec: [30, 60, 90, 0],
  bots: [0, 1, 2, 3],
};
const DEFAULTS = { board: 'auto', pieces: 'auto', opening: 'spots', breaks: 'auto', turnSec: 60, bots: 0 };
const MAX_PLAYERS = 4;
const BOT_NAMES = ['Bramble', 'Old Tam', 'Heather', 'Fenwick'];

// What the 'auto' settings become for a table size.
function resolve(o, n) {
  const N = o.board === 'auto' ? (n >= 4 ? 9 : 7) : o.board;
  const pieces = o.pieces === 'auto' ? (n === 2 ? 4 : n === 3 ? 2 : 3) : o.pieces;
  const breakOn = o.breaks === 'auto' ? n >= 3 : o.breaks === 'on';
  const fixed = o.opening === 'spots' ? Math.floor(pieces / 2) : 0;
  return { N, pieces, breakOn, fixed };
}

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const colName = (N, c) => `${String.fromCharCode(65 + (c % N))}${Math.floor(c / N) + 1}`;

class Drystone {
  constructor(humans, opts = {}) {
    const o = { ...DEFAULTS, ...opts };
    this.o = o;
    this.rand = mulberry32(o.seed ?? Math.floor(Math.random() * 2 ** 31));
    this.turnMs = o.turnSec * 1000;
    this.botMs = o.botMs ?? [700, 1500];
    const mk = (p) => ({ id: p.id, name: p.name, bot: !!p.bot, online: true });
    this.players = humans.slice(0, MAX_PLAYERS).map(mk);
    for (let b = 0; b < (o.bots || 0) && this.players.length < MAX_PLAYERS; b++) this.players.push(mk({ id: `bot${b}`, name: BOT_NAMES[b % BOT_NAMES.length], bot: true }));
    const n = this.players.length;
    this.rules = resolve(o, n);
    const { N, pieces, breakOn, fixed } = this.rules;
    this.S = { N, walls: new Map(), pieces: [], breakOn, breaksUsed: new Array(n).fill(false) };
    const spots = fixed ? L.startSpots(N, n, fixed) : null;
    for (let s = 0; s < n; s++) {
      for (let k = 0; k < pieces; k++) this.S.pieces.push({ owner: s, cell: spots && k < fixed ? spots[s][k] : -1 });
    }
    this.first = Math.floor(this.rand() * n);
    // Shepherds still to place go in snake order: 1 2 3, 3 2 1, 1 2 3...
    this.placeOrder = [];
    const seq = [...Array(n)].map((_, i) => (this.first + i) % n);
    for (let r = 0; r < pieces - fixed; r++) this.placeOrder.push(...(r % 2 ? seq.slice().reverse() : seq));
    this.phase = 'idle';
    this.turn = -1;
    this.actAt = null;
    this.moveNo = 0;
    this.lastMove = null;
    this.log = [];
    this.finished = false;
    this.winners = null;
    this.final = null;
    this.endReason = null;
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  say(text) { this.log.push({ n: this.moveNo, text }); if (this.log.length > 150) this.log.shift(); }
  botDelay() { return this.botMs[0] + Math.floor(this.rand() * (this.botMs[1] - this.botMs[0])); }
  dueFor(p, now) { return p.bot ? now + this.botDelay() : !p.online ? now + 800 : this.turnMs ? now + this.turnMs : null; }

  start(now) {
    const r = this.rules;
    this.say(`${r.N}×${r.N} field, ${r.pieces} shepherds each${r.breakOn ? ', one wall break each' : ''}.`);
    if (this.placeOrder.length) {
      this.phase = 'place';
      this.setTurn(this.placeOrder[0], now);
      this.say(`${this.players[this.turn].name} places first.`);
    } else {
      this.phase = 'play';
      this.setTurn(this.first, now);
      if (!L.canMove(this.S, this.turn)) this.advance(now);
    }
  }

  setTurn(s, now) { this.turn = s; this.actAt = this.dueFor(this.players[s], now); }

  place(id, cell, now) {
    const s = this.idx(id);
    if (s < 0) return 'You are watching';
    if (this.phase !== 'place') return 'Not the time to place shepherds';
    if (s !== this.turn) return 'Not your turn';
    const N = this.S.N;
    if (!Number.isInteger(cell) || cell < 0 || cell >= N * N) return 'Pick a square';
    if (this.S.pieces.some((p) => p.cell === cell)) return 'That square is taken';
    const p = this.S.pieces.find((x) => x.owner === s && x.cell < 0);
    p.cell = cell;
    this.lastMove = { seat: s, place: cell };
    this.say(`${this.players[s].name} places a shepherd on ${colName(N, cell)}.`);
    this.placeOrder.shift();
    if (this.placeOrder.length) { this.setTurn(this.placeOrder[0], now); return null; }
    this.phase = 'play';
    this.say('All shepherds are out. Start walling!');
    // The player who placed last waits: play starts with the next seat.
    this.setTurn((s + 1) % this.players.length, now);
    if (!L.canMove(this.S, this.turn)) this.advance(now);
    return null;
  }

  move(id, a, now) {
    const s = this.idx(id);
    if (s < 0) return 'You are watching';
    if (this.phase !== 'play') return 'Not the time to move';
    if (s !== this.turn) return 'Not your turn';
    if (!a || typeof a !== 'object') return 'Bad move';
    const act = { piece: Number(a.piece), to: Number(a.to), wall: String(a.wall || ''), brk: a.brk ? String(a.brk) : null };
    const err = L.check(this.S, s, act);
    if (err) return err;
    const from = this.S.pieces[act.piece].cell;
    const res = L.apply(this.S, s, act);
    this.S = res.S;
    this.moveNo++;
    this.lastMove = { seat: s, piece: act.piece, path: res.path, wall: res.wall, broke: res.broke };
    const N = this.S.N;
    const went = from === act.to ? `stays on ${colName(N, from)}` : `moves ${colName(N, from)} to ${colName(N, act.to)}`;
    this.say(`${this.players[s].name} ${res.broke ? 'breaks a wall, ' : ''}${went} and builds a wall.`);
    // Newly settled pastures.
    const before = this.pastures || new Set();
    const reg = L.regions(this.S);
    const now2 = new Set();
    for (const r of reg.list) if (r.owner >= 0) {
      const key = `${r.owner}:${r.cells.length}:${r.cells[0]}`;
      now2.add(key);
      if (!before.has(key)) this.say(`${this.players[r.owner].name} fences off a pasture of ${r.cells.length}.`);
    }
    this.pastures = now2;
    if (!L.contested(this.S, reg)) { this.finish('settled'); return null; }
    this.advance(now);
    return null;
  }

  // Next seat that has a legal move; if nobody has one, the game ends as it stands.
  advance(now) {
    const n = this.players.length;
    for (let k = 1; k <= n; k++) {
      const s = (this.turn + k) % n;
      if (L.canMove(this.S, s)) { this.setTurn(s, now); return; }
    }
    this.finish('stuck');
  }

  finish(reason) {
    this.phase = 'over';
    this.finished = true;
    this.turn = -1;
    this.actAt = null;
    this.endReason = reason;
    this.final = L.score(this.S, this.players.length, reason === 'stuck');
    this.winners = L.winners(this.final);
    const best = this.final[this.winners[0]];
    if (reason === 'stuck') this.say('Nobody can move any more; shepherds still sharing an area keep only their own square.');
    this.say(`${this.winners.map((i) => this.players[i].name).join(' & ')} ${this.winners.length > 1 ? 'tie' : 'wins'} with ${best.area} squares.`);
  }

  setOnline(id, online, now) {
    const s = this.idx(id);
    if (s < 0) return;
    this.players[s].online = online;
    if (s === this.turn && !this.finished) this.actAt = this.dueFor(this.players[s], now);
  }

  get deadline() { return this.finished ? null : this.actAt; }

  tick(now) {
    for (let guard = 0; guard < 300 && !this.finished; guard++) {
      const t = this.deadline;
      if (t == null || t > now) return;
      const s = this.turn, p = this.players[s];
      // Bots, and anyone whose time ran out, are played by the bot brain.
      if (this.phase === 'place') this.place(p.id, L.botPlace(this.S, s, this.players.length, this.rand), t);
      else this.move(p.id, L.botMove(this.S, s, this.players.length, this.rand), t);
    }
  }

  state(viewerId) {
    const n = this.players.length;
    const live = L.score(this.S, n);
    return {
      phase: this.phase,
      N: this.S.N,
      walls: [...this.S.walls].map(([k, seat]) => [...L.ends(k), seat]),
      pieces: this.S.pieces.map((p) => ({ owner: p.owner, cell: p.cell })),
      breakOn: this.S.breakOn,
      breaksUsed: this.S.breaksUsed,
      players: this.players.map((p, i) => ({ name: p.name, bot: p.bot, online: p.bot ? true : p.online, area: live[i].area, largest: live[i].largest })),
      turn: this.turn,
      actAt: this.actAt,
      me: this.idx(viewerId),
      placeLeft: this.placeOrder.length,
      rules: this.rules,
      options: this.o,
      moveNo: this.moveNo,
      lastMove: this.lastMove,
      log: this.log,
      final: this.final,
      winners: this.winners,
      endReason: this.endReason,
    };
  }
}

module.exports = { Drystone, OPTIONS, DEFAULTS, MAX_PLAYERS, resolve };
