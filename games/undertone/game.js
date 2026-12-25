'use strict';
// Undertone: a hidden word game. Each round everyone takes one turn as the sender, who holds a
// hidden word and sends other words as signals. Each signal shows how close in meaning it is.
// A signal of 95% or more ends the sending; then everyone else tunes in with one guess.
// A right guess is worth 1. If nobody gets it, the sender scores 1, 2, then 3, over three stages.

const W = require('./words');

const OPTIONS = {
  rounds: [1, 2, 3],
  deal: ['everyday', 'mixed', 'tricky', 'own'],
  signals: [3, 5, 10],
  clear: [90, 95, 98],
  fallback: ['closest', 'none'],
  spares: [0, 1, 2, 3],
  prepSec: [45, 90, 180, 300],
  sendSec: [60, 120, 300, 900],
  guessSec: [30, 60, 120, 300],
  finale: ['double', 'same'],
  missed: ['hide', 'show'],
  bots: [0, 1, 2, 3, 4, 5, 6, 7],
  skill: ['easy', 'normal', 'sharp'],
};
const DEFAULTS = { rounds: 2, deal: 'mixed', signals: 10, clear: 95, fallback: 'closest', spares: 2, prepSec: 90, sendSec: 120, guessSec: 60, finale: 'double', missed: 'hide', bots: 0, skill: 'normal' };
const MAX_PLAYERS = 8;
const HAND = 5;
const STAGES = 3;
const AWAY_GRACE = 15000; // how long a sender who dropped out can hold things up
const BOT_NAMES = ['Static Stan', 'Dot Dash', 'Marconi Mo', 'Wavelength', 'Tuner Tess', 'Sir Hiss', 'Echo'];
// How blurred a bot's sense of a signal's strength is, in points, and how close to its best idea
// it stays when it writes a guess.
const SKILL = { easy: { blur: 30, drift: 1.6 }, normal: { blur: 20, drift: 1 }, sharp: { blur: 12, drift: 0.6 } };

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Undertone {
  constructor(humans, opts = {}) {
    const o = { ...DEFAULTS, ...opts };
    this.o = o;
    this.rand = mulberry32(o.seed ?? Math.floor(Math.random() * 2 ** 31));
    this.revealMs = o.revealMs ?? 9000; // between stages
    this.unveilMs = o.unveilMs ?? 20000; // once the word is out
    const mk = (p) => ({ id: p.id, name: p.name, bot: !!p.bot, online: true, points: 0, hits: 0, held: 0, spares: o.spares, hand: [], used: [], word: null, ready: false });
    this.players = humans.slice(0, MAX_PLAYERS).map(mk);
    for (let b = 0; b < o.bots && this.players.length < MAX_PLAYERS; b++) this.players.push(mk({ id: `bot${b}`, name: BOT_NAMES[b], bot: true }));
    const pool = this.pool();
    this.shuffle(pool);
    if (o.deal !== 'own') this.players.forEach((p, i) => { p.hand = pool.slice(i * HAND, (i + 1) * HAND); });
    this.spareWords = pool.slice(this.players.length * HAND); // for bots, and for anyone who never picks
    this.roundNo = 0;
    this.order = [];
    this.turn = null;
    this.phase = 'idle';
    this.phaseEnd = null;
    this.awayAt = null;
    this.history = [];
    this.log = [];
    this.finished = false;
    this.winners = null;
    this.standing = null;
  }

  pool() {
    const { deal } = this.o;
    return deal === 'everyday' ? W.everyday.slice() : deal === 'tricky' ? W.tricky.slice() : [...W.everyday, ...W.tricky];
  }
  shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  idx(id) { return this.players.findIndex((p) => p.id === id); }
  say(text) { this.log.push({ round: this.roundNo, text }); if (this.log.length > 200) this.log.shift(); }
  get worth() { return this.o.finale === 'double' && this.o.rounds > 1 && this.roundNo === this.o.rounds ? 2 : 1; }

  start(now) { this.newRound(now); }

  // ---------- choosing words ----------
  newRound(now) {
    this.roundNo++;
    this.order = this.shuffle(this.players.map((_, i) => i));
    this.turnNo = -1;
    this.turn = null;
    this.phase = 'prep';
    this.phaseEnd = now + this.o.prepSec * 1000;
    for (const p of this.players) { p.word = null; p.ready = false; }
    this.say(`Round ${this.roundNo}: everyone picks a hidden word.${this.worth === 2 ? ' Points count double.' : ''}`);
    for (const p of this.players) if (p.bot) { p.word = this.anyWord(p); p.ready = true; }
    this.checkReady(now);
  }
  anyWord(p) {
    const left = p.hand.filter((w) => !p.used.includes(w));
    return left.length ? left[Math.floor(this.rand() * left.length)] : this.spareWords.pop();
  }

  pick(id, msg) {
    const p = this.players[this.idx(id)];
    if (!p || this.phase !== 'prep') return 'Not now';
    if (p.ready) return 'You are already set';
    const w = this.read(msg.word);
    if (w.error) return w.error;
    if (p.used.includes(w.i)) return 'You have already used that word';
    if (this.o.deal === 'own') {
      if (this.history.some((h) => h.word === w.i)) return 'That word has already come up';
    } else if (!p.hand.includes(w.i)) return 'Pick one of your own words';
    p.word = w.i;
    return null;
  }
  ready(id, now) {
    const p = this.players[this.idx(id)];
    if (!p || this.phase !== 'prep') return 'Not now';
    if (p.word == null) return 'Pick a word first';
    p.ready = true;
    this.checkReady(now);
    return null;
  }
  checkReady(now) {
    if (this.phase !== 'prep') return;
    const here = this.players.filter((p) => !p.bot && p.online);
    if (here.length && here.every((p) => p.ready)) this.beginTurns(now);
  }
  // Private: how strong a signal would be for one of your words.
  test(id, msg) {
    const p = this.players[this.idx(id)];
    if (!p || this.phase !== 'prep') return { error: 'Not now' };
    const h = this.read(msg.word), c = this.read(msg.signal);
    if (h.error || c.error) return { error: h.error || c.error };
    if (this.o.deal !== 'own' && !p.hand.includes(h.i)) return { error: 'Test one of your own words' };
    const pct = W.measure(h.i, c.i);
    return { word: W.words[h.i], signal: W.words[c.i], pct };
  }
  read(text) {
    const i = W.find(text);
    if (i >= 0) return { i };
    const near = W.suggest(text);
    const shown = String(text || '').trim().slice(0, 24);
    if (!shown) return { error: 'Type a word' };
    return { error: `"${shown}" is not in the word list.${near ? ` Did you mean "${near}"?` : ' Try a single common noun.'}` };
  }

  beginTurns(now) {
    for (const p of this.players) {
      if (p.word == null) p.word = this.anyWord(p);
      p.used.push(p.word);
    }
    this.nextTurn(now);
  }

  // ---------- sending ----------
  nextTurn(now) {
    this.turnNo++;
    if (this.turnNo >= this.order.length) {
      if (this.roundNo >= this.o.rounds) return this.finish();
      return this.newRound(now);
    }
    const sender = this.order[this.turnNo];
    this.turn = { sender, word: this.players[sender].word, stage: 0, signals: [], guesses: {}, tried: [], spared: {}, solvedBy: [], next: {} };
    this.say(`${this.players[sender].name} is the sender.`);
    this.nextStage(now);
  }
  nextStage(now) {
    const t = this.turn;
    t.stage++;
    t.guesses = {};
    t.next = {};
    this.phase = 'send';
    this.phaseEnd = now + this.o.sendSec * 1000;
    const p = this.players[t.sender];
    this.awayAt = p.bot || p.online ? null : now + AWAY_GRACE;
    if (p.bot) this.planSignals(now);
  }
  sentNow() { return this.turn.signals.filter((s) => s.stage === this.turn.stage); }

  signal(id, msg, now) {
    const t = this.turn;
    if (this.phase !== 'send') return 'Not now';
    if (this.idx(id) !== t.sender) return 'Only the sender can send signals';
    const w = this.read(msg.word);
    if (w.error) return w.error;
    if (t.signals.some((s) => s.word === w.i)) return 'You have already sent that word';
    const pct = W.measure(t.word, w.i);
    if (pct == null) return w.i === t.word ? 'That is the hidden word!' : `"${W.words[w.i]}" is too much like the hidden word itself`;
    this.send(w.i, pct, false, now);
    return null;
  }
  send(word, pct, auto, now) {
    const t = this.turn;
    t.signals.push({ word, pct, auto, stage: t.stage });
    this.say(auto ? `The closest word comes through by itself: ${W.words[word]}, ${pct}%.` : `${this.players[t.sender].name} sends ${W.words[word]}: ${pct}%.`);
    if (auto) return;
    if (pct >= this.o.clear) this.openGuesses(now);
    else if (this.sentNow().length >= this.o.signals) this.endSending(now);
  }
  done(id, now) {
    if (this.phase !== 'send' || this.idx(id) !== this.turn.sender) return 'Not now';
    this.endSending(now);
    return null;
  }
  // No clear signal this stage: the closest word nobody has heard yet is given away.
  endSending(now) {
    const t = this.turn;
    if (this.o.fallback === 'closest' || !this.sentNow().length) {
      const r = W.row(t.word);
      const w = r.order.find((i) => !t.signals.some((s) => s.word === i));
      this.send(w, W.strength(r.rank[w]), true, now);
    }
    this.openGuesses(now);
  }

  // ---------- guessing ----------
  openGuesses(now) {
    this.phase = 'guess';
    this.phaseEnd = now + this.o.guessSec * 1000;
    this.awayAt = null;
    this.turn.botAt = {};
    this.players.forEach((p, s) => { if (p.bot && s !== this.turn.sender) this.turn.botAt[s] = now + 3000 + this.rand() * 9000; });
  }
  guess(id, msg, now) {
    const s = this.idx(id), t = this.turn;
    if (s < 0) return 'You are watching this game';
    if (this.phase !== 'guess') return 'Not now';
    if (s === t.sender) return 'It is your own word';
    if (t.guesses[s]) return 'Your guess is locked in';
    const list = (Array.isArray(msg.words) ? msg.words : []).slice(0, 2).filter((w) => String(w || '').trim());
    if (list.length === 2 && (!this.players[s].spares || t.spared[s])) return 'No extra guess left for this word';
    const out = [];
    for (const text of list) {
      const w = this.read(text);
      if (w.error) return w.error;
      if (t.signals.some((x) => x.word === w.i)) return `"${W.words[w.i]}" was a signal, so it can't be the word`;
      if (t.tried.some((x) => x.word === w.i)) return `"${W.words[w.i]}" has already been tried`;
      if (!out.includes(w.i)) out.push(w.i);
    }
    if (out.length === 2) { this.players[s].spares--; t.spared[s] = true; }
    t.guesses[s] = out;
    this.checkGuesses(now);
    return null;
  }
  checkGuesses(now) {
    const t = this.turn;
    if (this.phase !== 'guess' || !Object.keys(t.guesses).length) return;
    if (this.players.every((p, s) => s === t.sender || t.guesses[s] || (!p.bot && !p.online))) this.reveal(now);
  }

  reveal(now) {
    const t = this.turn, k = this.worth;
    const sender = this.players[t.sender];
    t.shown = this.players.map((_, s) => s).filter((s) => s !== t.sender).map((s) => {
      const words = t.guesses[s] || [];
      return { seat: s, right: words.includes(t.word), words: words.map((w) => ({ word: w, pct: w === t.word ? 100 : W.measure(t.word, w) })) };
    });
    t.solvedBy = t.shown.filter((g) => g.right).map((g) => g.seat);
    for (const g of t.shown) for (const w of g.words) if (w.word !== t.word) t.tried.push({ seat: g.seat, stage: t.stage, ...w });
    if (t.solvedBy.length) {
      for (const s of t.solvedBy) { this.players[s].points += k; this.players[s].hits++; }
      t.gain = 0;
      this.say(`${t.solvedBy.map((s) => this.players[s].name).join(', ')} got it: ${W.words[t.word]}.`);
    } else {
      t.gain = t.stage * k;
      sender.points += t.gain;
      sender.held++;
      this.say(`Nobody got it. ${sender.name} scores ${t.gain}.`);
    }
    t.over = t.solvedBy.length > 0 || t.stage === STAGES;
    if (t.over) {
      if (!t.solvedBy.length) this.say(`The word was ${W.words[t.word]}.`);
      t.near = [...W.row(t.word).order.slice(0, 10)];
      this.history.push({ round: this.roundNo, sender: t.sender, word: t.word, stage: t.stage, solvedBy: t.solvedBy });
    }
    this.phase = 'reveal';
    this.phaseEnd = now + (t.over ? this.unveilMs : this.revealMs);
  }
  next(id, now) {
    const s = this.idx(id);
    if (s < 0 || this.phase !== 'reveal') return 'Not now';
    this.turn.next[s] = true;
    this.checkNext(now);
    return null;
  }
  checkNext(now) {
    if (this.phase !== 'reveal') return;
    const here = this.players.map((_, i) => i).filter((s) => !this.players[s].bot && this.players[s].online);
    if (here.length && here.every((s) => this.turn.next[s])) this.moveOn(now);
  }
  moveOn(now) { if (this.turn.over) this.nextTurn(now); else this.nextStage(now); }

  finish() {
    const P = this.players;
    const by = (a, b) => P[b].points - P[a].points || P[b].hits - P[a].hits;
    this.standing = P.map((_, i) => i).sort(by);
    this.winners = this.standing.filter((s) => by(s, this.standing[0]) === 0);
    this.say(`${this.winners.map((s) => P[s].name).join(' & ')} ${this.winners.length > 1 ? 'share the win' : 'wins'} with ${P[this.winners[0]].points}.`);
    this.phase = 'over';
    this.phaseEnd = null;
    this.finished = true;
  }

  setOnline(id, online, now) {
    const s = this.idx(id);
    if (s < 0) return;
    this.players[s].online = online;
    if (this.finished) return;
    if (this.phase === 'send' && s === this.turn.sender) this.awayAt = online ? null : now + AWAY_GRACE;
    if (!online) { this.checkReady(now); this.checkGuesses(now); this.checkNext(now); }
  }

  // ---------- clock ----------
  get deadline() {
    if (this.finished) return null;
    let at = this.phaseEnd ?? Infinity;
    if (this.phase === 'send') at = Math.min(at, this.awayAt ?? Infinity, this.turn.sendAt ?? Infinity);
    if (this.phase === 'guess') for (const s of Object.keys(this.turn.botAt)) at = Math.min(at, this.turn.botAt[s]);
    return at === Infinity ? null : at;
  }
  tick(now) {
    for (let guard = 0; guard < 300 && !this.finished; guard++) {
      const at = this.deadline;
      if (at == null || at > now) return;
      const t = this.turn;
      if (this.phase === 'prep') this.beginTurns(at);
      else if (this.phase === 'reveal') this.moveOn(at);
      else if (this.phase === 'send') {
        if (t.sendAt === at) this.botSignal(at);
        else this.endSending(at);
      } else if (this.phase === 'guess') {
        const s = Object.keys(t.botAt).find((k) => t.botAt[k] === at);
        if (s != null) { delete t.botAt[s]; this.botGuess(Number(s), at); } else this.reveal(at);
      }
    }
  }

  // ---------- bots ----------
  // A bot looks for a clear signal that sounds like it is about something else: one the hidden
  // word is close to, but which has plenty of nearer words of its own.
  planSignals(now) {
    const t = this.turn, { skill, clear, signals } = this.o;
    const r = W.row(t.word);
    const heard = (i) => t.signals.some((s) => s.word === i);
    const strong = [...r.order.slice(0, 40)].filter((i) => !heard(i) && W.strength(r.rank[i]) >= clear);
    const plan = [];
    // Weaker bots warm up with a word or two that are only loosely related.
    const loose = skill === 'sharp' ? 0 : skill === 'normal' ? Math.floor(this.rand() * 2) : 1 + Math.floor(this.rand() * 2);
    for (let k = 0; k < Math.min(loose, signals - 1); k++) {
      const i = r.order[30 + Math.floor(this.rand() * 270)];
      if (!heard(i) && !plan.includes(i)) plan.push(i);
    }
    if (strong.length) {
      const sly = strong.map((i) => [i, W.estimate(i, t.word)]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
      const upto = skill === 'sharp' ? 2 : skill === 'normal' ? 5 : sly.length;
      plan.push(sly[Math.floor(this.rand() * Math.min(upto, sly.length))]);
    }
    t.plan = plan;
    t.sendAt = now + 2500 + this.rand() * 2500;
  }
  botSignal(now) {
    const t = this.turn;
    t.sendAt = null;
    const w = t.plan.shift();
    if (w == null) return this.endSending(now);
    this.send(w, W.measure(t.word, w), false, now);
    if (this.phase === 'send') t.sendAt = now + 3000 + this.rand() * 3000;
  }
  // Scores every word the game might deal against the signals, through a blur.
  botGuess(s, now) {
    const t = this.turn, sk = SKILL[this.o.skill];
    const seen = new Set([...t.signals.map((x) => x.word), ...t.tried.map((x) => x.word), ...this.history.map((h) => h.word), ...this.players[s].hand, this.players[s].word]);
    let best = null, top = -Infinity;
    for (const c of this.pool()) {
      if (seen.has(c)) continue;
      let score = -sk.drift * Math.log(-Math.log(this.rand() || 1e-9));
      for (const x of t.signals) score -= ((W.estimate(c, x.word) - x.pct) / sk.blur) ** 2 / 2;
      if (score > top) { top = score; best = c; }
    }
    this.guess(this.players[s].id, { words: best == null ? [] : [W.words[best]] }, now);
  }

  // ---------- view ----------
  // The hidden word goes only to its sender until the turn is over, and guesses to nobody else
  // until they are revealed together.
  state(id) {
    const me = this.idx(id), t = this.turn, mine = this.players[me];
    const word = (i) => W.words[i];
    const o = this.o;
    let turn = null;
    if (t && this.phase !== 'prep') {
      const shown = this.phase === 'reveal' || this.phase === 'over';
      const pct = (w) => (o.missed === 'show' || t.over || w.word === t.word ? w.pct : null);
      turn = {
        sender: t.sender,
        no: this.turnNo + 1,
        stage: t.stage,
        word: me === t.sender || t.over ? word(t.word) : null,
        signals: t.signals.map((s) => ({ ...s, word: word(s.word) })),
        left: Math.max(0, o.signals - this.sentNow().length),
        locked: Object.keys(t.guesses).map(Number),
        myGuess: t.guesses[me] ? t.guesses[me].map(word) : null,
        spared: !!t.spared[me],
        tried: t.tried.map((x) => ({ seat: x.seat, stage: x.stage, word: word(x.word), pct: pct(x) })),
        guesses: shown ? t.shown.map((g) => ({ seat: g.seat, right: g.right, words: g.words.map((w) => ({ word: word(w.word), pct: pct(w) })) })) : null,
        solvedBy: shown ? t.solvedBy : [],
        gain: shown ? t.gain : 0,
        over: shown && t.over,
        near: shown && t.over ? t.near.map(word) : null,
        next: Object.keys(t.next).map(Number),
      };
    }
    const { rounds, deal, signals, clear, fallback, spares, missed, finale } = o;
    return {
      phase: this.phase,
      phaseEnd: this.phaseEnd,
      me,
      roundNo: this.roundNo,
      worth: this.worth,
      order: this.order,
      options: { rounds, deal, signals, clear, fallback, spares, missed, finale },
      hand: mine ? mine.hand.map((i) => ({ word: word(i), used: mine.used.includes(i) })) : [],
      myWord: mine && mine.word != null ? word(mine.word) : null,
      turn,
      players: this.players.map(({ name, bot, online, points, hits, held, spares: left, ready }) => ({ name, bot, online, points, hits, held, spares: left, ready })),
      history: this.history.map((h) => ({ ...h, word: word(h.word) })),
      log: this.log.slice(-60),
      winners: this.winners,
      standing: this.standing,
      finished: this.finished,
    };
  }
}

module.exports = { Undertone, OPTIONS, DEFAULTS, MAX_PLAYERS, HAND, STAGES, AWAY_GRACE };
