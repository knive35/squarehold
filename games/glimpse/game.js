'use strict';
// Glimpse: a memory poker game. Sixteen cards are shown face up for a few seconds, then turned
// over. Three shared cards (the river) are dealt. Everyone secretly picks two face-down cards
// from memory; the best five-card poker hand (river + your two) wins the deal.
// Table mode: everyone plays every deal, first to the target wins.
// Ladder mode: players are ranked, the bottom two duel, the winner climbs one duel at a time
// until they lose. The game ends when a streak leaves the same two players at the bottom.

const L = require('./public/logic');

const OPTIONS = {
  mode: ['table', 'ladder'],
  target: [3, 5, 7],
  seed: ['deal', 'random'],
  cards: [12, 16, 20],
  glimpseSec: [10, 20, 30],
  pickSec: [30, 60, 90],
  river: ['after', 'before'],
  peeks: [0, 1, 2],
  ties: ['none', 'split'],
  bots: [0, 1, 2, 3, 4, 5, 6, 7],
  skill: ['easy', 'normal', 'sharp'],
};
const DEFAULTS = { mode: 'table', target: 5, seed: 'deal', cards: 16, glimpseSec: 20, pickSec: 60, river: 'after', peeks: 0, ties: 'none', bots: 0, skill: 'normal' };
const MAX_PLAYERS = 8;
const BOT_NAMES = ['Madame Iris', 'Old Lantern', 'The Owl', 'Velvet', 'Mirror Jack', 'Quill', 'Nocturne'];
// Chance a bot remembers a card right, or remembers it wrong (otherwise it forgot it).
const SKILL = { easy: { keep: 0.42, wrong: 0.3, peek: 0.3 }, normal: { keep: 0.66, wrong: 0.16, peek: 0.6 }, sharp: { keep: 0.88, wrong: 0.05, peek: 0.9 } };
const MAX_REPLAYS = 2; // a duel drawn this many times again goes to the higher-ranked player

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Glimpse {
  constructor(humans, opts = {}) {
    const o = { ...DEFAULTS, ...opts };
    this.rand = mulberry32(o.seed_ ?? Math.floor(Math.random() * 2 ** 31));
    this.readyMs = o.readyMs ?? 3500;
    this.revealMs = o.revealMs ?? 10000;
    const mk = (p) => ({ id: p.id, name: p.name, bot: !!p.bot, online: true, points: 0, wins: 0, played: 0, peeksLeft: o.peeks, botAt: null, mem: null });
    this.players = humans.slice(0, MAX_PLAYERS).map(mk);
    for (let b = 0; b < (o.bots || 0) && this.players.length < MAX_PLAYERS; b++) this.players.push(mk({ id: `bot${b}`, name: BOT_NAMES[b % BOT_NAMES.length], bot: true }));
    if (o.mode === 'ladder' && this.players.length < 3) o.mode = 'table'; // a ladder needs three rungs
    this.o = o;
    this.dealNo = 0;
    this.phase = 'idle';
    this.phaseEnd = null;
    this.deal = null;
    this.last = null; // result of the last deal
    this.log = [];
    this.finished = false;
    this.ladder = null; // seats, top first
    this.streak = null; // { challenger, opponent, first, bottom: [a, b], replays }
    this.streaks = 0;
    this.duels = [];
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  say(text) { this.log.push({ deal: this.dealNo, text }); if (this.log.length > 150) this.log.shift(); }
  shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  start(now) {
    if (this.o.mode === 'ladder') {
      this.ladder = this.shuffle(this.players.map((_, i) => i));
      this.stage = this.o.seed === 'deal' ? 'seed' : 'duel';
      if (this.stage === 'duel') { this.newStreak(); this.say(`The ladder is drawn by lot: ${this.ladder.map((s) => this.players[s].name).join(', ')}.`); }
    } else this.stage = 'table';
    this.newDeal(now);
    if (this.stage === 'seed') this.say('Seeding deal: everyone plays, and the hands set the ladder.');
  }

  // ---------- ladder ----------
  bottomPair() { const n = this.ladder.length; return [this.ladder[n - 1], this.ladder[n - 2]].sort((a, b) => a - b); }
  newStreak() {
    const n = this.ladder.length;
    this.streaks++;
    this.streak = { challenger: this.ladder[n - 1], opponent: this.ladder[n - 2], first: true, replays: 0 };
    this.lastBottom = this.bottomPair();
  }

  // ---------- deals ----------
  newDeal(now) {
    this.dealNo++;
    const cards = this.shuffle(L.deck());
    const n = this.o.cards;
    const playing = this.stage === 'duel' ? [this.streak.challenger, this.streak.opponent].sort((a, b) => a - b) : this.players.map((_, i) => i);
    this.deal = {
      board: cards.slice(0, n),
      river: cards.slice(n, n + 3),
      playing,
      sel: {}, // seat -> [i, j] (current choice)
      locked: {}, // seat -> true
      peeked: {}, // seat -> [positions]
      ready: {},
    };
    for (const p of this.players) { p.botAt = null; p.mem = null; }
    this.phase = 'ready';
    this.phaseEnd = now + this.readyMs;
    if (this.stage === 'duel') {
      const [c, d] = [this.streak.challenger, this.streak.opponent];
      this.say(`Duel: ${this.players[c].name} (#${this.ladder.indexOf(c) + 1}) against ${this.players[d].name} (#${this.ladder.indexOf(d) + 1}).`);
    }
  }

  plays(s) { return !!this.deal && this.deal.playing.includes(s); }

  beginGlimpse(now) {
    this.phase = 'glimpse';
    this.phaseEnd = now + this.o.glimpseSec * 1000;
    // Bots study the board now: each card is kept, misremembered or lost.
    const sk = SKILL[this.o.skill] || SKILL.normal;
    for (const s of this.deal.playing) {
      const p = this.players[s];
      if (!p.bot) continue;
      p.mem = this.deal.board.map((c) => {
        const x = this.rand();
        if (x < sk.keep) return c;
        if (x < sk.keep + sk.wrong) return { r: 2 + Math.floor(this.rand() * 13), s: L.SUITS[Math.floor(this.rand() * 4)] };
        return null;
      });
      this.deal.ready[s] = true;
    }
  }

  beginPick(now) {
    this.phase = 'pick';
    this.phaseEnd = now + this.o.pickSec * 1000;
    for (const s of this.deal.playing) {
      const p = this.players[s];
      if (p.bot) p.botAt = now + 2500 + this.rand() * Math.min(this.o.pickSec * 400, 14000);
    }
  }

  ready(id, now) {
    const s = this.idx(id);
    if (!this.plays(s)) return 'You are not in this deal';
    if (this.phase !== 'glimpse') return 'Not now';
    this.deal.ready[s] = true;
    if (this.allIn((x) => this.deal.ready[x])) this.beginPick(now);
    return null;
  }

  // Everyone who can still act has done so (players who are away don't hold the table up).
  allIn(done) {
    return this.deal.playing.every((s) => done(s) || (!this.players[s].bot && !this.players[s].online));
  }

  pick(id, msg, now) {
    const s = this.idx(id);
    if (!this.plays(s)) return 'You are not in this deal';
    if (this.phase !== 'pick') return 'Not now';
    if (this.deal.locked[s]) return 'Your picks are locked';
    const c = Array.isArray(msg.cards) ? msg.cards.map(Number) : [];
    const n = this.deal.board.length;
    if (c.length > 2 || new Set(c).size !== c.length || c.some((x) => !Number.isInteger(x) || x < 0 || x >= n)) return 'Pick two different cards';
    this.deal.sel[s] = c;
    if (msg.lock) {
      if (c.length !== 2) return 'Pick two cards first';
      this.deal.locked[s] = true;
      if (this.allIn((x) => this.deal.locked[x])) this.reveal(now);
    }
    return null;
  }

  peek(id, msg, now) {
    const s = this.idx(id);
    if (!this.plays(s)) return 'You are not in this deal';
    if (this.phase !== 'pick') return 'Peeks are for after the cards turn over';
    if (this.deal.locked[s]) return 'Your picks are locked';
    const p = this.players[s];
    if (p.peeksLeft <= 0) return 'No peeks left';
    const i = Number(msg.card);
    if (!Number.isInteger(i) || i < 0 || i >= this.deal.board.length) return 'Pick a card to peek at';
    const mine = (this.deal.peeked[s] ||= []);
    if (mine.includes(i)) return 'You already peeked at that card';
    mine.push(i);
    p.peeksLeft--;
    if (p.mem) p.mem[i] = this.deal.board[i];
    this.say(`${p.name} peeks at a card.`);
    return null;
  }

  reveal(now) {
    const d = this.deal;
    for (const p of this.players) p.botAt = null;
    // A full choice that wasn't locked in time still counts.
    const hands = {};
    for (const s of d.playing) {
      const sel = d.sel[s];
      this.players[s].played++;
      if (!sel || sel.length !== 2) continue;
      const five = [...d.river, d.board[sel[0]], d.board[sel[1]]];
      const value = L.evaluate(five);
      hands[s] = { picks: sel, value, text: L.describe(value) };
    }
    const seats = Object.keys(hands).map(Number);
    let top = [];
    for (const s of seats) {
      if (!top.length) top = [s];
      else {
        const c = L.cmp(hands[s].value, hands[top[0]].value);
        if (c > 0) top = [s]; else if (c === 0) top.push(s);
      }
    }
    const best = L.bestPicks(d.board, d.river);
    const res = { deal: this.dealNo, stage: this.stage, hands, top, best: { picks: best.picks, text: L.describe(best.value), value: best.value }, winner: null, draw: false, note: '' };
    const names = (xs) => xs.map((s) => this.players[s].name).join(' & ');
    for (const s of d.playing) if (!hands[s]) this.say(`${this.players[s].name} picked nothing.`);
    if (!top.length) { res.draw = true; this.say('Nobody made a hand: no winner.'); }

    if (this.stage === 'table') {
      if (top.length === 1) { res.winner = top[0]; this.award(top[0]); this.say(`${this.players[top[0]].name} wins the deal: ${hands[top[0]].text}.`); }
      else if (top.length > 1) {
        res.draw = true;
        if (this.o.ties === 'split') { for (const s of top) this.award(s); this.say(`Tie on ${hands[top[0]].text}: ${names(top)} each score.`); }
        else this.say(`Tie on ${hands[top[0]].text} between ${names(top)}: nobody scores.`);
      }
    } else if (this.stage === 'seed') {
      // Order by hand; no hand goes last; ties keep the drawn order.
      const pos = new Map(this.ladder.map((s, i) => [s, i]));
      this.ladder.sort((a, b) => {
        const ha = hands[a], hb = hands[b];
        if (ha && hb) return L.cmp(hb.value, ha.value) || pos.get(a) - pos.get(b);
        if (ha || hb) return ha ? -1 : 1;
        return pos.get(a) - pos.get(b);
      });
      if (top.length) { this.award(top[0], false); }
      res.note = 'seed';
      this.say(`The ladder is set: ${this.ladder.map((s, i) => `${i + 1}. ${this.players[s].name}`).join(', ')}.`);
    } else {
      const st = this.streak;
      const [c, o] = [st.challenger, st.opponent];
      let win = top.length === 1 ? top[0] : null;
      if (win == null) {
        st.replays++;
        if (st.replays > MAX_REPLAYS) {
          win = this.ladder.indexOf(c) < this.ladder.indexOf(o) ? c : o;
          res.note = 'holds';
          this.say(`Drawn ${st.replays} times: ${this.players[win].name} holds the higher rung.`);
        } else {
          res.draw = true;
          res.note = 'replay';
          this.say(top.length ? `Both made ${hands[top[0]].text}: the duel is replayed.` : 'Neither made a hand: the duel is replayed.');
        }
      }
      if (win != null) {
        res.draw = false;
        res.winner = win;
        const lose = win === c ? o : c;
        this.award(win);
        this.duels.push({ deal: this.dealNo, win, lose });
        if (this.ladder.indexOf(win) > this.ladder.indexOf(lose)) {
          const a = this.ladder.indexOf(win), b = this.ladder.indexOf(lose);
          [this.ladder[a], this.ladder[b]] = [this.ladder[b], this.ladder[a]];
          this.say(`${this.players[win].name} beats ${this.players[lose].name}${hands[win] ? ` with ${hands[win].text}` : ''} and climbs to #${this.ladder.indexOf(win) + 1}.`);
        } else this.say(`${this.players[win].name} beats ${this.players[lose].name}${hands[win] ? ` with ${hands[win].text}` : ''} and holds #${this.ladder.indexOf(win) + 1}.`);
        const goesOn = st.first || win === c;
        const at = this.ladder.indexOf(win);
        if (goesOn && at > 0) {
          this.streak = { ...st, challenger: win, opponent: this.ladder[at - 1], first: false, replays: 0 };
          res.note = 'climb';
        } else {
          this.say(at === 0 && goesOn ? `${this.players[win].name} reaches the top of the ladder.` : `${this.players[c].name}'s climb ends.`);
          res.note = 'streakEnd';
          this.streak = null;
        }
      }
    }
    this.last = res;
    this.phase = 'reveal';
    this.phaseEnd = now + this.revealMs;
    this.checkEnd(now);
  }

  award(s, point = true) {
    const p = this.players[s];
    p.wins++;
    if (point) p.points++;
  }

  checkEnd() {
    if (this.stage === 'table') {
      const best = Math.max(...this.players.map((p) => p.points));
      const lead = this.players.filter((p) => p.points === best);
      const cap = this.o.target * 4 + 6;
      if ((best >= this.o.target && lead.length === 1) || this.dealNo >= cap) this.finish();
      return;
    }
    if (this.stage === 'seed') return; // the first streak is set up when the reveal ends
    if (this.streak) return;
    const now = this.bottomPair();
    const same = now[0] === this.lastBottom[0] && now[1] === this.lastBottom[1];
    if (same || this.streaks >= this.players.length + 3) this.finish();
  }

  // Called when a reveal ends and the game goes on.
  next(now) {
    if (this.stage === 'seed') { this.stage = 'duel'; this.newStreak(); }
    else if (this.stage === 'duel' && !this.streak) this.newStreak();
    this.newDeal(now);
  }

  finish() {
    this.phase = 'over';
    this.phaseEnd = null;
    this.finished = true;
    if (this.stage === 'table') {
      const best = Math.max(...this.players.map((p) => p.points));
      this.winners = this.players.map((_, i) => i).filter((i) => this.players[i].points === best);
      this.standing = this.players.map((_, i) => i).sort((a, b) => this.players[b].points - this.players[a].points || this.players[b].wins - this.players[a].wins);
      this.falls = [];
      this.say(this.winners.length > 1 ? `Shared win on ${best}: ${this.winners.map((i) => this.players[i].name).join(' & ')}.` : `${this.players[this.winners[0]].name} wins with ${best} deals.`);
    } else {
      this.winners = [this.ladder[0]];
      this.standing = this.ladder.slice();
      const n = this.ladder.length;
      this.falls = this.ladder.slice(n >= 6 ? n - 2 : n - 1);
      this.say(`The ladder settles. ${this.players[this.ladder[0]].name} is on top; ${this.falls.map((s) => this.players[s].name).join(' & ')} ${this.falls.length > 1 ? 'fall' : 'falls'}.`);
    }
  }

  setOnline(id, online, now) {
    const s = this.idx(id);
    if (s < 0) return;
    this.players[s].online = online;
    if (online || !this.deal || this.finished) return;
    if (this.phase === 'glimpse' && this.allIn((x) => this.deal.ready[x])) this.beginPick(now);
    else if (this.phase === 'pick' && this.allIn((x) => this.deal.locked[x])) this.reveal(now);
  }

  // ---------- clock ----------
  get deadline() {
    if (this.finished) return null;
    let t = this.phaseEnd ?? Infinity;
    if (this.phase === 'pick') for (const p of this.players) if (p.botAt != null) t = Math.min(t, p.botAt);
    return t === Infinity ? null : t;
  }

  tick(now) {
    for (let guard = 0; guard < 100 && !this.finished; guard++) {
      const t = this.deadline;
      if (t == null || t > now) return;
      if (this.phase === 'pick') {
        const s = this.players.findIndex((p) => p.botAt != null && p.botAt <= t && p.botAt < this.phaseEnd);
        if (s >= 0) { this.botGo(s, t); continue; }
      }
      if (this.phase === 'ready') this.beginGlimpse(t);
      else if (this.phase === 'glimpse') this.beginPick(t);
      else if (this.phase === 'pick') this.reveal(t);
      else if (this.phase === 'reveal') this.next(t);
    }
  }

  // ---------- bots ----------
  botGo(s, now) {
    const p = this.players[s];
    p.botAt = null;
    if (this.deal.locked[s]) return;
    const sk = SKILL[this.o.skill] || SKILL.normal;
    const mem = p.mem || this.deal.board.map(() => null);
    // Peek at a card it forgot, if it has a peek and feels like it.
    const lost = mem.map((c, i) => (c ? -1 : i)).filter((i) => i >= 0);
    if (p.peeksLeft > 0 && lost.length && this.rand() < sk.peek) this.peek(p.id, { card: lost[Math.floor(this.rand() * lost.length)] }, now);
    let pick = L.bestPicks(mem, this.deal.river);
    let cards = pick ? pick.picks : null;
    if (!cards) {
      const known = mem.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
      const all = this.shuffle(this.deal.board.map((_, i) => i));
      cards = [...new Set([...known, ...all])].slice(0, 2);
    }
    this.pick(p.id, { cards, lock: true }, now);
  }

  // ---------- view ----------
  state(id) {
    const me = this.idx(id);
    const d = this.deal;
    const open = this.phase === 'reveal' || this.phase === 'over';
    const board = !d || this.phase === 'ready' ? null
      : this.phase === 'glimpse' || open ? d.board
        : d.board.map((c, i) => ((d.peeked[me] || []).includes(i) ? c : null));
    const riverShown = d && (open || this.phase === 'pick' || (this.phase === 'glimpse' && this.o.river === 'before'));
    return {
      phase: this.phase,
      phaseEnd: this.phaseEnd,
      me,
      dealNo: this.dealNo,
      stage: this.stage,
      options: { ...this.o, seed_: undefined, readyMs: undefined, revealMs: undefined },
      size: this.o.cards,
      board,
      river: riverShown ? d.river : null,
      playing: d ? d.playing : [],
      ready: d ? d.playing.filter((s) => d.ready[s]) : [],
      locked: d ? d.playing.filter((s) => d.locked[s]) : [],
      mySel: d && me >= 0 ? d.sel[me] || [] : [],
      myLocked: !!(d && d.locked[me]),
      myPeeks: d && me >= 0 ? d.peeked[me] || [] : [],
      result: open || this.phase === 'ready' ? this.last : null,
      ladder: this.ladder,
      streak: this.streak ? { challenger: this.streak.challenger, opponent: this.streak.opponent, replays: this.streak.replays } : null,
      players: this.players.map((p) => ({ name: p.name, bot: p.bot, online: p.online, points: p.points, wins: p.wins, played: p.played, peeksLeft: p.peeksLeft })),
      log: this.log.slice(-60),
      winners: this.winners || null,
      standing: this.standing || null,
      falls: this.falls || null,
      finished: this.finished,
    };
  }
}

module.exports = { Glimpse, OPTIONS, DEFAULTS, MAX_PLAYERS, mulberry32 };
