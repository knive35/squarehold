'use strict';
// Called Shot: hold'em with numbered cards and called shots.
// Deck: the numbers 1 to 10, four of each (no suits). Two private cards each, four shared.
// Two betting rounds with no checking, capped at the smallest stack so there are never
// side pots. Before the showdown, each player may call a shot: name one hand (a type and
// its top number). Any hand that matches a called shot counts for nothing.

const OPTIONS = {
  startChips: [24, 40, 60, 100],
  goal: ['escape', 'last'],
  ante: ['flat', 'rising'],
  shots: ['open', 'sealed'],
  turnSec: [20, 30, 60, 0],
  maxHands: [0, 15, 30],
  bots: [0, 1, 2, 3, 4, 5],
};
const DEFAULTS = { startChips: 60, goal: 'escape', ante: 'flat', shots: 'open', turnSec: 30, maxHands: 0, bots: 0 };
const MAX_PLAYERS = 6;
const BOT_NAMES = ['Wren', 'Doc Holt', 'Marigold', 'Cass', 'Bishop'];
const BOT_STYLES = ['careful', 'bold', 'sly'];

// Hand types, weakest first. `min` is the smallest top number the type can have.
const TYPES = [
  { id: 'high', name: 'High card', min: 1 },
  { id: 'pair', name: 'Pair', min: 1 },
  { id: 'twopair', name: 'Two pair', min: 2 },
  { id: 'trips', name: 'Three of a kind', min: 1 },
  { id: 'straight', name: 'Straight', min: 5 },
  { id: 'fullhouse', name: 'Full house', min: 1 },
  { id: 'quads', name: 'Four of a kind', min: 1 },
];
const CAT = Object.fromEntries(TYPES.map((t, i) => [t.id, i]));

function label(type, n) {
  const s = n === 6 ? '6es' : `${n}s`;
  switch (type) {
    case 'high': return `${n} high`;
    case 'pair': return `Pair of ${s}`;
    case 'twopair': return `Two pair, ${s} up`;
    case 'trips': return `Three ${s}`;
    case 'straight': return `Straight to ${n}`;
    case 'fullhouse': return `Full house, ${s} full`;
    case 'quads': return `Four ${s}`;
    default: return '?';
  }
}
const validShot = (s) => s && CAT[s.type] != null && Number.isInteger(s.num) && s.num >= TYPES[CAT[s.type]].min && s.num <= 10;

// Best named hand in five cards: { type, key } where key is [category, ...the hand's numbers].
function five(cards) {
  const c = [...cards].sort((a, b) => b - a);
  const count = {};
  for (const x of c) count[x] = (count[x] || 0) + 1;
  const groups = Object.entries(count).map(([v, k]) => [Number(v), k]).sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  if (groups[0][1] === 4) return { type: 'quads', key: [CAT.quads, groups[0][0]] };
  if (groups[0][1] === 3 && groups[1][1] === 2) return { type: 'fullhouse', key: [CAT.fullhouse, groups[0][0], groups[1][0]] };
  if (groups.length === 5 && c[0] - c[4] === 4) return { type: 'straight', key: [CAT.straight, c[0]] };
  if (groups[0][1] === 3) return { type: 'trips', key: [CAT.trips, groups[0][0]] };
  if (groups[0][1] === 2 && groups[1][1] === 2) return { type: 'twopair', key: [CAT.twopair, groups[0][0], groups[1][0]] };
  if (groups[0][1] === 2) return { type: 'pair', key: [CAT.pair, groups[0][0]] };
  return { type: 'high', key: [CAT.high, c[0]] };
}
const cmpKey = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? -1) - (b[i] ?? -1); if (d) return d; } return 0; };

