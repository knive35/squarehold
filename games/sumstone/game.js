'use strict';
// Sumstone: a buzzer race over a stepped pyramid of ten carved stones.
// Every stone shows a sign and a number (×7, ÷3, +9 ...). Each round names a target.
// Buzz, then pick three different stones in order: the first gives only its number, the next
// two bring their sign and number. Hit the target with a set nobody has found yet: +1.
// A wrong, repeated or late answer: −1. With the count hidden, you can also buzz "Sealed"
// to say no sets are left: +2 if right (the round ends), −1 and benched for the round if not.

const L = require('./public/logic');

const OPTIONS = {
  rounds: [5, 8, 10, 12],
  roundSec: [60, 90, 120, 180],
  answerSec: [10, 15, 20],
  ops: ['all', 'nodiv'],
  order: ['rules', 'left'],
  answers: ['few', 'some', 'many'],
  clue: ['hidden', 'count'],
  kin: [false, true],
  bots: [0, 1, 2, 3, 4, 5],
  skill: ['novice', 'sharp', 'genius'],
};
const DEFAULTS = { rounds: 8, roundSec: 120, answerSec: 10, ops: 'all', order: 'rules', answers: 'some', clue: 'hidden', kin: false, bots: 0, skill: 'sharp' };
const MAX_PLAYERS = 6;
const BOT_NAMES = ['Scribe Ota', 'Tallykeeper', 'Old Abacus', 'Ninefold', 'Reckoner'];
const BANDS = { few: [1, 2], some: [3, 5], many: [6, 12] };
const SKILL = { novice: { think: 26000, slip: 0.2, seal: 0 }, sharp: { think: 14000, slip: 0.08, seal: 0.6 }, genius: { think: 7500, slip: 0.03, seal: 1 } };
const SCORE = { right: 1, wrong: -1, sealRight: 2, sealWrong: -1 };

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pick ten stones and a target whose number of sets falls in the band.
function makeRound(rand, o) {
  const ops = o.ops === 'nodiv' ? ['+', '-', '*'] : L.OPS;
  const [lo, hi] = BANDS[o.answers] || BANDS.some;
  for (let tries = 0; tries < 400; tries++) {
    const tiles = [];
    for (let i = 0; i < 10; i++) tiles.push({ op: ops[Math.floor(rand() * ops.length)], n: 1 + Math.floor(rand() * 9), kin: L.KINS[Math.floor(rand() * 3)] });
    if (new Set(tiles.map((t) => t.op)).size < ops.length) continue; // every sign shows up
    const sols = L.solutions(tiles, o);
    const fits = [...sols.entries()].filter(([t, s]) => t >= 1 && t <= 60 && s.length >= lo && s.length <= hi);
    if (!fits.length) continue;
    const [target, sets] = fits[Math.floor(rand() * fits.length)];
    return { tiles, target, sets };
  }
  throw new Error('could not build a round');
}

