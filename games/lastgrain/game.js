'use strict';
// Last Grain: a sealed time auction. Every player has an hourglass of sand (a time bank).
// Each round everyone presses and holds; after a short countdown the sand starts to run.
// Let go whenever you like. Whoever held on longest wins the round's gem, but every grain
// you spend is gone for good. Nobody sees when the others let go.
// Bluff mode: everyone has a lantern that glows while they hold anything, and a fake
// button that lights it without spending sand (and can't win). Lanterns are public,
// so letting go shows, unless you cover it with a fake hold.

const OPTIONS = {
  bankSec: [60, 120, 300, 600],
  rounds: [5, 9, 13, 19],
  countdownSec: [3, 5],
  reveal: ['winner', 'time', 'all'],
  banks: ['hidden', 'shown'],
  clock: ['shown', 'hidden'],
  finalDouble: ['yes', 'no'],
  bots: [0, 1, 2, 3, 4, 5],
  bluff: ['off', 3, 5, 'unlimited'],
};
const DEFAULTS = { bankSec: 120, rounds: 9, countdownSec: 5, reveal: 'time', banks: 'hidden', clock: 'shown', finalDouble: 'no', bots: 0, bluff: 'off' };
const BOT_NAMES = ['Sable', 'Juniper', 'Marrow', 'Tamsin', 'Quill'];
const BOT_STYLES = ['steady', 'gambler', 'patient'];
const TIE_MS = 10; // holds within 0.01 s count as a tie

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class LastGrain {
  constructor(humans, opts = {}) {
    const o = { ...DEFAULTS, ...opts };
    this.o = o;
    this.rand = mulberry32(o.seed ?? Math.floor(Math.random() * 2 ** 31));
    this.bankMs = o.bankSec * 1000;
    this.rounds = o.rounds;
    this.countdownMs = o.countdownSec * 1000;
    this.readyMs = (o.readySec ?? 20) * 1000;
    this.resultMs = (o.resultSec ?? 6) * 1000;
    this.bluff = o.bluff && o.bluff !== 'off';
    const fakes = !this.bluff ? 0 : o.bluff === 'unlimited' ? Infinity : Number(o.bluff);
    const mk = (p) => ({ id: p.id, name: p.name, bot: p.bot || null, online: true, bank: this.bankMs, gems: 0, holding: false, inRound: false, held: null, fake: false, fakesLeft: fakes, fakeRound: 0 });
    this.players = humans.map(mk);
    for (let b = 0; b < (o.bots || 0); b++) {
      this.players.push(mk({ id: `bot${b}`, name: BOT_NAMES[b % BOT_NAMES.length], bot: BOT_STYLES[Math.floor(this.rand() * BOT_STYLES.length)] }));
    }
    this.round = 0;
    this.phase = 'idle';
    this.phaseEnd = null;
    this.auctionStart = null;
    this.history = [];
    this.finished = false;
    this.notifyAll = false;
    this.notifyIds = new Set();
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  value(r = this.round) { return this.o.finalDouble === 'yes' && r === this.rounds ? 2 : 1; }
  eligible(p) { return p.bank > 0 && (p.bot || p.online); }
  all() { this.notifyAll = true; }
  lit(p) { return p.holding || p.fake; }
  // A real let-go is secret normally, but in bluff mode it can put your lantern out.
  quietly(p) { if (this.bluff) this.all(); else this.only(p); }
  only(p) { if (!p.bot) this.notifyIds.add(p.id); }
  // The server asks who needs a fresh view: everyone, or just some players (so a quiet
  // release during the auction never shows up as a message to anyone else).
  takeNotify() {
    const n = { all: this.notifyAll, ids: [...this.notifyIds] };
    this.notifyAll = false; this.notifyIds.clear();
    return n;
  }

  start(now) { this.startRound(now); }

  startRound(now) {
    this.round++;
    this.phase = 'ready';
    this.phaseEnd = now + this.readyMs;
    this.auctionStart = null;
    for (const p of this.players) {
      p.holding = false; p.inRound = false; p.held = null; p.plan = null; p.fake = false; p.fakeOffAt = null; p.swapFake = false;
      p.pressAt = p.bot && p.bank > 0 ? now + 400 + Math.floor(this.rand() * 1400) : null;
    }
    this.all();
    if (!this.players.some((p) => p.bank > 0)) this.endRound(now);
  }

  press(id, now, kind = 'real') {
    const p = this.players[this.idx(id)];
    if (!p) return 'You are watching this game';
    if (kind === 'fake') return this.pressFake(p, now);
    if (this.phase !== 'ready') return null; // ignore late presses quietly
    if (p.bank <= 0) return 'Your hourglass is empty';
    if (p.holding) return null;
    p.holding = true;
    this.all();
    this.maybeCountdown(now);
    return null;
  }

  // Fake holds: light your lantern for free. Each round you use one counts against your limit.
  pressFake(p, now) {
    if (!this.bluff) return 'Bluffing is off in this game';
    if (!['ready', 'countdown', 'auction'].includes(this.phase) || p.fake) return null;
    if (p.fakeRound !== this.round) {
      if (p.fakesLeft <= 0) return 'No bluffs left';
      p.fakesLeft--; p.fakeRound = this.round;
    }
    p.fake = true;
    this.all();
    if (this.phase === 'ready') this.maybeCountdown(now);
    return null;
  }

  release(id, now, kind = 'real') {
    const p = this.players[this.idx(id)];
    if (!p) return null;
    if (kind === 'fake' || kind === 'all') {
      if (p.fake) { p.fake = false; p.fakeOffAt = null; this.all(); }
      if (kind === 'fake') return null;
    }
    if (!p.holding) return null;
    if (this.phase === 'ready') { p.holding = false; this.all(); return null; }
    if (this.phase === 'countdown') { p.holding = false; this.quietly(p); return null; }
    if (this.phase === 'auction') { this.stop(p, Math.min(now, this.auctionStart + p.bank)); return null; }
    return null;
  }

  setOnline(id, online, now) {
    const p = this.players[this.idx(id)];
    if (!p) return;
    p.online = online;
    if (!online) this.release(id, now, 'all');
    else if (this.phase === 'ready') this.maybeCountdown(now);
  }

  maybeCountdown(now) {
    if (this.phase !== 'ready') return;
    const need = this.players.filter((p) => this.eligible(p));
    if (need.length && need.every((p) => this.lit(p))) this.beginCountdown(now);
  }

  beginCountdown(now) {
    this.phase = 'countdown';
    this.phaseEnd = now + this.countdownMs;
    for (const p of this.players) {
      p.pressAt = null;
      if (p.bot && p.holding) {
        p.plan = this.botPlan(p);
        p.releaseAt = p.plan === 'sit' ? now + Math.floor(this.countdownMs * (0.3 + this.rand() * 0.5)) : null;
        // A sitting-out bot sometimes keeps its lantern lit with a fake hold.
        p.swapFake = p.plan === 'sit' && this.bluff && p.fakesLeft > 0 && this.rand() < 0.5;
      }
    }
    this.all();
    if (!this.players.some((p) => p.holding)) this.endRound(now);
  }

  beginAuction(t) {
    this.phase = 'auction';
    this.auctionStart = t;
    this.phaseEnd = null;
    for (const p of this.players) {
      p.inRound = p.holding;
      if (p.bot && p.holding) p.releaseAt = t + Math.min(p.plan, p.bank);
    }
    this.all();
    if (!this.players.some((p) => p.holding)) this.endRound(t);
  }

  stop(p, t) {
    const held = Math.max(0, Math.min(p.bank, t - this.auctionStart));
    p.held = held;
    p.bank -= held;
    p.holding = false;
    p.releaseAt = null;
    this.quietly(p);
    // Bots sometimes cover a real let-go with a fake hold for a few seconds.
    if (p.bot && this.bluff && p.fakesLeft > 0 && this.rand() < 0.35) this.botFake(p, t, t + 1000 + Math.floor(this.rand() * 6000));
    if (!this.players.some((q) => q.holding)) this.endRound(t);
  }

  endRound(t) {
    const bidders = this.players.filter((p) => p.inRound);
    let winner = null, best = -1, tie = false;
    for (const p of bidders) {
      if (p.held > best + TIE_MS) { best = p.held; winner = p; tie = false; } else if (Math.abs(p.held - best) <= TIE_MS) tie = true;
    }
    if (tie) winner = null;
    const value = this.value();
    if (winner) winner.gems += value;
    this.history.push({
      round: this.round, value,
      winner: winner ? this.idx(winner.id) : null,
      tie: tie && bidders.length > 0,
      bidders: bidders.length,
      winTime: winner ? winner.held : tie ? best : null,
      times: this.players.map((p) => (p.inRound ? p.held : null)),
    });
    for (const p of this.players) { p.holding = false; p.releaseAt = null; p.fake = false; p.fakeOffAt = null; }
    this.auctionStart = null;
    const noSand = !this.players.some((p) => p.bank > 0);
    if (this.round >= this.rounds || noSand) {
      this.phase = 'over';
      this.phaseEnd = null;
      this.finished = true;
    } else {
      this.phase = 'result';
      this.phaseEnd = t + this.resultMs;
    }
    this.all();
  }

  botFake(p, t, until) {
    if (this.pressFake(p, t) === null && p.fake) p.fakeOffAt = until;
  }

  // How long a bot means to hold this round, or 'sit' to drop out during the countdown.
  botPlan(p) {
    const left = this.rounds - this.round + 1;
    const r = this.rand;
    if (left === 1) return p.bank; // nothing to save it for
    const share = p.bank / left;
    const behind = Math.max(0, ...this.players.map((q) => q.gems)) - p.gems;
    let sitOdds, mult;
    if (p.bot === 'gambler') { sitOdds = 0.35; mult = 1.4 + r() * 1.8; }
    else if (p.bot === 'patient') { sitOdds = left > this.rounds / 2 ? 0.5 : 0.15; mult = 1.1 + r() * 1.4; }
    else { sitOdds = 0.12; mult = 0.6 + r() * 0.9; }
    if (behind >= 2 && left <= 3) { sitOdds = 0; mult += 0.8; }
    if (r() < sitOdds) return 'sit';
    return Math.max(300, Math.min(p.bank, Math.round(share * mult + r() * 800)));
  }

  get deadline() {
    if (this.finished) return null;
    let t = this.phaseEnd ?? Infinity;
    for (const p of this.players) {
      if (this.phase === 'ready' && p.pressAt != null && !p.holding) t = Math.min(t, p.pressAt);
      if ((this.phase === 'countdown' || this.phase === 'auction') && p.holding && p.releaseAt != null) t = Math.min(t, p.releaseAt);
      if (this.phase === 'auction' && p.holding) t = Math.min(t, this.auctionStart + p.bank);
      if ((this.phase === 'countdown' || this.phase === 'auction') && p.fake && p.fakeOffAt != null) t = Math.min(t, p.fakeOffAt);
    }
    return t === Infinity ? null : t;
  }

  // Run every timed event up to `now`, in order. Returns true if anything happened.
  tick(now) {
    let any = false;
    for (let guard = 0; guard < 500; guard++) {
      const t = this.deadline;
      if (t == null || t > now) break;
      any = true;
      this.step(t);
    }
    return any;
  }

  step(t) {
    if (this.phase === 'ready') {
      for (const p of this.players) if (p.pressAt != null && p.pressAt <= t && !p.holding && this.eligible(p)) { p.holding = true; p.pressAt = null; this.all(); }
      this.maybeCountdown(t);
      if (this.phase === 'ready' && t >= this.phaseEnd) this.beginCountdown(t);
    } else if (this.phase === 'countdown') {
      for (const p of this.players) {
        if (p.holding && p.releaseAt != null && p.releaseAt <= t) {
          p.holding = false; p.releaseAt = null; this.quietly(p);
          if (p.swapFake) this.botFake(p, t, this.phaseEnd + 2000 + Math.floor(this.rand() * 10000));
        }
        if (p.fake && p.fakeOffAt != null && p.fakeOffAt <= t) { p.fake = false; p.fakeOffAt = null; this.all(); }
      }
      if (t >= this.phaseEnd) this.beginAuction(this.phaseEnd);
    } else if (this.phase === 'auction') {
      for (const p of this.players) if (p.fake && p.fakeOffAt != null && p.fakeOffAt <= t) { p.fake = false; p.fakeOffAt = null; this.all(); }
      // Earliest stopper first (a bot letting go, or someone's sand running out).
      let first = null, at = Infinity;
      for (const p of this.players) {
        if (!p.holding) continue;
        const e = Math.min(p.releaseAt ?? Infinity, this.auctionStart + p.bank);
        if (e < at) { at = e; first = p; }
      }
      if (first && at <= t) this.stop(first, at);
    } else if (this.phase === 'result') {
      if (t >= this.phaseEnd) this.startRound(t);
    }
  }

  // What one viewer may see. Others' holds are only shown while getting ready.
  state(viewerId) {
    const seat = this.idx(viewerId);
    const over = this.phase === 'over';
    const r = this.o.reveal;
    const history = this.history.map((h) => ({
      round: h.round, value: h.value, winner: h.winner, tie: h.tie,
      winTime: over || r !== 'winner' ? h.winTime : null,
      times: over || r === 'all' ? h.times : null,
      bidders: over || r === 'all' ? h.bidders : null,
      mine: seat >= 0 ? h.times[seat] : null,
    }));
    const showBanks = over || this.o.banks === 'shown';
    const order = over ? this.ranking() : null;
    return {
      phase: this.phase, round: this.round, rounds: this.rounds, value: this.value(),
      phaseEnd: this.phaseEnd, auctionStart: this.auctionStart, bankMs: this.bankMs,
      options: { reveal: r, banks: this.o.banks, clock: this.o.clock, finalDouble: this.o.finalDouble, countdownSec: this.o.countdownSec, bluff: this.o.bluff || 'off' },
      players: this.players.map((p, i) => ({
        name: p.name, bot: !!p.bot, online: p.bot ? true : p.online, gems: p.gems,
        ready: this.phase === 'ready' ? this.lit(p) : null,
        lit: this.bluff && ['ready', 'countdown', 'auction'].includes(this.phase) ? this.lit(p) : null,
        bank: showBanks || i === seat ? p.bank : null,
        place: order ? order.find((x) => x.i === i).place : null,
      })),
      me: seat >= 0 ? (() => { const p = this.players[seat]; return { holding: p.holding, inRound: p.inRound, bank: p.bank, held: p.held, fake: p.fake, fakesLeft: p.fakesLeft === Infinity ? null : p.fakesLeft, fakeFree: p.fakeRound === this.round }; })() : null,
      history,
    };
  }

  ranking() {
    const rows = this.players.map((p, i) => ({ i, gems: p.gems, bank: p.bank }));
    rows.sort((a, b) => b.gems - a.gems || b.bank - a.bank);
    rows.forEach((row, k) => { row.place = k > 0 && rows[k - 1].gems === row.gems && rows[k - 1].bank === row.bank ? rows[k - 1].place : k + 1; });
    return rows;
  }
}

module.exports = { LastGrain, OPTIONS, DEFAULTS };
