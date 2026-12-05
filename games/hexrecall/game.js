'use strict';
// Hexrecall: memorize 19 numbers on a honeycomb, then find every straight line of
// three neighbouring cells that adds up to the target.

// Axial coordinates for a hexagon of radius 2 (rows of 3-4-5-4-3).
const CELLS = [];
for (let r = -2; r <= 2; r++) for (let q = -2; q <= 2; q++) {
  if (Math.abs(q + r) <= 2) CELLS.push({ q, r });
}
const LABELS = 'ABCDEFGHIJKLMNOPQRS'.split('');
const index = new Map(CELLS.map((c, i) => [`${c.q},${c.r}`, i]));
const DIRS = [[1, 0], [0, 1], [1, -1]];
const LINES = [];
CELLS.forEach(({ q, r }, i) => {
  for (const [dq, dr] of DIRS) {
    const b = index.get(`${q + dq},${r + dr}`), c = index.get(`${q + 2 * dq},${r + 2 * dr}`);
    if (b !== undefined && c !== undefined) LINES.push([i, b, c]);
  }
});
const lineKey = (cells) => [...cells].sort((a, b) => a - b).join('-');
const LINE_KEYS = new Set(LINES.map(lineKey));

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A board of numbers 1-9 and a target with between minAns and maxAns answers.
function makeRound(rand, minAns = 2, maxAns = 5) {
  for (;;) {
    const nums = CELLS.map(() => 1 + Math.floor(rand() * 9));
    const bySum = new Map();
    for (const l of LINES) {
      const s = l.reduce((t, i) => t + nums[i], 0);
      if (!bySum.has(s)) bySum.set(s, []);
      bySum.get(s).push(l);
    }
    const ok = [...bySum.entries()].filter(([, ls]) => ls.length >= minAns && ls.length <= maxAns);
    if (!ok.length) continue;
    const [target, answers] = ok[Math.floor(rand() * ok.length)];
    return { nums, target, answers: answers.map(lineKey) };
  }
}

class Hexrecall {
  constructor(players, { rounds = 5, memorizeSec = 30, buzzSec = 10, idleSec = 60, revealSec = 6, seed } = {}) {
    this.players = players.map((p) => ({ id: p.id, name: p.name, score: 0 }));
    this.rounds = rounds;
    this.ms = { memorize: memorizeSec * 1000, buzz: buzzSec * 1000, idle: idleSec * 1000, reveal: revealSec * 1000 };
    this.rand = mulberry32(seed ?? Math.floor(Math.random() * 2 ** 31));
    this.round = 0;
    this.finished = false;
    this.feed = []; // recent declarations, newest last
  }

  player(id) { return this.players.find((p) => p.id === id); }

  // Start the next round, or finish the game.
  next(now) {
    if (this.round >= this.rounds) { this.finished = true; this.phase = 'over'; this.endsAt = null; return; }
    this.round++;
    Object.assign(this, makeRound(this.rand));
    this.found = [];      // { key, by }
    this.buzz = null;     // { id, endsAt }
    this.phase = 'memorize';
    this.endsAt = now + this.ms.memorize;
  }

  start(now) { this.next(now); }

  // Advance any phase whose timer has run out. Returns true if state changed.
  tick(now) {
    if (this.buzz && now >= this.buzz.endsAt) { this.declare(this.buzz.id, null, now); return true; }
    if (this.finished || this.endsAt === null || now < this.endsAt) return false;
    if (this.phase === 'memorize') { this.phase = 'recall'; this.endsAt = now + this.ms.idle; return true; }
    if (this.phase === 'recall') {
      if (this.buzz) return false; // wait for the buzzer to resolve
      this.toReveal(now); return true;
    }
    if (this.phase === 'reveal') { this.next(now); return true; }
    return false;
  }

  toReveal(now) { this.phase = 'reveal'; this.buzz = null; this.endsAt = now + this.ms.reveal; }

  // Next moment the server should call tick().
  wakeAt() {
    const t = [this.endsAt, this.buzz && this.buzz.endsAt].filter((x) => x != null);
    return t.length ? Math.min(...t) : null;
  }

  pressBuzzer(id, now) {
    if (this.phase !== 'recall') return 'Not now';
    if (!this.player(id)) return 'You are not playing';
    if (this.buzz) return `${this.player(this.buzz.id).name} has the buzzer`;
    this.buzz = { id, endsAt: now + this.ms.buzz };
    return null;
  }

  // cells: three cell indexes, or null for a timeout.
  declare(id, cells, now) {
    if (this.phase !== 'recall' || !this.buzz || this.buzz.id !== id) return 'You need the buzzer first';
    const p = this.player(id);
    let result, key = null;
    if (!Array.isArray(cells) || cells.length !== 3 || new Set(cells).size !== 3 ||
        !cells.every((c) => Number.isInteger(c) && c >= 0 && c < CELLS.length)) {
      result = cells === null ? 'timeout' : 'invalid';
    } else {
      key = lineKey(cells);
      if (!LINE_KEYS.has(key)) result = 'not a line';
      else if (this.found.some((f) => f.key === key)) result = 'already found';
      else if (!this.answers.includes(key)) result = 'wrong sum';
      else result = 'correct';
    }
    const ok = result === 'correct';
    p.score += ok ? 1 : -1;
    if (ok) this.found.push({ key, by: id });
    this.feed.push({ name: p.name, letters: key ? key.split('-').map((i) => LABELS[i]).join('') : '', ok, result, at: now });
    this.feed = this.feed.slice(-8);
    this.buzz = null;
    if (this.found.length === this.answers.length) this.toReveal(now);
    else this.endsAt = now + this.ms.idle; // idle clock restarts after every declaration
    return null;
  }

  state() {
    const hide = this.phase === 'recall';
    return {
      round: this.round,
      rounds: this.rounds,
      phase: this.phase,
      endsAt: this.endsAt,
      target: this.phase === 'memorize' ? null : this.target,
      nums: hide ? null : this.nums,
      totalAnswers: this.answers ? this.answers.length : 0,
      found: (this.found || []).map((f) => ({ cells: f.key.split('-').map(Number), by: this.player(f.by)?.name })),
      missed: this.phase === 'reveal' ? this.answers.filter((k) => !this.found.some((f) => f.key === k)).map((k) => k.split('-').map(Number)) : [],
      buzz: this.buzz ? { name: this.player(this.buzz.id).name, endsAt: this.buzz.endsAt, idx: this.players.findIndex((p) => p.id === this.buzz.id) } : null,
      scores: this.players.map((p) => ({ name: p.name, score: p.score })),
      feed: this.feed,
      finished: this.finished,
    };
  }
}

module.exports = { Hexrecall, CELLS, LINES, LABELS, makeRound, lineKey, mulberry32 };
