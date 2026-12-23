'use strict';
// Vaultword: a code-cracking race. Twenty-six cards (A to Z) each show a number, a shape and a
// colour. Exactly four fit every clue; their letters, in alphabetical order, are the code.
// The first to buzz has a few seconds to enter it. A wrong code shuts you out of that vault.
// Escape: whoever cracks a code is out safely, and the last player left is trapped.
// Race: every code is a point, first to the target wins.

const L = require('./public/logic');

const OPTIONS = {
  mode: ['escape', 'race'],
  target: [3, 5, 7],
  level: ['easy', 'normal', 'hard'],
  numbers: [26, 40],
  roundSec: [120, 180, 300, 0],
  answerSec: [10, 15, 20],
  wrong: ['lock', 'minus'],
  bots: [0, 1, 2, 3, 4, 5, 6, 7],
  skill: ['easy', 'normal', 'sharp'],
};
const DEFAULTS = { mode: 'escape', target: 3, level: 'normal', numbers: 26, roundSec: 300, answerSec: 10, wrong: 'lock', bots: 0, skill: 'normal' };
const MAX_PLAYERS = 8;
const MAX_UNSOLVED = 3; // vaults in a row nobody opens before an escape game stops
const AWAY_GRACE = 15000; // how long a dropped player can hold a vault open
const BOT_NAMES = ['Brass Betty', 'Mr. Tumbler', 'Safecracker Sal', 'Dial', 'Agent Quoin', 'Latchkey', 'Penny Bolt'];
// Seconds a bot takes to work a code out, and how often it gets it wrong.
const SKILL = { easy: { from: 110, to: 260, miss: 0.35 }, normal: { from: 70, to: 180, miss: 0.18 }, sharp: { from: 35, to: 100, miss: 0.06 } };
const LEVEL_TIME = { easy: 0.65, normal: 1, hard: 1.4 };

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Vaultword {
  constructor(humans, opts = {}) {
    const o = { ...DEFAULTS, ...opts };
    this.rand = mulberry32(o.seed ?? Math.floor(Math.random() * 2 ** 31));
    this.readyMs = o.readyMs ?? 4000;
    this.revealMs = o.revealMs ?? 25000;
    const mk = (p) => ({ id: p.id, name: p.name, bot: !!p.bot, online: true, points: 0, solved: 0, misses: 0, best: null, botAt: null });
    this.players = humans.slice(0, MAX_PLAYERS).map(mk);
    for (let b = 0; b < o.bots && this.players.length < MAX_PLAYERS; b++) this.players.push(mk({ id: `bot${b}`, name: BOT_NAMES[b], bot: true }));
    if (this.players.length < 3) o.mode = 'race'; // an escape needs a crowd
    this.o = o;
    this.solo = this.players.length === 1;
    this.maxRounds = this.solo ? o.target : o.target * 4;
    this.roundNo = 0;
    this.unsolved = 0; // in a row
    this.escaped = []; // seats, in the order they got out
    this.phase = 'idle';
    this.phaseEnd = null; // null while playing means no time limit
    this.round = null;
    this.result = null;
    this.log = [];
    this.finished = false;
    this.winners = null;
    this.standing = null;
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  say(text) { this.log.push({ round: this.roundNo, text }); if (this.log.length > 150) this.log.shift(); }
  active() { return this.players.map((_, i) => i).filter((s) => !this.escaped.includes(s)); }
  canPlay(s) { return !this.escaped.includes(s) && !this.round.out[s]; }
  letters(four) { return four.map((i) => L.LETTERS[i]).join(' '); }

  start(now) { this.newRound(now); }

  // ---------- rounds ----------
  newRound(now) {
    this.roundNo++;
    this.round = {
      ...L.makeRound({ level: this.o.level, maxNumber: this.o.numbers }, this.rand),
      out: {}, // seat -> 'wrong' | 'time' | 'pass'
      tries: [], // { seat, cards } wrong answers, shown to everyone
      answering: null,
      openedAt: null,
      paused: 0, // time spent on answers, which doesn't count against the vault clock
      leftMs: null,
      next: {},
    };
    this.awayAt = null;
    this.result = null;
    this.phase = 'ready';
    this.phaseEnd = now + this.readyMs;
  }

  open(now) {
    this.phase = 'play';
    this.round.openedAt = now;
    this.phaseEnd = this.o.roundSec ? now + this.o.roundSec * 1000 : null;
    const sk = SKILL[this.o.skill], f = LEVEL_TIME[this.o.level];
    for (const s of this.active()) {
      const p = this.players[s];
      if (p.bot) p.botAt = now + (sk.from + this.rand() * (sk.to - sk.from)) * f * 1000;
    }
    this.hurryBots(now);
  }

  // With no person still in the hunt, bots finish the vault quickly.
  hurryBots(now) {
    if (this.players.some((p, s) => !p.bot && p.online && this.canPlay(s))) return;
    const bots = this.active().filter((s) => this.players[s].bot && this.canPlay(s)).sort((a, b) => this.players[a].botAt - this.players[b].botAt);
    bots.forEach((s, k) => { this.players[s].botAt = Math.min(this.players[s].botAt, now + 3000 + k * 2500); });
  }

  buzz(id, now) {
    const s = this.idx(id);
    if (s < 0) return 'You are watching this game';
    if (this.escaped.includes(s)) return 'You already escaped';
    if (this.phase === 'answer') return `${this.players[this.round.answering].name} buzzed first`;
    if (this.phase !== 'play') return 'Not now';
    if (this.round.out[s]) return 'You are shut out of this vault';
    this.round.answering = s;
    this.round.leftMs = this.phaseEnd == null ? null : this.phaseEnd - now;
    this.round.buzzedAt = now;
    this.phase = 'answer';
    this.phaseEnd = now + this.o.answerSec * 1000;
    this.say(`${this.players[s].name} buzzes in.`);
    return null;
  }

  answer(id, msg, now) {
    const s = this.idx(id);
    if (this.phase !== 'answer' || this.round.answering !== s) return 'Buzz in first';
    const c = Array.isArray(msg.cards) ? msg.cards.slice(0, 5) : [];
    if (c.length !== 4 || new Set(c).size !== 4 || c.some((x) => !Number.isInteger(x) || x < 0 || x >= L.SIZE)) return 'A code is four different letters';
    c.sort((a, b) => a - b);
    if (c.every((x, i) => x === this.round.code[i])) this.solved(s, now);
    else {
      this.round.tries.push({ seat: s, cards: c });
      this.say(`${this.players[s].name} says ${this.letters(c)}: wrong.`);
      this.miss(s, 'wrong', now);
    }
    return null;
  }

  pass(id, now) {
    const s = this.idx(id);
    if (s < 0 || this.phase !== 'play') return 'Not now';
    if (!this.canPlay(s)) return 'You are not in this vault';
    this.round.out[s] = 'pass';
    this.say(`${this.players[s].name} gives up on this vault.`);
    this.checkOpen(now);
    return null;
  }

  miss(s, how, now) {
    const p = this.players[s];
    this.round.out[s] = how;
    p.misses++;
    p.botAt = null;
    if (this.o.wrong === 'minus' && this.o.mode === 'race') p.points--;
    // Back to the hunt; the answer took nothing off the vault clock.
    const spent = now - this.round.buzzedAt;
    this.round.paused += spent;
    for (const q of this.players) if (q.botAt != null) q.botAt = Math.max(q.botAt + spent, now + 1500);
    this.round.answering = null;
    this.phase = 'play';
    this.phaseEnd = this.round.leftMs == null ? null : now + Math.max(this.round.leftMs, 1000);
    this.checkOpen(now);
  }

  // Closes the vault once nobody can answer any more.
  checkOpen(now) {
    if (this.phase !== 'play') return;
    const inHunt = this.active().filter((s) => this.canPlay(s));
    const here = inHunt.filter((s) => this.players[s].online);
    if (!inHunt.length) this.close(now, 'shut');
    else if (!here.length) this.awayAt = this.awayAt ?? now + AWAY_GRACE;
    else { this.awayAt = null; this.hurryBots(now); }
  }

  solved(s, now) {
    const p = this.players[s];
    const ms = this.round.buzzedAt - this.round.openedAt - this.round.paused;
    p.solved++;
    p.points++;
    if (p.best == null || ms < p.best) p.best = ms;
    this.unsolved = 0;
    this.say(`${p.name} opens the vault: ${this.letters(this.round.code)}.`);
    if (this.o.mode === 'escape') {
      this.escaped.push(s);
      this.say(`${p.name} escapes${this.escaped.length === 1 ? ' first' : ''}.`);
    }
    this.reveal(now, { seat: s, ms, how: 'solved' });
  }

  close(now, how) {
    this.unsolved++;
    this.say(`${how === 'time' ? 'Time is up' : 'Nobody is left to answer'}. The code was ${this.letters(this.round.code)}.`);
    this.reveal(now, { seat: null, ms: null, how });
  }

  reveal(now, result) {
    const v = L.view(this.round.cards, this.round.code);
    this.result = { ...result, code: this.round.code, why: this.round.clues.map((q) => L.why(v, q)) };
    this.round.answering = null;
    this.awayAt = null;
    for (const p of this.players) p.botAt = null;
    this.phase = 'reveal';
    this.phaseEnd = now + this.revealMs;
    this.checkEnd();
  }

  // Everyone here has read the solution: move on early.
  next(id, now) {
    const s = this.idx(id);
    if (s < 0 || this.phase !== 'reveal') return 'Not now';
    this.round.next[s] = true;
    this.checkNext(now);
    return null;
  }
  checkNext(now) {
    const here = this.players.map((_, i) => i).filter((s) => !this.players[s].bot && this.players[s].online);
    if (this.phase === 'reveal' && here.length && here.every((s) => this.round.next[s])) this.newRound(now);
  }

  checkEnd() {
    const all = this.players.map((_, i) => i);
    if (this.o.mode === 'escape') {
      const left = this.active();
      if (left.length > 1 && this.unsolved < MAX_UNSOLVED) return;
      this.trapped = left;
      this.standing = [...this.escaped, ...left];
      this.winners = this.escaped.slice(0, 1);
      this.say(`${left.map((s) => this.players[s].name).join(' & ')} ${left.length > 1 ? 'are' : 'is'} trapped in the vault.`);
    } else {
      const best = Math.max(...this.players.map((p) => p.points));
      if (best < this.o.target && this.roundNo < this.maxRounds) return;
      this.standing = all.sort((a, b) => this.players[b].points - this.players[a].points || this.players[a].misses - this.players[b].misses);
      this.winners = this.standing.filter((s) => this.players[s].points === best);
      if (this.solo) this.say(`Practice over: ${this.players[0].solved} of ${this.roundNo} vaults opened.`);
      else this.say(`${this.winners.map((s) => this.players[s].name).join(' & ')} ${this.winners.length > 1 ? 'share the win' : 'wins'} on ${best}.`);
    }
    this.phase = 'over';
    this.phaseEnd = null;
    this.finished = true;
  }

  setOnline(id, online, now) {
    const s = this.idx(id);
    if (s < 0) return;
    this.players[s].online = online;
    if (this.finished) return;
    this.checkOpen(now);
    if (!online) this.checkNext(now);
  }

  // ---------- clock ----------
  get deadline() {
    if (this.finished) return null;
    let t = this.phaseEnd ?? Infinity;
    if (this.phase === 'play') {
      if (this.awayAt != null) t = Math.min(t, this.awayAt);
      for (const p of this.players) if (p.botAt != null) t = Math.min(t, p.botAt);
    }
    if (this.phase === 'answer' && this.round.botAnswerAt != null) t = Math.min(t, this.round.botAnswerAt);
    return t === Infinity ? null : t;
  }

  tick(now) {
    for (let guard = 0; guard < 200 && !this.finished; guard++) {
      const t = this.deadline;
      if (t == null || t > now) return;
      if (this.phase === 'ready') this.open(t);
      else if (this.phase === 'reveal') this.newRound(t);
      else if (this.phase === 'answer') {
        if (this.round.botAnswerAt === t) this.botAnswer(t);
        else {
          const s = this.round.answering;
          this.say(`${this.players[s].name} runs out of time.`);
          this.miss(s, 'time', t);
        }
      } else if (this.phase === 'play') {
        const s = this.players.findIndex((p) => p.botAt != null && p.botAt <= t);
        if (s >= 0) this.botBuzz(s, t);
        else this.close(t, this.phaseEnd === t ? 'time' : 'shut');
      }
    }
  }

  // ---------- bots ----------
  botBuzz(s, now) {
    this.players[s].botAt = null;
    if (this.buzz(this.players[s].id, now)) return;
    this.round.botAnswerAt = now + 2000 + this.rand() * 3000;
  }
  botAnswer(now) {
    this.round.botAnswerAt = null;
    const s = this.round.answering;
    let cards = this.round.code;
    if (this.rand() < SKILL[this.o.skill].miss) {
      const said = this.round.tries.map((x) => x.cards.join());
      const near = L.nearMisses(this.round.cards, this.round.clues).filter((m) => !said.includes(m.join()));
      if (near.length) cards = near[Math.floor(this.rand() * near.length)];
    }
    this.answer(this.players[s].id, { cards: cards.slice() }, now);
  }

  // ---------- view ----------
  // The code itself is only sent once the vault is open.
  state(id) {
    const r = this.round;
    const shown = r && this.phase !== 'ready';
    const { mode, target, level, numbers, roundSec, answerSec, wrong } = this.o;
    return {
      phase: this.phase,
      phaseEnd: this.phaseEnd,
      me: this.idx(id),
      roundNo: this.roundNo,
      maxRounds: this.maxRounds,
      solo: this.solo,
      options: { mode, target, level, numbers, roundSec, answerSec, wrong },
      cards: shown ? r.cards : null,
      clues: shown ? r.clues.map(L.text) : [],
      answering: r ? r.answering : null,
      leftMs: this.phase === 'answer' ? r.leftMs : null,
      out: r ? r.out : {},
      tries: r ? r.tries : [],
      next: r ? Object.keys(r.next).map(Number) : [],
      result: this.result,
      escaped: this.escaped,
      trapped: this.trapped || null,
      players: this.players.map(({ name, bot, online, points, solved, misses, best }) => ({ name, bot, online, points, solved, misses, best })),
      log: this.log.slice(-60),
      winners: this.winners,
      standing: this.standing,
      finished: this.finished,
    };
  }
}

module.exports = { Vaultword, OPTIONS, DEFAULTS, MAX_PLAYERS, AWAY_GRACE };
