'use strict';
// Twenty or One: a betting game where each player builds an equation from their
// cards and aims for 20 (high) or 1 (low). Chips only, no real money.

const COLORS = ['Stone', 'Bronze', 'Silver', 'Gold']; // rank 0..3
const BASE_OPS = ['+', '-', '/'];

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeDeck(rand) {
  const deck = [];
  let id = 0;
  for (let v = 0; v <= 10; v++) for (let c = 0; c < 4; c++) deck.push({ id: id++, kind: 'num', value: v, color: c });
  for (let k = 0; k < 4; k++) deck.push({ id: id++, kind: 'x' });
  for (let k = 0; k < 4; k++) deck.push({ id: id++, kind: 'root' });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  return deck;
}

// Operators a player holds: + - / plus one * per multiply card, which replaces
// one of the base operators (the player picks which when building).
function opPool(specials) {
  const xs = specials.filter((c) => c.kind === 'x').length;
  return { base: BASE_OPS.slice(), times: xs };
}

// Check an equation and return { value } or { error }.
// eq: { order: [4 number card ids], ops: [3 of '+','-','/','*'], roots: [card ids] }
function evaluate(hand, eq) {
  if (!eq || !Array.isArray(eq.order) || !Array.isArray(eq.ops) || !Array.isArray(eq.roots)) return { error: 'Incomplete equation' };
  const nums = hand.numbers;
  if (eq.order.length !== nums.length || new Set(eq.order).size !== nums.length || !eq.order.every((id) => nums.some((n) => n.id === id))) {
    return { error: 'Use each number card exactly once' };
  }
  const xs = hand.specials.filter((c) => c.kind === 'x').length;
  const rootsHeld = hand.specials.filter((c) => c.kind === 'root').length;
  if (eq.ops.length !== nums.length - 1 || !eq.ops.every((o) => ['+', '-', '/', '*'].includes(o))) return { error: 'Pick an operator for each gap' };
  const timesUsed = eq.ops.filter((o) => o === '*').length;
  if (timesUsed !== xs) return { error: `Use your × card${xs === 1 ? '' : 's'} (${xs})` };
  const baseUsed = eq.ops.filter((o) => o !== '*');
  if (new Set(baseUsed).size !== baseUsed.length) return { error: 'Each of + − ÷ can be used at most once' };
  if (eq.roots.length !== rootsHeld || new Set(eq.roots).size !== eq.roots.length || !eq.roots.every((id) => eq.order.includes(id))) {
    return { error: `Put your √ card${rootsHeld === 1 ? '' : 's'} on ${rootsHeld} different number${rootsHeld === 1 ? '' : 's'}` };
  }
  const vals = eq.order.map((id) => {
    const v = nums.find((n) => n.id === id).value;
    return eq.roots.includes(id) ? Math.sqrt(v) : v;
  });
  // × and ÷ first, left to right, then + and −.
  const terms = [vals[0]];
  const addOps = [];
  for (let i = 0; i < eq.ops.length; i++) {
    const o = eq.ops[i], v = vals[i + 1];
    if (o === '*') terms[terms.length - 1] *= v;
    else if (o === '/') { if (v === 0) return { error: 'You can\'t divide by zero' }; terms[terms.length - 1] /= v; }
    else { addOps.push(o); terms.push(v); }
  }
  let value = terms[0];
  addOps.forEach((o, i) => { value = o === '+' ? value + terms[i + 1] : value - terms[i + 1]; });
  return { value };
}

const cardKey = (c) => c.value * 4 + c.color; // unique rank for tie-breaks