class Sumstone {
  constructor(humans, opts = {}) {
    const o = { ...DEFAULTS, ...opts };
    this.o = o;
    this.rand = mulberry32(o.seed ?? Math.floor(Math.random() * 2 ** 31));
    this.readyMs = o.readyMs ?? 3000;
    this.revealMs = o.revealMs ?? 9000;
    this.botMs = o.botMs ?? 1400; // how long a bot "says" its answer after buzzing
    const mk = (p) => ({ id: p.id, name: p.name, bot: !!p.bot, online: true, score: 0, right: 0, wrong: 0, seals: 0, benched: false, botAt: null });
    this.players = humans.slice(0, MAX_PLAYERS).map(mk);
    for (let b = 0; b < (o.bots || 0) && this.players.length < MAX_PLAYERS; b++) this.players.push(mk({ id: `bot${b}`, name: BOT_NAMES[b % BOT_NAMES.length], bot: true }));
    this.round = 0;
    this.phase = 'idle';
    this.phaseEnd = null;
    this.roundEnd = null;
    this.paused = null; // ms left on the round clock while someone answers
    this.holder = null; // { seat, kind: 'answer', until, botAt, botPick }
    this.found = [];
    this.event = null;
    this.log = [];
    this.finished = false;
    this.history = [];
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  say(text) { this.log.push({ round: this.round, text }); if (this.log.length > 150) this.log.shift(); }

  start(now) { this.startRound(now); }

  startRound(now) {
    this.round++;
    const r = makeRound(this.rand, this.o);
    this.tiles = r.tiles;
    this.target = r.target;
    this.sets = r.sets; // [{ key, order }]
    this.found = [];
    this.event = null;
    this.holder = null;
    this.paused = null;
    for (const p of this.players) p.benched = false;
    this.phase = 'ready';
    this.phaseEnd = now + this.readyMs;
    this.roundEnd = null;
    this.say(`Round ${this.round}: make ${this.target}.`);
  }

  beginPlay(now) {
    this.phase = 'play';
    this.phaseEnd = null;
    this.roundEnd = now + this.o.roundSec * 1000;
    this.planBots(now, true);
  }

  get left() { return this.sets.length - this.found.length; }
  get countMode() { return this.o.clue === 'count'; }

  // ---------- buzzing ----------
  buzz(id, msg, now) {
    const s = this.idx(id);
    if (s < 0) return 'You are watching this game';
    if (this.phase !== 'play') return 'Not now';
    if (this.holder) return `${this.players[this.holder.seat].name} buzzed first`;
    const p = this.players[s];
    if (p.benched) return 'You are benched for the rest of this round';
    const kind = msg.kind === 'seal' ? 'seal' : 'answer';
    if (kind === 'seal' && this.countMode) return 'Sealing is off: the count is shown';
    this.paused = this.roundEnd - now;
    this.roundEnd = null;
    if (kind === 'seal') return this.seal(s, now);
    this.holder = { seat: s, until: now + this.o.answerSec * 1000, botAt: null };
    this.say(`${p.name} buzzes.`);
    // Buzz and answer in one go when three stones were already picked.
    if (Array.isArray(msg.tiles) && msg.tiles.length === 3) return this.answer(id, { tiles: msg.tiles }, now);
    return null;
  }

  answer(id, msg, now) {
    const s = this.idx(id);
    if (!this.holder || this.holder.seat !== s || this.phase !== 'play') return 'Buzz first';
    const t = Array.isArray(msg.tiles) ? msg.tiles.map(Number) : [];
    if (t.length !== 3 || new Set(t).size !== 3 || t.some((x) => !Number.isInteger(x) || x < 0 || x > 9)) return 'Pick three different stones';
    const stones = t.map((i) => this.tiles[i]);
    const k = L.key(t);
    const sum = `${L.text(stones)}`;
    let kind;
    if (!L.hits(stones, this.target, this.o.order)) kind = 'wrong';
    else if (this.o.kin && !L.kinOk(stones)) kind = 'kin';
    else if (this.found.some((f) => f.key === k)) kind = 'dup';
    else kind = 'right';
    this.resolve(s, kind, { tiles: t, key: k, text: sum }, now);
    return null;
  }

  seal(s, now) {
    const p = this.players[s];
    p.seals++;
    if (this.left === 0) {
      this.addScore(s, SCORE.sealRight, 'sealRight');
      this.event = { kind: 'sealRight', seat: s, at: now };
      this.say(`${p.name} seals the pyramid: no sets left. +${SCORE.sealRight}`);
      this.endRound(now, 'sealed');
    } else {
      this.addScore(s, SCORE.sealWrong, 'sealWrong');
      p.benched = true;
      this.event = { kind: 'sealWrong', seat: s, at: now };
      this.say(`${p.name} seals too soon: ${this.left === 1 ? 'a set is' : 'sets are'} still hidden. ${SCORE.sealWrong}, benched this round.`);
      this.release(now);
    }
    return null;
  }

  addScore(s, d, kind) {
    const p = this.players[s];
    p.score += d;
    if (kind === 'right') p.right++;
    if (kind === 'wrong') p.wrong++;
  }

  resolve(s, kind, a, now) {
    const p = this.players[s];
    this.holder = null;
    if (kind === 'right') {
      this.addScore(s, SCORE.right, 'right');
      this.found.push({ key: a.key, order: a.tiles, seat: s, text: a.text });
      this.say(`${p.name}: ${a.text} = ${this.target}. +1`);
    } else {
      this.addScore(s, SCORE.wrong, 'wrong');
      const why = kind === 'timeout' ? 'ran out of time' : kind === 'dup' ? `${a.text} was already found` : kind === 'kin' ? `${a.text} mixes kins (two alike)` : `${a.text} makes ${this.valueText(a.tiles)}, not ${this.target}`;
      this.say(`${p.name}: ${why}. −1`);
    }
    this.event = { kind, seat: s, tiles: a.tiles || null, text: a.text || '', at: now };
    if (this.countMode && this.left === 0) return this.endRound(now, 'all');
    this.release(now);
  }

  valueText(t) {
    const v = L.value(t.map((i) => this.tiles[i]), this.o.order);
    return v.d === 1 ? String(v.n) : `${v.n}/${v.d}`;
  }

  release(now) {
    this.holder = null;
    if (this.paused != null) { this.roundEnd = now + this.paused; this.paused = null; }
    this.planBots(now, false);
  }

  endRound(now, why) {
    this.holder = null;
    this.paused = null;
    this.roundEnd = null;
    this.phase = 'reveal';
    this.phaseEnd = now + this.revealMs;
    this.endWhy = why;
    if (why === 'time') this.say(`Time. ${this.left ? `${this.left} set${this.left > 1 ? 's' : ''} went unfound.` : 'Every set was found.'}`);
    if (why === 'all') this.say('Every set is found.');
    this.history.push({ round: this.round, target: this.target, sets: this.sets.length, found: this.found.length });
    for (const p of this.players) p.botAt = null;
    if (this.round >= this.o.rounds) this.finish(now);
  }

  finish() {
    this.phase = 'over';
    this.phaseEnd = null;
    this.finished = true;
    const best = Math.max(...this.players.map((p) => p.score));
    this.winners = this.players.map((p, i) => i).filter((i) => this.players[i].score === best);
    this.standing = this.players.map((p, i) => i).sort((a, b) => this.players[b].score - this.players[a].score || this.players[b].right - this.players[a].right);
    this.say(this.winners.length > 1 ? `Shared win on ${best}: ${this.winners.map((i) => this.players[i].name).join(' & ')}.` : `${this.players[this.winners[0]].name} wins with ${best}.`);
  }

  setOnline(id, online) {
    const s = this.idx(id);
    if (s >= 0) this.players[s].online = online;
  }

  // ---------- clock ----------
  get deadline() {
    if (this.finished) return null;
    let t = Infinity;
    if (this.phaseEnd != null) t = Math.min(t, this.phaseEnd);
    if (this.roundEnd != null) t = Math.min(t, this.roundEnd);
    if (this.holder) t = Math.min(t, this.holder.botAt ?? this.holder.until);
    else if (this.phase === 'play') for (const p of this.players) if (p.botAt != null) t = Math.min(t, p.botAt);
    return t === Infinity ? null : t;
  }

  tick(now) {
    for (let guard = 0; guard < 200 && !this.finished; guard++) {
      const t = this.deadline;
      if (t == null || t > now) return;
      if (this.phase === 'ready') { this.beginPlay(t); continue; }
      if (this.phase === 'reveal') { this.startRound(t); continue; }
      if (this.holder) {
        const h = this.holder;
        if (h.botAt != null && h.botAt <= t) { this.answer(this.players[h.seat].id, { tiles: h.botPick }, t); continue; }
        this.resolve(h.seat, 'timeout', { tiles: null, text: '' }, t);
        continue;
      }
      if (this.roundEnd != null && this.roundEnd <= t) { this.endRound(t, 'time'); continue; }
      const s = this.players.findIndex((p) => p.botAt != null && p.botAt <= t);
      if (s >= 0) this.botGo(s, t);
    }
  }

  // ---------- bots ----------
  planBots(now, fresh) {
    const sk = SKILL[this.o.skill] || SKILL.sharp;
    for (const p of this.players) {
      if (!p.bot || p.benched || this.phase !== 'play') { p.botAt = null; continue; }
      // Fewer sets left = harder to spot one.
      const hard = 1 + 0.25 * this.found.length + (this.left === 0 ? 0.6 : 0);
      const wait = sk.think * hard * (0.55 + this.rand() * 0.9);
      const next = now + wait;
      p.botAt = fresh || p.botAt == null ? next : Math.max(p.botAt, now + 1500 + this.rand() * 1500);
    }
  }

  botGo(s, now) {
    const p = this.players[s];
    p.botAt = null;
    const sk = SKILL[this.o.skill] || SKILL.sharp;
    const open = this.sets.filter((x) => !this.found.some((f) => f.key === x.key));
    if (!open.length) {
      if (this.countMode) return;
      if (this.rand() < sk.seal) { this.buzz(p.id, { kind: 'seal' }, now); return; }
      p.botAt = null; // stays quiet
      return;
    }
    let pick = open[Math.floor(this.rand() * open.length)].order;
    if (this.rand() < sk.slip) {
      // A slip: a near-miss that doesn't make the target.
      for (let tries = 0; tries < 30; tries++) {
        const c = [0, 1, 2].map(() => Math.floor(this.rand() * 10));
        if (new Set(c).size === 3 && !L.hits(c.map((i) => this.tiles[i]), this.target, this.o.order)) { pick = c; break; }
      }
    }
    this.buzz(p.id, { kind: 'answer' }, now);
    if (this.holder && this.holder.seat === s) { this.holder.botAt = now + this.botMs; this.holder.botPick = pick; }
  }

  // ---------- view ----------
  state(id) {
    const me = this.idx(id);
    const showAll = this.phase === 'reveal' || this.phase === 'over';
    const hideTiles = this.phase === 'ready';
    return {
      round: this.round,
      rounds: this.o.rounds,
      phase: this.phase,
      me,
      options: { ...this.o, seed: undefined, botMs: undefined, revealMs: undefined, readyMs: undefined },
      tiles: hideTiles ? null : this.tiles,
      target: hideTiles ? null : this.target,
      phaseEnd: this.phaseEnd,
      roundEnd: this.roundEnd,
      paused: this.paused,
      holder: this.holder ? { seat: this.holder.seat, until: this.holder.until } : null,
      found: this.found,
      left: this.countMode || showAll ? this.left : null,
      total: this.countMode || showAll ? this.sets.length : null,
      missed: showAll ? this.sets.filter((x) => !this.found.some((f) => f.key === x.key)).map((x) => ({ key: x.key, order: x.order, text: L.text(x.order.map((i) => this.tiles[i])) })) : null,
      endWhy: showAll ? this.endWhy : null,
      event: this.event,
      players: this.players.map((p) => ({ name: p.name, bot: p.bot, online: p.online, score: p.score, right: p.right, wrong: p.wrong, benched: p.benched })),
      log: this.log.slice(-60),
      winners: this.winners || null,
      standing: this.standing || null,
      finished: this.finished,
    };
  }
}

module.exports = { Sumstone, OPTIONS, DEFAULTS, MAX_PLAYERS, SCORE, makeRound, mulberry32 };
