'use strict';
// Shardcall: a bluffing bet about coloured glass shards.
// Every round each player is dealt one shard per lens they own and sees only their own.
// The opener claims "at least N shards of one colour are out across every hand" and stakes
// coins and lenses on it. Prism shards count as every colour. The next player either
// Trusts the claim (the stake goes back and they must make a higher claim, any colour) or
// Doubts it: then those two raise, call or fold until the stakes match, and all hands are
// shown. The claim holds if the count reaches N. The winner takes the pot; lenses won turn
// into coins and lenses lost shrink your hand. Run out of coins and you're out.

const COLORS = ['ember', 'amber', 'moss', 'tide', 'dusk'];
const PRISM = 'prism';
const PER_COLOR = 10;

const OPTIONS = {
  coins: [5, 8, 12],
  lenses: [3, 4, 5, 6],
  prism: [5, 10, 15],
  finish: ['auto', 1, 2, 3],
  limit: [0, 12, 20, 30],
  toll: [true, false],
  buy: [true, false],
  turnSec: [30, 60, 90, 0],
  bots: [0, 1, 2, 3, 4, 5, 6, 7],
};
const DEFAULTS = { coins: 8, lenses: 5, prism: 10, finish: 'auto', limit: 20, toll: true, buy: true, turnSec: 60, bots: 0 };
const MAX_PLAYERS = 8;
const BOT_NAMES = ['Vesper', 'Old Gilly', 'Marrow', 'Quill', 'Sister Fen', 'Brask', 'Lumen'];
const TOLL_FROM = 10;
const TOLL_EVERY = 5;

// Players left when the game stops: 'auto' keeps a final few at bigger tables.
const autoFinish = (n) => (n >= 6 ? 3 : n >= 4 ? 2 : 1);

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Chance that Binomial(n, p) >= k.
function binomAtLeast(n, p, k) {
  if (k <= 0) return 1;
  if (k > n) return 0;
  let term = (1 - p) ** n, cdf = 0;
  for (let i = 0; i < k; i++) {
    cdf += term;
    term = term * ((n - i) / (i + 1)) * (p / (1 - p || 1e-9));
  }
  return Math.max(0, Math.min(1, 1 - cdf));
}

const countColor = (cards, color) => cards.filter((c) => c === color || c === PRISM).length;
const units = (s) => s.c + s.l;