// A player's hand: the best five of their two private cards and the four shared ones.
// Ties on the hand's numbers go to the higher private card, then the other private card.
function evaluate(priv, board) {
  const all = [...priv, ...board];
  let best = null;
  if (all.length <= 5) best = five(all);
  else {
    for (let skip = 0; skip < all.length; skip++) {
      const h = five(all.filter((_, i) => i !== skip));
      if (!best || cmpKey(h.key, best.key) > 0) best = h;
    }
  }
  const hi = Math.max(...priv), lo = Math.min(...priv);
  return { type: best.type, num: best.key[1], key: best.key, full: [...best.key, 100, hi, lo], label: label(best.type, best.key[1]) };
}
const shotHits = (hand, shots) => shots.some((s) => s && s.type === hand.type && s.num === hand.num);

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class CalledShot {
  constructor(humans, opts = {}) {
    const o = { ...DEFAULTS, ...opts };
    this.o = o;
    this.rand = mulberry32(o.seed ?? Math.floor(Math.random() * 2 ** 31));
    this.turnMs = o.turnSec * 1000;
    this.botMs = o.botMs ?? [700, 1700];
    this.resultMs = (o.resultSec ?? 9) * 1000;
    const mk = (p) => ({ id: p.id, name: p.name, bot: p.bot || null, online: true, chips: o.startChips, status: 'in', place: null, cards: [], inHand: false, folded: false, put: 0, bet: 0, acted: false, shot: null, actAt: null });
    this.players = humans.slice(0, MAX_PLAYERS).map(mk);
    for (let b = 0; b < (o.bots || 0) && this.players.length < MAX_PLAYERS; b++) {
      this.players.push(mk({ id: `bot${b}`, name: BOT_NAMES[b % BOT_NAMES.length], bot: BOT_STYLES[Math.floor(this.rand() * BOT_STYLES.length)] }));
    }
    const n = this.players.length;
    this.total = n * o.startChips;
    // Escape line: with n players, n-1 escapes use up every chip on the table.
    this.line = o.goal === 'escape' ? (n > 2 ? Math.floor(this.total / (n - 1)) : this.total) : null;
    this.hand = 0;
    this.dealer = -1;
    this.phase = 'idle';
    this.board = [];
    this.shown = 0;
    this.pot = 0;
    this.cap = 0;
    this.base = 0;
    this.high = 0;
    this.turn = -1;
    this.turnEnd = null;
    this.phaseEnd = null;
    this.result = null;
    this.log = [];
    this.finished = false;
    this.escapes = 0;
    this.outs = 0;
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  anteFor(h) { return this.o.ante === 'rising' ? 1 + Math.floor((h - 1) / 5) : 1; }
  live() { return this.players.filter((p) => p.status === 'in'); }
  contenders() { return this.players.filter((p) => p.inHand && !p.folded); }
  say(text) { this.log.push({ hand: this.hand, text }); if (this.log.length > 80) this.log.shift(); }

  start(now) { this.startHand(now); }

  startHand(now) {
    const live = this.live();
    if (live.length < 2) return this.finish(now);
    this.hand++;
    const n = this.players.length;
    do this.dealer = (this.dealer + 1) % n; while (this.players[this.dealer].status !== 'in');
    const deck = [];
    for (let v = 1; v <= 10; v++) for (let k = 0; k < 4; k++) deck.push(v);
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    this.cap = Math.min(...live.map((p) => p.chips));
    const ante = Math.min(this.anteFor(this.hand), this.cap);
    this.pot = 0;
    for (const p of this.players) {
      Object.assign(p, { inHand: false, folded: false, put: 0, bet: 0, acted: false, shot: null, actAt: null, cards: [] });
      if (p.status !== 'in') continue;
      p.inHand = true;
      p.cards = [deck.pop(), deck.pop()].sort((a, b) => b - a);
      p.chips -= ante; p.put = ante; this.pot += ante;
    }
    this.board = [deck.pop(), deck.pop(), deck.pop(), deck.pop()];
    this.ante = ante;
    this.result = null;
    this.say(`Hand ${this.hand}: everyone antes ${ante}. ${this.players[this.dealer].name} opens.`);
    this.shown = 2;
    this.phase = 'bet1';
    this.beginBetting(now);
  }

  // Seats in action order, starting from the opener.
  order() {
    const n = this.players.length;
    return [...Array(n)].map((_, k) => (this.dealer + k) % n);
  }

  beginBetting(now) {
    const c = this.contenders();
    this.base = c[0].put; // everyone still in has put in the same amount
    this.high = 0;
    for (const p of c) { p.bet = 0; p.acted = false; }
    if (this.cap - this.base <= 0) return this.endBetting(now); // all in already
    this.turn = -1;
    this.advance(now);
  }

  maxBet() { return this.cap - this.base; }

  // Move to the next player who still has to act this round, or close the round.
  advance(now) {
    const c = this.contenders();
    if (c.length === 1) return this.foldWin(c[0], now);
    if (c.every((p) => p.acted && p.bet === this.high)) return this.endBetting(now);
    const ord = this.order();
    const start = this.turn < 0 ? 0 : ord.indexOf(this.turn) + 1;
    for (let k = 0; k < ord.length; k++) {
      const s = ord[(start + k) % ord.length];
      const p = this.players[s];
      if (p.inHand && !p.folded && (!p.acted || p.bet < this.high)) { this.setTurn(s, now); return; }
    }
    this.endBetting(now);
  }

  setTurn(s, now) {
    this.turn = s;
    const p = this.players[s];
    this.turnEnd = this.turnMs ? now + this.turnMs : null;
    p.actAt = p.bot ? now + this.botDelay() : !p.online ? now + 600 : null;
  }
  botDelay() { return this.botMs[0] + Math.floor(this.rand() * (this.botMs[1] - this.botMs[0])); }

  // type: 'fold' | 'call' | 'raise' (to = this round's total bet after raising)
  act(id, { type, to } = {}, now = Date.now()) {
    const s = this.idx(id);
    if (s < 0) return 'You are watching this game';
    if (this.phase !== 'bet1' && this.phase !== 'bet2') return 'No betting right now';
    if (s !== this.turn) return 'Not your turn';
    const p = this.players[s];
    if (type === 'fold') {
      p.folded = true;
      this.say(`${p.name} folds.`);
    } else if (type === 'call') {
      if (this.high === 0) return 'No checking: open with a bet of at least 1, or fold';
      this.pay(p, this.high);
      this.say(`${p.name} calls ${this.high}.`);
    } else if (type === 'raise') {
      to = Math.floor(Number(to));
      if (!(to > this.high)) return `Raise to more than ${this.high}`;
      if (to > this.maxBet()) return `Nobody can bet more than ${this.maxBet()} this round`;
      const opening = this.high === 0;
      this.pay(p, to);
      this.high = to;
      for (const q of this.contenders()) if (q !== p) q.acted = false;
      this.say(opening ? `${p.name} opens with ${to}.` : `${p.name} raises to ${to}.`);
    } else return 'Unknown move';
    p.acted = true;
    p.actAt = null;
    this.advance(now);
    return null;
  }

  pay(p, to) {
    const more = to - p.bet;
    p.bet = to; p.put += more; p.chips -= more; this.pot += more;
  }

  endBetting(now) {
    this.turn = -1; this.turnEnd = null;
    if (this.phase === 'bet1') {
      this.phase = 'bet2';
      this.shown = 4;
      return this.beginBetting(now);
    }
    this.beginShots(now);
  }

  beginShots(now) {
    this.phase = 'shots';
    this.shown = 4;
    if (this.o.shots === 'sealed') {
      this.turn = -1;
      this.turnEnd = this.turnMs ? now + this.turnMs : null;
      for (const p of this.contenders()) p.actAt = p.bot ? now + this.botDelay() : !p.online ? now + 600 : null;
      return;
    }
    this.turn = -1;
    this.nextShooter(now);
  }

  nextShooter(now) {
    const ord = this.order();
    const start = this.turn < 0 ? 0 : ord.indexOf(this.turn) + 1;
    for (let k = start; k < ord.length; k++) {
      const p = this.players[ord[k]];
      if (p.inHand && !p.folded && p.shot === null) return this.setTurn(ord[k], now);
    }
    this.showdown(now);
  }

  // shot: { type, num } to call a shot, or null to pass.
  callShot(id, shot, now = Date.now()) {
    const s = this.idx(id);
    if (s < 0) return 'You are watching this game';
    if (this.phase !== 'shots') return 'Not time to call shots';
    const p = this.players[s];
    if (!p.inHand || p.folded) return 'You are out of this hand';
    if (p.shot !== null) return 'You already chose';
    if (this.o.shots === 'open' && s !== this.turn) return 'Not your turn';
    if (shot) {
      shot = { type: shot.type, num: Number(shot.num) };
      if (!validShot(shot)) return 'That hand does not exist';
      p.shot = shot;
      if (this.o.shots === 'open') this.say(`${p.name} calls a shot: ${label(shot.type, shot.num)}.`);
    } else {
      p.shot = 'pass';
      if (this.o.shots === 'open') this.say(`${p.name} holds fire.`);
    }
    p.actAt = null;
    if (this.o.shots === 'open') this.nextShooter(now);
    else if (this.contenders().every((q) => q.shot !== null)) this.showdown(now);
    return null;
  }

  shots() { return this.contenders().map((p) => p.shot).filter((x) => x && x !== 'pass'); }

  showdown(now) {
    const shots = this.shots();
    if (this.o.shots === 'sealed') {
      for (const p of this.contenders()) this.say(p.shot === 'pass' ? `${p.name} held fire.` : `${p.name} had called: ${label(p.shot.type, p.shot.num)}.`);
    }
    const rows = this.contenders().map((p) => {
      const h = evaluate(p.cards, this.board);
      return { p, h, hit: shotHits(h, shots) };
    });
    let alive = rows.filter((r) => !r.hit);
    let winners;
    if (!alive.length) winners = rows.map((r) => r.p);
    else {
      let best = alive[0].h.full;
      for (const r of alive) if (cmpKey(r.h.full, best) > 0) best = r.h.full;
      winners = alive.filter((r) => cmpKey(r.h.full, best) === 0).map((r) => r.p);
    }
    const pot = this.pot;
    // Did private cards decide it? (a hand that lost only on the private-card tiebreak)
    const byCards = alive.length > 1 && alive.some((r) => !winners.includes(r.p) && cmpKey(r.h.key, alive.find((x) => x.p === winners[0]).h.key) === 0);
    const won = this.split(winners);
    this.result = {
      hand: this.hand, pot, foldWin: false, allShot: !alive.length, byCards,
      shots: this.contenders().map((p) => ({ seat: this.idx(p.id), shot: p.shot === 'pass' ? null : p.shot })),
      rows: rows.map((r) => ({ seat: this.idx(r.p.id), cards: r.p.cards, label: r.h.label, type: r.h.type, num: r.h.num, hit: r.hit, won: won[this.idx(r.p.id)] || 0 })),
      winners: winners.map((p) => this.idx(p.id)),
    };
    for (const r of rows) if (r.hit) this.say(`${r.p.name}'s ${r.h.label} was shot down.`);
    if (!alive.length) this.say(`Every hand was shot down. The pot of ${pot} is split.`);
    else this.say(`${winners.map((p) => p.name).join(' and ')} ${winners.length > 1 ? 'split' : 'takes'} ${pot} with ${rows.find((r) => r.p === winners[0]).h.label}.`);
    this.afterHand(now);
  }

  foldWin(p, now) {
    const pot = this.pot;
    const won = this.split([p]);
    this.result = { hand: this.hand, pot, foldWin: true, rows: [{ seat: this.idx(p.id), cards: null, won: won[this.idx(p.id)] }], winners: [this.idx(p.id)], shots: [] };
    this.say(`Everyone else folded. ${p.name} takes ${pot}.`);
    this.afterHand(now);
  }

  // Share the pot; odd chips go one each in turn from the opener.
  split(winners) {
    const won = {};
    const each = Math.floor(this.pot / winners.length);
    let rest = this.pot - each * winners.length;
    for (const p of winners) { p.chips += each; won[this.idx(p.id)] = each; }
    for (const s of this.order()) {
      if (!rest) break;
      const p = this.players[s];
      if (winners.includes(p)) { p.chips++; won[s]++; rest--; }
    }
    this.pot = 0;
    return won;
  }

  afterHand(now) {
    this.turn = -1; this.turnEnd = null;
    for (const p of this.players) p.actAt = null;
    this.phase = 'result';
    this.phaseEnd = now + this.resultMs;
    const ev = (this.result.events = []);
    const nTotal = this.players.length;
    // Out of chips.
    const broke = this.players.filter((p) => p.status === 'in' && p.chips <= 0);
    for (const p of broke) {
      p.status = 'out';
      this.outs++;
      p.place = this.o.goal === 'escape' ? nTotal : nTotal - this.outs + 1;
      ev.push({ seat: this.idx(p.id), kind: 'out' });
      this.say(this.o.goal === 'escape' ? `${p.name} is out of chips and caught.` : `${p.name} is out of chips.`);
    }
    if (broke.length && this.o.goal === 'last') {
      // Players knocked out on the same hand share the place.
      const place = Math.min(...broke.map((p) => p.place));
      for (const p of broke) p.place = place;
    }
    if (this.o.goal === 'escape') {
      if (broke.length) return this.finish(now);
      // Anyone at the line pays it and walks out. What's over the line goes to those still in.
      const ready = this.live().filter((p) => p.chips >= this.line).sort((a, b) => b.chips - a.chips);
      for (const p of ready) {
        if (this.live().length < 2) break;
        const surplus = p.chips - this.line;
        p.chips = 0;
        p.status = 'safe';
        p.paid = this.line;
        this.escapes++;
        p.place = this.escapes;
        ev.push({ seat: this.idx(p.id), kind: 'safe', surplus });
        this.say(`${p.name} reaches ${this.line}, pays it and escapes${surplus ? `, sharing ${surplus} over the line` : ''}.`);
        this.share(surplus);
      }
      if (this.live().length < 2) {
        for (const p of this.live()) { p.status = 'out'; p.place = nTotal; ev.push({ seat: this.idx(p.id), kind: 'caught' }); this.say(`${p.name} is the last one left and is caught.`); }
        return this.finish(now);
      }
    } else if (this.live().length < 2) return this.finish(now);
    if (this.o.maxHands && this.hand >= this.o.maxHands) return this.timeUp(now);
  }

  // Surplus from an escape: split evenly among those still in, odd chips to the shortest stacks.
  share(n) {
    const live = this.live();
    if (!n || !live.length) return;
    const each = Math.floor(n / live.length);
    let rest = n - each * live.length;
    for (const p of live) p.chips += each;
    for (const p of [...live].sort((a, b) => a.chips - b.chips)) { if (!rest) break; p.chips++; rest--; }
  }

  timeUp(now) {
    if (this.o.goal === 'escape') {
      const live = this.live();
      const low = Math.min(...live.map((p) => p.chips));
      for (const p of live) if (p.chips === low) { p.status = 'out'; p.place = this.players.length; this.say(`Last hand played. ${p.name} has the fewest chips and is caught.`); }
    } else this.say('Last hand played. Most chips wins.');
    this.finish(now);
  }

  // Anyone still at the table when the game ends is ranked by chips, after those who escaped.
  finish(now) {
    const rest = this.players.filter((p) => p.place == null).sort((a, b) => b.chips - a.chips);
    const from = this.o.goal === 'escape' ? this.escapes : 0;
    rest.forEach((p, k) => {
      p.place = k > 0 && rest[k - 1].chips === p.chips ? rest[k - 1].place : from + k + 1;
      if (this.o.goal === 'escape' || p.place === 1) p.status = 'safe';
    });
    this.phase = 'over';
    this.finished = true;
    this.phaseEnd = null; this.turn = -1; this.turnEnd = null;
    for (const p of this.players) p.actAt = null;
  }

  setOnline(id, online, now) {
    const s = this.idx(id);
    if (s < 0) return;
    const p = this.players[s];
    p.online = online;
    if (!online && !p.bot && this.waitingOn(s)) p.actAt = now + 600;
  }
  waitingOn(s) {
    const p = this.players[s];
    if (this.phase === 'bet1' || this.phase === 'bet2') return this.turn === s;
    if (this.phase === 'shots') return this.o.shots === 'sealed' ? p.inHand && !p.folded && p.shot === null : this.turn === s;
    return false;
  }

  get deadline() {
    if (this.finished) return null;
    let t = Infinity;
    if (this.phase === 'result') t = this.phaseEnd;
    if (this.turnEnd != null) t = Math.min(t, this.turnEnd);
    for (const p of this.players) if (p.actAt != null) t = Math.min(t, p.actAt);
    return t === Infinity ? null : t;
  }

  tick(now) {
    let any = false;
    for (let guard = 0; guard < 300; guard++) {
      const t = this.deadline;
      if (t == null || t > now) break;
      any = true;
      this.step(t);
    }
    return any;
  }

  step(t) {
    if (this.phase === 'result') { if (t >= this.phaseEnd) this.startHand(t); return; }
    const betting = this.phase === 'bet1' || this.phase === 'bet2';
    // Bots and absent players whose moment has come.
    const due = this.players.find((p) => p.actAt != null && p.actAt <= t);
    if (due) {
      due.actAt = null;
      const id = due.id;
      if (betting) this.act(id, due.bot ? this.botBet(due) : { type: 'fold' }, t);
      else if (this.phase === 'shots') this.callShot(id, due.bot ? this.botShot(due) : null, t);
      return;
    }
    if (this.turnEnd != null && this.turnEnd <= t) {
      // Out of time: fold when betting, hold fire when calling shots.
      if (betting && this.turn >= 0) { const p = this.players[this.turn]; this.say(`${p.name} ran out of time.`); this.act(p.id, { type: 'fold' }, t); }
      else if (this.phase === 'shots') {
        if (this.o.shots === 'open' && this.turn >= 0) this.callShot(this.players[this.turn].id, null, t);
        else for (const p of this.contenders()) if (p.shot === null) this.callShot(p.id, null, t);
      } else this.turnEnd = null;
    }
  }

  // ---------- bots ----------
  // Deal out the unseen cards many times and see how often this hand ends up best.
  // Also counts which rival hands beat it, so the bot knows what to call a shot on.
  simulate(p, samples = 200) {
    const seen = [...p.cards, ...this.board.slice(0, this.shown)];
    const pool = [];
    const left = {};
    for (let v = 1; v <= 10; v++) left[v] = 4;
    for (const v of seen) left[v]--;
    for (let v = 1; v <= 10; v++) for (let k = 0; k < left[v]; k++) pool.push(v);
    const rivals = this.contenders().filter((q) => q !== p).length;
    const shots = this.phase === 'shots' ? this.shots() : [];
    let wins = 0;
    const threats = {};
    for (let i = 0; i < samples; i++) {
      const d = pool.slice();
      const draw = () => d.splice(Math.floor(this.rand() * d.length), 1)[0];
      const board = this.board.slice(0, this.shown);
      while (board.length < 4) board.push(draw());
      const mine = evaluate(p.cards, board);
      const mineDead = shotHits(mine, shots);
      let beaten = false, top = null;
      for (let r = 0; r < rivals; r++) {
        const h = evaluate([draw(), draw()], board);
        if (shotHits(h, shots)) continue;
        if (mineDead || cmpKey(h.full, mine.full) > 0) { beaten = true; if (!top || cmpKey(h.full, top.full) > 0) top = h; }
      }
      if (!beaten) wins++;
      if (top) { const k = `${top.type}:${top.num}`; threats[k] = (threats[k] || 0) + 1; }
    }
    return { equity: wins / samples, threats, samples, rivals };
  }

  botBet(p) {
    const { equity: e, rivals } = this.simulate(p);
    const r = this.rand();
    const fair = 1 / (rivals + 1);
    const toCall = this.high - p.bet;
    const room = this.maxBet();
    const bold = p.bot === 'bold' ? 1.25 : p.bot === 'careful' ? 0.85 : 1;
    const eq = Math.min(1, e * bold);
    const sly = p.bot === 'sly' && r < 0.12; // a bluff now and then
    const canRaise = room > this.high;
    const raiseTo = (to) => ({ type: 'raise', to: Math.min(room, Math.max(this.high + 1, Math.round(to))) });
    // Strong: raise, by a share of the pot that grows with the hand. Only shove with a near-lock.
    if (canRaise && (eq > Math.max(0.45, fair * 2.2) || sly)) {
      if (eq > 0.8 && r < 0.5) return raiseTo(room);
      const size = Math.max(1, this.pot * (0.25 + 0.5 * eq) * (0.7 + r * 0.6));
      return raiseTo(Math.min(this.high + size, this.high + Math.ceil(room * (0.25 + 0.4 * eq))));
    }
    if (this.high === 0) {
      // Must open or fold. Weak hands mostly fold; middling ones open small.
      if (eq < fair * 0.8 && r < 0.75) return { type: 'fold' };
      return raiseTo(1 + (eq > fair * 1.4 ? Math.floor(r * 3) : 0));
    }
    const potOdds = toCall / (this.pot + toCall);
    const careful = p.bot === 'careful' ? 1.25 : 1.05;
    if (eq >= potOdds * careful || (toCall <= 1 && eq > fair * 0.6)) return { type: 'call' };
    return { type: 'fold' };
  }

  botShot(p) {
    const { threats, samples, equity } = this.simulate(p, 300);
    let best = null, n = 0;
    for (const [k, v] of Object.entries(threats)) if (v > n) { n = v; best = k; }
    if (!best) return null;
    const [type, num] = best.split(':');
    const mine = evaluate(p.cards, this.board);
    // Never shoot down your own hand; only fire when the threat is real enough.
    if (type === mine.type && Number(num) === mine.num) return null;
    const need = equity > 0.8 ? 0.15 : 0.06;
    return n / samples >= need ? { type, num: Number(num) } : null;
  }

  // ---------- views ----------
  state(viewerId) {
    const seat = this.idx(viewerId);
    const over = this.phase === 'over';
    const sealed = this.o.shots === 'sealed';
    const showShots = (q) => q.shot !== null && (!sealed || this.phase !== 'shots' || this.idx(q.id) === seat);
    const res = this.result;
    const me = seat >= 0 ? this.players[seat] : null;
    const myTurn = me && this.waitingOn(seat);
    return {
      phase: this.phase, hand: this.hand, dealer: this.dealer, turn: this.turn, turnEnd: this.turnEnd, phaseEnd: this.phaseEnd,
      board: this.board.slice(0, ['bet1', 'bet2', 'shots', 'result', 'over'].includes(this.phase) ? this.shown : 0),
      pot: this.pot, cap: this.cap, base: this.base, high: this.high, maxBet: this.maxBet(), ante: this.ante,
      line: this.line, total: this.total, startChips: this.o.startChips,
      options: { goal: this.o.goal, ante: this.o.ante, shots: this.o.shots, turnSec: this.o.turnSec, maxHands: this.o.maxHands },
      players: this.players.map((p, i) => ({
        name: p.name, bot: !!p.bot, online: p.bot ? true : p.online, chips: p.chips, status: p.status, place: p.place,
        inHand: p.inHand, folded: p.folded, put: p.put, bet: p.bet,
        shot: p.inHand && showShots(p) ? (p.shot === 'pass' ? 'pass' : p.shot) : null,
        shotReady: this.phase === 'shots' && p.shot !== null,
        cards: i === seat || (over && p.inHand && !p.folded && res && !res.foldWin) ? p.cards : null,
      })),
      me: me ? {
        cards: me.cards, inHand: me.inHand, folded: me.folded, chips: me.chips, bet: me.bet, status: me.status,
        myTurn: !!myTurn, toCall: Math.max(0, this.high - me.bet),
        hand: me.inHand && this.shown ? evaluate(me.cards, this.board.slice(0, this.shown)).label : null,
      } : null,
      result: res,
      log: this.log.slice(-40),
    };
  }
}

module.exports = { CalledShot, OPTIONS, DEFAULTS, TYPES, MAX_PLAYERS, BOT_NAMES, evaluate, label, five, cmpKey };