class TwentyOrOne {
  constructor(players, { startChips = 20, maxHands = 12, actSec = 45, buildSec = 120, resultSec = 12, seed } = {}) {
    this.players = players.map((p) => ({ id: p.id, name: p.name, chips: startChips, out: false }));
    this.maxHands = maxHands;
    this.ms = { act: actSec * 1000, build: buildSec * 1000, result: resultSec * 1000 };
    this.rand = mulberry32(seed ?? Math.floor(Math.random() * 2 ** 31));
    this.handNo = 0;
    this.dealer = -1;
    this.carry = 0;
    this.finished = false;
    this.phase = 'idle';
    this.deadline = null;
    this.result = null;
    this.log = [];
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  inHand() { return this.players.filter((p) => p.hand && !p.hand.folded); }
  say(s) { this.log.push(s); this.log = this.log.slice(-12); }

  startHand(now) {
    for (const p of this.players) if (p.chips <= 0) p.out = true;
    const alive = this.players.filter((p) => !p.out);
    if (alive.length < 2 || this.handNo >= this.maxHands) return this.finish();
    this.handNo++;
    this.deck = makeDeck(this.rand);
    do this.dealer = (this.dealer + 1) % this.players.length; while (this.players[this.dealer].out);
    this.pot = this.carry; this.carry = 0;
    for (const p of this.players) {
      p.hand = null;
      if (p.out) continue;
      p.chips -= 1; this.pot += 1; // ante
      p.hand = { numbers: [], specials: [], hiddenId: null, folded: false, bet: 0, eq: null, side: null };
    }
    for (const p of alive) this.dealSlot(p, true);
    for (let k = 0; k < 2; k++) for (const p of alive) this.dealSlot(p, false);
    this.say(`Hand ${this.handNo}: everyone antes 1`);
    this.street = 1;
    this.startBetting(now);
  }

  // Deal one number card, handing over any × or √ drawn on the way (face up).
  dealSlot(p, hidden) {
    for (;;) {
      const c = this.deck.pop();
      if (c.kind !== 'num') { p.hand.specials.push(c); continue; }
      p.hand.numbers.push(c);
      if (hidden) p.hand.hiddenId = c.id;
      return;
    }
  }

  startBetting(now) {
    const live = this.inHand();
    for (const p of live) p.hand.bet = 0;
    this.currentBet = 0;
    // Nobody may put in more this round than the smallest stack still in the hand.
    this.cap = Math.min(...live.map((p) => p.chips));
    this.needToAct = new Set(live.map((p) => p.id));
    this.phase = 'betting';
    this.turn = this.dealer;
    this.advanceTurn(now);
  }

  advanceTurn(now) {
    if (this.inHand().length === 1) return this.winUncontested(now);
    if (this.needToAct.size === 0) return this.endBetting(now);
    const n = this.players.length;
    for (let k = 1; k <= n; k++) {
      const i = (this.turn + k) % n;
      if (this.needToAct.has(this.players[i].id)) { this.turn = i; this.deadline = now + this.ms.act; return; }
    }
  }

  // action: { type: 'check'|'call'|'bet'|'fold', amount } ; bet amount = total for this round.
  act(id, action, now) {
    if (this.phase !== 'betting') return 'Not betting now';
    const i = this.idx(id);
    if (i !== this.turn) return 'Not your turn';
    const p = this.players[i], h = p.hand;
    const type = action && action.type;
    const toCall = this.currentBet - h.bet;
    if (type === 'fold') {
      h.folded = true; this.needToAct.delete(id); this.say(`${p.name} folds`);
    } else if (type === 'check') {
      if (toCall > 0) return 'You need to call or fold';
      this.needToAct.delete(id); this.say(`${p.name} checks`);
    } else if (type === 'call') {
      if (toCall <= 0) return 'Nothing to call';
      p.chips -= toCall; h.bet += toCall; this.pot += toCall;
      this.needToAct.delete(id); this.say(`${p.name} calls ${toCall}`);
    } else if (type === 'bet') {
      const to = Number(action.amount);
      if (!Number.isInteger(to) || to <= this.currentBet) return `Bet more than ${this.currentBet}`;
      if (to > this.cap) return `The most anyone can bet this round is ${this.cap}`;
      const add = to - h.bet;
      p.chips -= add; h.bet = to; this.pot += add;
      this.say(`${p.name} ${this.currentBet ? 'raises' : 'bets'} to ${to}`);
      this.currentBet = to;
      this.needToAct = new Set(this.inHand().map((x) => x.id).filter((x) => x !== id));
    } else return 'Unknown action';
    this.advanceTurn(now);
    return null;
  }

  endBetting(now) {
    if (this.street === 1) {
      this.street = 2;
      for (const p of this.inHand()) this.dealSlot(p, false);
      this.say('One more card each');
      return this.startBetting(now);
    }
    this.phase = 'build';
    this.turn = -1;
    this.deadline = now + this.ms.build;
    this.say('Build your equations and pick high or low');
  }

  // eq: { order, ops, roots }, side: 'high' | 'low'
  submit(id, eq, side, now) {
    if (this.phase !== 'build') return 'Not building now';
    const p = this.players[this.idx(id)];
    if (!p || !p.hand || p.hand.folded) return 'You are not in this hand';
    if (side !== 'high' && side !== 'low') return 'Pick high or low';
    const r = evaluate(p.hand, eq);
    if (r.error) return r.error;
    p.hand.eq = { order: eq.order.slice(), ops: eq.ops.slice(), roots: eq.roots.slice(), value: r.value };
    p.hand.side = side;
    if (this.inHand().every((x) => x.hand.eq)) this.showdown(now);
    return null;
  }

  unsubmit(id) {
    if (this.phase !== 'build') return 'Not building now';
    const p = this.players[this.idx(id)];
    if (!p || !p.hand) return 'You are not in this hand';
    p.hand.eq = null; p.hand.side = null;
    return null;
  }

  winUncontested(now) {
    const w = this.inHand()[0];
    w.chips += this.pot;
    this.result = { uncontested: true, payouts: { [this.idx(w.id)]: this.pot }, pot: this.pot, rows: [] };
    this.say(`${w.name} wins ${this.pot} (everyone else folded)`);
    this.pot = 0;
    this.phase = 'result';
    this.turn = -1;
    this.deadline = now + this.ms.result;
  }

  showdown(now) {
    const live = this.inHand();
    for (const p of live) if (!p.hand.eq) { p.hand.folded = true; this.say(`${p.name} ran out of time and folds`); }
    const shown = this.inHand();
    const pick = (side) => {
      const target = side === 'high' ? 20 : 1;
      const group = shown.filter((p) => p.hand.side === side);
      if (!group.length) return null;
      const tie = (p) => side === 'high'
        ? Math.max(...p.hand.numbers.map(cardKey))
        : -Math.min(...p.hand.numbers.map((c) => c.value * 4 + (3 - c.color)));
      group.sort((a, b) => Math.abs(a.hand.eq.value - target) - Math.abs(b.hand.eq.value - target) || tie(b) - tie(a));
      return group[0];
    };
    const hi = pick('high'), lo = pick('low');
    const payouts = {};
    const pot = this.pot;
    if (!hi && !lo) { this.carry = pot; this.say(`No equations: ${pot} carries to the next hand`); }
    else if (hi && lo) {
      const hiShare = Math.ceil(pot / 2);
      payouts[this.idx(hi.id)] = (payouts[this.idx(hi.id)] || 0) + hiShare;
      payouts[this.idx(lo.id)] = (payouts[this.idx(lo.id)] || 0) + (pot - hiShare);
    } else payouts[this.idx((hi || lo).id)] = pot;
    for (const [pi, amt] of Object.entries(payouts)) {
      const p = this.players[pi];
      p.chips += amt;
      this.say(`${p.name} wins ${amt}`);
    }
    this.pot = 0;
    this.result = {
      pot,
      payouts,
      highWinner: hi ? this.idx(hi.id) : null,
      lowWinner: lo ? this.idx(lo.id) : null,
      rows: shown.map((p) => ({ seat: this.idx(p.id), side: p.hand.side, value: p.hand.eq.value, text: this.eqText(p.hand) })),
    };
    this.phase = 'result';
    this.deadline = now + this.ms.result;
  }

  eqText(h) {
    const sym = { '+': '+', '-': '−', '/': '÷', '*': '×' };
    const n = (id) => { const c = h.numbers.find((x) => x.id === id); return h.eq.roots.includes(id) ? `√${c.value}` : `${c.value}`; };
    return h.eq.order.map((id, i) => (i ? ` ${sym[h.eq.ops[i - 1]]} ` : '') + n(id)).join('');
  }

  finish() {
    this.finished = true;
    this.phase = 'over';
    this.deadline = null;
    this.turn = -1;
    for (const p of this.players) p.hand = null;
  }

  // Timers: auto-check or fold on a slow bettor, end the build phase, move past results.
  tick(now) {
    if (this.finished || this.deadline === null || now < this.deadline) return false;
    if (this.phase === 'betting') {
      const p = this.players[this.turn];
      this.act(p.id, { type: this.currentBet > p.hand.bet ? 'fold' : 'check' }, now);
      return true;
    }
    if (this.phase === 'build') { this.showdown(now); return true; }
    if (this.phase === 'result') { this.startHand(now); return true; }
    return false;
  }

  // What viewer may see: other players' hidden cards stay hidden until showdown.
  state(viewerId) {
    const reveal = this.phase === 'result' && this.result && !this.result.uncontested;
    const card = (c, hide) => (hide ? { id: -1, kind: 'hidden' } : c);
    return {
      handNo: this.handNo,
      maxHands: this.maxHands,
      phase: this.phase,
      deadline: this.deadline,
      turn: this.turn,
      dealer: this.dealer,
      pot: this.pot || 0,
      carry: this.carry,
      currentBet: this.currentBet || 0,
      cap: this.cap || 0,
      street: this.street || 0,
      finished: this.finished,
      log: this.log,
      result: this.phase === 'result' ? this.result : null,
      players: this.players.map((p) => {
        const h = p.hand;
        const mine = p.id === viewerId;
        const showAll = mine || (reveal && h && !h.folded);
        return {
          name: p.name,
          chips: p.chips,
          out: p.out,
          inHand: !!h,
          folded: h ? h.folded : false,
          bet: h ? h.bet : 0,
          submitted: h ? !!h.eq : false,
          numbers: h ? h.numbers.map((c) => card(c, !showAll && c.id === h.hiddenId)) : [],
          hiddenId: mine && h ? h.hiddenId : null,
          specials: h ? h.specials : [],
          side: h && (mine || reveal) ? h.side : null,
          eq: h && mine ? h.eq : null,
        };
      }),
    };
  }
}

module.exports = { TwentyOrOne, evaluate, makeDeck, mulberry32, COLORS };