class Shardcall {
  constructor(humans, opts = {}) {
    const o = { ...DEFAULTS, ...opts };
    this.o = o;
    this.rand = mulberry32(o.seed ?? Math.floor(Math.random() * 2 ** 31));
    this.turnMs = o.turnSec * 1000;
    this.botMs = o.botMs ?? [900, 2200];
    this.revealMs = o.revealMs ?? 7000;
    const mk = (p) => ({ id: p.id, name: p.name, bot: !!p.bot, online: true, coins: o.coins, lenses: o.lenses,
      hand: [], alive: true, outRound: 0, outOrder: 0, actAt: null, wins: 0, losses: 0 });
    this.players = humans.slice(0, MAX_PLAYERS).map(mk);
    for (let b = 0; b < (o.bots || 0) && this.players.length < MAX_PLAYERS; b++) this.players.push(mk({ id: `bot${b}`, name: BOT_NAMES[b % BOT_NAMES.length], bot: true }));
    const n = this.players.length;
    this.stopAt = o.finish === 'auto' ? autoFinish(n) : Math.min(o.finish, n - 1);
    this.round = 0;
    this.phase = 'idle';
    this.turn = -1;
    this.phaseEnd = null;
    this.claim = null; // { seat, color, count, stake: {c, l} }
    this.trail = [];
    this.duel = null; // { dec, dbt, stake: {dec: {c,l}, dbt: {c,l}}, toAct, steps, last }
    this.result = null;
    this.log = [];
    this.outCount = 0;
    this.finished = false;
    this.starter = Math.floor(this.rand() * n);
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  say(text) { this.log.push({ round: this.round, text }); if (this.log.length > 150) this.log.shift(); }
  botDelay() { return this.botMs[0] + Math.floor(this.rand() * (this.botMs[1] - this.botMs[0])); }
  dueFor(p, now) { return p.bot ? now + this.botDelay() : !p.online ? now + 800 : this.turnMs ? now + this.turnMs : null; }
  alive() { return this.players.map((p, i) => i).filter((i) => this.players[i].alive); }
  nextAlive(s) {
    const n = this.players.length;
    for (let k = 1; k <= n; k++) { const t = (s + k) % n; if (this.players[t].alive) return t; }
    return s;
  }
  get totalCards() { return this.players.reduce((a, p) => a + (p.alive ? p.hand.length : 0), 0); }
  // Lenses you can stake: you always keep one.
  freeLens(s) { return Math.max(0, this.players[s].lenses - 1); }

  start(now) { this.startRound(now); }

  startRound(now) {
    this.round++;
    this.result = null;
    this.trail = [];
    this.claim = null;
    this.duel = null;
    // Toll: from round 10, every 5th round everyone pays a coin.
    if (this.o.toll && this.round >= TOLL_FROM && (this.round - TOLL_FROM) % TOLL_EVERY === 0) {
      for (const s of this.alive()) this.players[s].coins--;
      this.say(`Round ${this.round}: toll day, everyone pays a coin.`);
      this.knockOut([...this.alive()].filter((s) => this.players[s].coins <= 0));
      if (this.checkEnd()) return;
      if (!this.players[this.starter].alive) this.starter = this.nextAlive(this.starter);
    }
    // Shuffle and deal.
    const deck = [];
    for (const c of COLORS) for (let i = 0; i < PER_COLOR; i++) deck.push(c);
    for (let i = 0; i < this.o.prism; i++) deck.push(PRISM);
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    this.deckSize = deck.length;
    for (const p of this.players) {
      p.hand = [];
      p.actAt = null;
      if (!p.alive) continue;
      for (let i = 0; i < p.lenses; i++) p.hand.push(deck.pop());
      p.hand.sort((a, b) => this.cardRank(a) - this.cardRank(b));
    }
    for (const s of this.alive()) if (this.players[s].bot) this.botBuy(s);
    this.phase = 'claim';
    this.setTurn(this.starter, now);
    this.say(`Round ${this.round}: ${this.totalCards} shards dealt. ${this.players[this.starter].name} opens.`);
  }

  cardRank(c) { return c === PRISM ? 99 : COLORS.indexOf(c); }

  setTurn(s, now) {
    for (const p of this.players) p.actAt = null;
    this.turn = s;
    const p = this.players[s];
    p.actAt = this.dueFor(p, now);
  }

  // Take a stake out of a player's purse, checking it's allowed.
  checkStake(s, st, min = 1) {
    const c = Number(st && st.c) || 0, l = Number(st && st.l) || 0;
    if (!Number.isInteger(c) || !Number.isInteger(l) || c < 0 || l < 0) return 'Bad stake';
    if (c + l < min) return min > 1 ? `Stake at least ${min}` : 'Stake at least one coin or lens';
    const p = this.players[s];
    if (c > p.coins) return 'Not enough coins';
    if (l > this.freeLens(s)) return p.lenses <= 1 ? 'Your last lens can\'t be staked' : 'Not enough lenses (you keep one)';
    return null;
  }
  pay(s, st) { const p = this.players[s]; p.coins -= st.c; p.lenses -= st.l; }
  refund(s, st) { const p = this.players[s]; p.coins += st.c; p.lenses += st.l; }

  // Open the round, or Trust the last claim and make a higher one.
  declare(id, msg, now) {
    const s = this.idx(id);
    if (s < 0) return 'You are watching';
    if (this.phase !== 'claim') return 'Not the time to claim';
    if (this.turn !== s) return 'Wait for your turn';
    const color = String(msg.color || '');
    const count = Number(msg.count);
    if (!COLORS.includes(color)) return 'Pick a colour (prism shards can\'t be claimed on their own)';
    if (!Number.isInteger(count) || count < 1) return 'Pick a count';
    const min = this.claim ? this.claim.count + 1 : 1;
    if (count < min) return `Claim at least ${min}`;
    if (count > this.totalCards) return `Only ${this.totalCards} shards are out`;
    const stake = { c: Number(msg.c) || 0, l: Number(msg.l) || 0 };
    const err = this.checkStake(s, stake);
    if (err) return err;
    const p = this.players[s];
    if (this.claim) {
      const prev = this.claim;
      this.refund(prev.seat, prev.stake);
      this.trail[this.trail.length - 1].trusted = true;
      this.say(`${p.name} trusts ${this.players[prev.seat].name}.`);
    }
    this.pay(s, stake);
    this.claim = { seat: s, color, count, stake };
    this.trail.push({ seat: s, color, count, stake: units(stake), trusted: false });
    this.say(`${p.name} claims ${count}+ ${color}, staking ${stakeText(stake)}.`);
    this.setTurn(this.nextAlive(s), now);
    return null;
  }

  // Doubt the last claim. The first stake must at least match the claim's (or be all you have).
  doubt(id, msg, now) {
    const s = this.idx(id);
    if (s < 0) return 'You are watching';
    if (this.phase !== 'claim' || !this.claim) return 'Nothing to doubt yet';
    if (this.turn !== s) return 'Wait for your turn';
    const stake = { c: Number(msg.c) || 0, l: Number(msg.l) || 0 };
    const err = this.checkStake(s, stake);
    if (err) return err;
    const dec = this.claim.seat;
    const need = units(this.claim.stake);
    const all = this.players[s].coins + this.freeLens(s);
    if (units(stake) < need && units(stake) < all) return `Match the stake of ${need} (or stake all you have)`;
    const cap = this.raiseCap(dec, s);
    if (units(stake) > need && units(stake) > cap) return `You can raise to ${cap} at most`;
    this.pay(s, stake);
    this.trail[this.trail.length - 1].doubted = true;
    this.phase = 'duel';
    this.duel = { dec, dbt: s, stake: { dec: { ...this.claim.stake }, dbt: stake }, toAct: null, steps: [] };
    this.say(`${this.players[s].name} doubts ${this.players[dec].name}!`);
    this.afterPut('dbt', stake, now, true);
    return null;
  }

  // Most a side can raise the total to: what the other side could match.
  raiseCap(other, self) {
    const d = this.duel;
    const has = (seat) => this.players[seat].coins + this.freeLens(seat);
    const otherIn = d ? units(d.stake[d.dec === other ? 'dec' : 'dbt']) : units(this.claim.stake);
    const selfIn = d ? units(d.stake[d.dec === self ? 'dec' : 'dbt']) : 0;
    return Math.min(otherIn + has(other), selfIn + has(self));
  }

  // After someone puts chips in: call ends it, a raise passes the turn.
  afterPut(side, put, now, first = false) {
    const d = this.duel;
    const mine = units(d.stake[side]);
    const otherSide = side === 'dec' ? 'dbt' : 'dec';
    const theirs = units(d.stake[otherSide]);
    const seat = d[side];
    const verb = mine > theirs ? 'raise' : 'call';
    d.steps.push({ side, seat, verb, total: mine });
    if (!first || verb === 'raise') this.say(`${this.players[seat].name} ${verb === 'raise' ? `raises to ${mine}` : mine < theirs ? `calls all in (${mine})` : 'calls'}.`);
    else this.say(`${this.players[seat].name} calls ${mine}.`);
    if (verb === 'call') return this.showdown(now);
    d.toAct = otherSide;
    this.setTurn(d[otherSide], now);
  }

  // In a duel: call, raise or fold. A raise names the units added.
  respond(id, msg, now) {
    const s = this.idx(id);
    if (s < 0) return 'You are watching';
    if (this.phase !== 'duel') return 'No duel right now';
    const d = this.duel;
    if (d[d.toAct] !== s) return 'Wait for your turn';
    const side = d.toAct, other = side === 'dec' ? 'dbt' : 'dec';
    const act = String(msg.act || '');
    if (act === 'fold') {
      this.say(`${this.players[s].name} folds.`);
      return this.settle(other, side, false, now);
    }
    const mine = units(d.stake[side]), theirs = units(d.stake[other]);
    const free = this.players[s].coins + this.freeLens(s);
    let put;
    if (act === 'call') {
      const need = Math.min(theirs - mine, free);
      // Coins first, then lenses.
      const c = Math.min(need, this.players[s].coins);
      put = { c, l: need - c };
    } else if (act === 'raise') {
      put = { c: Number(msg.c) || 0, l: Number(msg.l) || 0 };
      const err = this.checkStake(s, put);
      if (err) return err;
      const to = mine + units(put);
      if (to <= theirs) return `Raise above ${theirs}`;
      const cap = this.raiseCap(d[other], s);
      if (to > cap) return `You can raise to ${cap} at most`;
    } else return 'Call, raise or fold';
    this.pay(s, put);
    d.stake[side].c += put.c; d.stake[side].l += put.l;
    this.afterPut(side, put, now);
    return null;
  }

  showdown(now) {
    const d = this.duel, cl = this.claim;
    // If one side called all in for less, the extra goes back.
    const a = units(d.stake.dec), b = units(d.stake.dbt);
    if (a !== b) {
      const big = a > b ? 'dec' : 'dbt';
      let extra = Math.abs(a - b);
      const st = d.stake[big], back = { c: 0, l: 0 };
      back.l = Math.min(extra, st.l); extra -= back.l; back.c = extra;
      st.l -= back.l; st.c -= back.c;
      this.refund(d[big], back);
    }
    const actual = this.players.reduce((n, p) => n + (p.alive ? countColor(p.hand, cl.color) : 0), 0);
    const holds = actual >= cl.count;
    this.say(`Shards shown: ${actual} ${cl.color} (with prisms). The claim ${holds ? 'holds' : 'fails'}.`);
    return this.settle(holds ? 'dec' : 'dbt', holds ? 'dbt' : 'dec', true, now, actual);
  }

  // Pay out the duel. Lenses won become coins; the lenses lost are gone.
  settle(winSide, loseSide, shown, now, actual = null) {
    const d = this.duel, cl = this.claim;
    const w = d[winSide], l = d[loseSide];
    const won = d.stake[loseSide];
    this.refund(w, d.stake[winSide]);
    this.players[w].coins += won.c + won.l;
    this.players[w].wins++;
    this.players[l].losses++;
    this.result = { kind: shown ? 'showdown' : 'fold', dec: d.dec, dbt: d.dbt, color: cl.color, count: cl.count, actual,
      winner: w, loser: l, won: { ...won }, kept: { ...d.stake[winSide] }, shown };
    this.say(`${this.players[w].name} wins ${stakeText(won)}${won.l ? ` (lens${won.l > 1 ? 'es' : ''} cashed as coins)` : ''}.`);
    this.duel = null;
    this.phase = 'reveal';
    this.turn = -1;
    for (const p of this.players) p.actAt = null;
    this.phaseEnd = now + this.revealMs;
    this.knockOut(this.alive().filter((s) => this.players[s].coins <= 0));
    // The loser opens next round; if they're out, the next player still in.
    this.starter = this.players[l].alive ? l : this.nextAlive(l);
    this.checkEnd();
    return null;
  }

  knockOut(list) {
    for (const s of list) {
      const p = this.players[s];
      p.alive = false; p.outRound = this.round; p.outOrder = ++this.outCount; p.coins = 0;
      this.say(`${p.name} is out of coins and leaves the table.`);
    }
  }

  checkEnd() {
    const left = this.alive().length;
    if (left <= this.stopAt || left <= 1 || (this.o.limit && this.round >= this.o.limit && this.phase === 'reveal')) {
      this.finish();
      return true;
    }
    return false;
  }

  score(i) { const p = this.players[i]; return p.alive ? p.coins + p.lenses : 0; }

  finish() {
    this.phaseEnd = null;
    this.finished = true;
    this.overAt = this.phase;
    this.phase = 'over';
    this.turn = -1;
    // Standing: survivors by coins + lenses, then the knocked-out, last out first.
    this.standing = this.players.map((p, i) => i).sort((a, b) => {
      const A = this.players[a], B = this.players[b];
      if (A.alive !== B.alive) return A.alive ? -1 : 1;
      if (A.alive) return this.score(b) - this.score(a) || B.coins - A.coins;
      return B.outOrder - A.outOrder;
    });
    const top = this.standing[0];
    this.winners = this.standing.filter((i) => this.players[i].alive && this.score(i) === this.score(top));
    this.say(`${this.winners.map((i) => this.players[i].name).join(' & ')} ${this.winners.length > 1 ? 'share the win' : 'wins'} with ${this.score(top)} (coins + lenses).`);
  }

  // Swap a coin for a lens, up to your starting lenses. The new lens holds a shard from next round.
  buyLens(id) {
    const s = this.idx(id);
    if (s < 0) return 'You are watching';
    if (!this.o.buy) return 'Buying lenses is off';
    const p = this.players[s];
    if (!p.alive || this.finished) return 'You are out';
    if (p.lenses >= this.o.lenses) return `You hold the most lenses (${this.o.lenses})`;
    if (p.coins < 2) return 'You need a coin to spare';
    p.coins--; p.lenses++;
    this.say(`${p.name} buys a lens.`);
    return null;
  }

  setOnline(id, online, now) {
    const s = this.idx(id);
    if (s < 0) return;
    const p = this.players[s];
    p.online = online;
    if (this.turn === s && !this.finished) p.actAt = this.dueFor(p, now);
  }

  get deadline() {
    if (this.finished) return null;
    let t = this.phaseEnd ?? Infinity;
    if (this.turn >= 0 && this.players[this.turn].actAt != null) t = Math.min(t, this.players[this.turn].actAt);
    return t === Infinity ? null : t;
  }

  tick(now) {
    for (let guard = 0; guard < 200 && !this.finished; guard++) {
      const t = this.deadline;
      if (t == null || t > now) return;
      if (this.phaseEnd != null && this.phaseEnd <= t) {
        this.phaseEnd = null;
        if (this.phase === 'reveal') this.startRound(t);
        continue;
      }
      if (this.turn < 0) return;
      this.botMove(this.turn, t);
    }
  }

  // ---------- bots ----------
  // Chance there are at least k of colour c out, from seat s's view.
  chance(s, color, k) {
    const p = this.players[s];
    const mine = countColor(p.hand, color);
    const unknown = this.totalCards - p.hand.length;
    const remC = PER_COLOR - p.hand.filter((x) => x === color).length;
    const remP = this.o.prism - p.hand.filter((x) => x === PRISM).length;
    const pool = this.deckSize - p.hand.length;
    const q = (remC + remP) / pool;
    // Other players' claims hint at what they hold.
    const hint = this.trail.some((t) => t.seat !== s && t.color === color) ? 1 : 0;
    return binomAtLeast(unknown, q, k - mine - hint);
  }

  // Best claim of at least `min`: the boldest one that's still likely, else the safest.
  bestClaim(s, min) {
    let best = null, safest = null;
    for (const c of COLORS) {
      for (let k = min; k <= this.totalCards; k++) {
        const pr = this.chance(s, c, k);
        if (!safest || pr > safest.pr) safest = { color: c, count: k, pr };
        if (pr >= 0.62 && (!best || k > best.count || (k === best.count && pr > best.pr))) best = { color: c, count: k, pr };
        if (pr < 0.3) break;
      }
    }
    // Don't always go boldest: sometimes stop a step short.
    if (best && best.count > min && this.rand() < 0.35) {
      const lower = this.chance(s, best.color, best.count - 1);
      best = { color: best.color, count: best.count - 1, pr: lower };
    }
    return best || safest;
  }

  // Split n units into coins first, then lenses if allowed.
  splitStake(s, n, lensOk) {
    const p = this.players[s];
    const c = Math.min(n, p.coins);
    const l = lensOk ? Math.min(n - c, this.freeLens(s)) : 0;
    return { c, l };
  }

  botMove(s, now) {
    const p = this.players[s];
    const fallback = () => {
      // Never stall: if a move is refused, take the simplest legal one.
      if (this.phase === 'duel') return this.respond(p.id, { act: 'call' }, now);
      if (this.claim && this.claim.count >= this.totalCards) return this.doubt(p.id, this.splitStake(s, units(this.claim.stake), true), now);
      const c = this.claim ? this.claim : { color: COLORS[0], count: 0 };
      return this.declare(p.id, { color: c.color, count: c.count + 1, c: p.coins ? 1 : 0, l: p.coins ? 0 : 1 }, now);
    };
    let err;
    if (this.phase === 'duel') {
      const d = this.duel;
      const side = d.toAct, other = side === 'dec' ? 'dbt' : 'dec';
      const pTrue = this.chance(s, this.claim.color, this.claim.count);
      const conf = side === 'dec' ? pTrue : 1 - pTrue;
      const mine = units(d.stake[side]), theirs = units(d.stake[other]);
      const cap = this.raiseCap(d[other], s);
      const raises = d.steps.filter((x) => x.verb === 'raise').length;
      // Calling is worth it when (2 conf - 1) x theirs beats losing what's in already.
      if (conf < (1 - mine / theirs) / 2 - 0.05) err = this.respond(p.id, { act: 'fold' }, now);
      else if (conf > 0.8 && raises < 3 && cap > theirs) {
        const to = Math.min(cap, theirs + 1 + Math.floor(this.rand() * 2));
        err = this.respond(p.id, { act: 'raise', ...this.splitStake(s, to - mine, conf > 0.9) }, now);
      } else err = this.respond(p.id, { act: 'call' }, now);
    } else {
      const cl = this.claim;
      const min = cl ? cl.count + 1 : 1;
      const next = min <= this.totalCards ? this.bestClaim(s, min) : null;
      const pTrue = cl ? this.chance(s, cl.color, cl.count) : 1;
      if (cl && (!next || 1 - pTrue > next.pr + 0.05)) {
        const need = units(cl.stake);
        const cap = this.raiseCap(cl.seat, s);
        let n = need;
        if (1 - pTrue > 0.85 && cap > need) n = Math.min(cap, need + 1);
        err = this.doubt(p.id, this.splitStake(s, n, 1 - pTrue > 0.9 || p.coins < n), now);
      } else {
        let n = 1;
        if (next.pr > 0.8 && p.coins > 4) n = 2;
        else if (this.rand() < 0.15 && p.coins > 5) n = 2; // a little bluff
        err = this.declare(p.id, { color: next.color, count: next.count, ...this.splitStake(s, n, p.coins < n) }, now);
      }
    }
    if (err) fallback();
  }

  botBuy(s) {
    const p = this.players[s];
    if (!this.o.buy) return;
    while (p.lenses < this.o.lenses && p.coins > 5 && this.rand() < 0.7) { p.coins--; p.lenses++; this.say(`${p.name} buys a lens.`); }
  }

  // ---------- view ----------
  state(id) {
    const me = this.idx(id);
    const open = this.phase === 'reveal' || (this.phase === 'over' && this.overAt === 'reveal');
    const showAll = open && this.result && this.result.shown;
    return {
      round: this.round,
      phase: this.phase,
      turn: this.turn,
      me,
      options: { ...this.o, seed: undefined, botMs: undefined, revealMs: undefined },
      stopAt: this.stopAt,
      deckSize: this.deckSize,
      totalCards: this.totalCards,
      tollNext: this.o.toll ? nextToll(this.round) : null,
      phaseEnd: this.phaseEnd,
      players: this.players.map((p, i) => ({
        name: p.name, bot: p.bot, online: p.online, coins: p.coins, lenses: p.lenses, alive: p.alive,
        outRound: p.outRound, handSize: p.hand.length, wins: p.wins, losses: p.losses,
        hand: i === me || showAll ? p.hand : null, actAt: this.turn === i ? p.actAt : null,
      })),
      claim: this.claim ? { ...this.claim, stake: { ...this.claim.stake } } : null,
      trail: this.trail,
      duel: this.duel ? { dec: this.duel.dec, dbt: this.duel.dbt, toAct: this.duel.toAct, stake: JSON.parse(JSON.stringify(this.duel.stake)), steps: this.duel.steps,
        cap: this.duel.toAct ? this.raiseCap(this.duel[this.duel.toAct === 'dec' ? 'dbt' : 'dec'], this.duel[this.duel.toAct]) : 0 } : null,
      doubtCap: this.phase === 'claim' && this.claim && this.turn >= 0 ? this.raiseCap(this.claim.seat, this.turn) : null,
      result: this.result,
      log: this.log.slice(-60),
      winners: this.winners || null,
      standing: this.standing || null,
      finished: this.finished,
    };
  }
}

function nextToll(round) {
  if (round < TOLL_FROM) return TOLL_FROM;
  return round + (TOLL_EVERY - ((round - TOLL_FROM) % TOLL_EVERY));
}
function stakeText(s) {
  const parts = [];
  if (s.c) parts.push(`${s.c} coin${s.c > 1 ? 's' : ''}`);
  if (s.l) parts.push(`${s.l} lens${s.l > 1 ? 'es' : ''}`);
  return parts.join(' + ') || 'nothing';
}

module.exports = { Shardcall, OPTIONS, DEFAULTS, MAX_PLAYERS, COLORS, PRISM, PER_COLOR, binomAtLeast, countColor, autoFinish, nextToll };
