'use strict';
// Omen Dice: cast three dice at a time, rank the casts, and foretell your own round score.
// Every player has nine bone dice (everyone sees them) and up to two veiled dice (only the
// owner sees them until they are cast). Each round everyone rolls, then secretly picks a moon
// card that foretells their round score. Then there are three casts: each player plays three
// of their own dice, the casts are ranked, and places score points. Two dice are left over.
// Foretell right and your round score doubles; a right New Moon (no points at all) pays a bonus.

const OPTIONS = {
  rounds: [3, 4, 6],
  veiled: [0, 1, 2],
  bonus: ['auto', 40, 25, 0],
  order: ['leader', 'sealed'],
  wrap: [false, true],
  turnSec: [30, 60, 90, 0],
  bots: [0, 1, 2, 3, 4, 5],
};
const DEFAULTS = { rounds: 4, veiled: 2, bonus: 'auto', order: 'leader', wrap: false, turnSec: 60, bots: 0 };
const MAX_PLAYERS = 6;
const WHITE = 9;
const CASTS = 3;
const BOT_NAMES = ['Sable', 'Old Mott', 'Juniper', 'Ivo', 'Madame Rue'];

// Points for 1st, 2nd, ... in one cast, by player count.
const LADDERS = { 2: [6, 0], 3: [6, 3, 0], 4: [6, 3, 1, 0], 5: [6, 3, 2, 1, 0], 6: [6, 4, 3, 2, 1, 0] };

// Moon cards: the round score each one foretells.
const MOONS = {
  new: { name: 'New Moon', text: 'no points', test: (x) => x === 0 },
  crescent: { name: 'Crescent', text: 'under 7', test: (x) => x > 0 && x < 7 },
  half: { name: 'Half Moon', text: '7 to 10', test: (x) => x >= 7 && x <= 10 },
  full: { name: 'Full Moon', text: 'over 10', test: (x) => x > 10 },
};
const MOON_IDS = Object.keys(MOONS);

const KINDS = ['single', 'pair', 'run', 'triple'];
const NAMES = { single: 'Single', pair: 'Pair', run: 'Run', triple: 'Triple' };

// Three dice to a ranked hand. key compares element by element, higher is better.
function evaluate(vals, wrap = false) {
  const v = [...vals].sort((a, b) => b - a);
  if (v[0] === v[2]) return { kind: 'triple', key: [3, v[0]], label: `Triple ${v[0]}s` };
  if (v[0] - v[1] === 1 && v[1] - v[2] === 1) return { kind: 'run', key: [2, v[0]], label: `Run to ${v[0]}` };
  if (wrap) {
    const s = v.join('');
    if (s === '651') return { kind: 'run', key: [2, 1], label: 'Run 5-6-1' };
    if (s === '621') return { kind: 'run', key: [2, 2], label: 'Run 6-1-2' };
  }
  if (v[0] === v[1] || v[1] === v[2]) {
    const pair = v[1], kick = v[0] === v[1] ? v[2] : v[0];
    return { kind: 'pair', key: [1, pair, kick], label: `Pair of ${pair}s` };
  }
  return { kind: 'single', key: [0, v[0], v[1], v[2]], label: `${v[0]} high` };
}
const cmpKey = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? -1) - (b[i] ?? -1); if (d) return d; } return 0; };

// Round score after the moon card: right card doubles it, a right New Moon pays the bonus.
function moonScore(pts, moon, bonus) {
  const hit = !!moon && MOONS[moon].test(pts);
  if (!hit) return { hit: false, score: pts };
  if (moon === 'new') return { hit: true, score: bonus };
  return { hit: true, score: pts * 2 };
}

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// How often a hand beats a rival's cast (ties count half). Used by bots. Rival casts are
// sampled once: roll 11 dice, then cast the best three, the next best, then the next; or,
// for a rival chasing the New Moon, the worst three each time. About 3 in 10 rivals go low.
const LOW_SHARE = 0.3;
const PCT = {};
function castPool(wrap, low) {
  const k = `pool${wrap}${low}`;
  if (PCT[k]) return PCT[k];
  const rand = mulberry32(low ? 777 : 12345);
  const pool = [];
  for (let n = 0; n < 800; n++) {
    let d = [...Array(11)].map(() => 1 + Math.floor(rand() * 6));
    for (let c = 0; c < 3; c++) {
      let best = null;
      for (let a = 0; a < d.length; a++) for (let b = a + 1; b < d.length; b++) for (let e = b + 1; e < d.length; e++) {
        const h = evaluate([d[a], d[b], d[e]], wrap);
        const x = low ? -1 : 1;
        if (!best || x * cmpKey(h.key, best.h.key) > 0) best = { h, idx: [a, b, e] };
      }
      pool.push(best.h.key);
      d = d.filter((_, i) => !best.idx.includes(i));
    }
  }
  return (PCT[k] = pool);
}
function percentile(vals, wrap) {
  const k = `${wrap ? 'w' : 'n'}${[...vals].sort().join('')}`;
  if (PCT[k] != null) return PCT[k];
  const mine = evaluate(vals, wrap).key;
  const vs = (pool) => { let s = 0; for (const o of pool) { const d = cmpKey(mine, o); s += d > 0 ? 1 : d === 0 ? 0.5 : 0; } return s / pool.length; };
  return (PCT[k] = (1 - LOW_SHARE) * vs(castPool(wrap, false)) + LOW_SHARE * vs(castPool(wrap, true)));
}

class OmenDice {
  constructor(humans, opts = {}) {
    const o = { ...DEFAULTS, ...opts };
    this.o = o;
    this.rand = mulberry32(o.seed ?? Math.floor(Math.random() * 2 ** 31));
    this.turnMs = o.turnSec * 1000;
    this.botMs = o.botMs ?? [900, 2000];
    this.revealMs = o.revealMs ?? 4200;
    this.roundMs = o.roundMs ?? 9000;
    const mk = (p) => ({ id: p.id, name: p.name, bot: !!p.bot, online: true, total: 0, dice: [], moon: null, pts: 0, cast: null, actAt: null, history: [] });
    this.players = humans.slice(0, MAX_PLAYERS).map(mk);
    for (let b = 0; b < (o.bots || 0) && this.players.length < MAX_PLAYERS; b++) this.players.push(mk({ id: `bot${b}`, name: BOT_NAMES[b % BOT_NAMES.length], bot: true }));
    const n = this.players.length;
    this.ladder = LADDERS[n] || LADDERS[4];
    // New Moon bonus: 'auto' scales it, since going pointless is easier with fewer rivals.
    this.bonus = o.bonus === 'auto' ? autoBonus(n) : o.bonus;
    this.round = 0;
    this.castNo = 0;
    this.phase = 'idle';
    this.order = [];
    this.turn = -1;
    this.phaseEnd = null;
    this.casts = []; // results of this round's finished casts
    this.roundResult = null;
    this.rounds = [];
    this.log = [];
    this.finished = false;
    // Seat order before anyone has scored: start from a random seat.
    const s0 = Math.floor(this.rand() * n);
    this.rank = [...Array(n)].map((_, i) => (s0 + i) % n);
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  say(text) { this.log.push({ round: this.round, text }); if (this.log.length > 120) this.log.shift(); }
  botDelay() { return this.botMs[0] + Math.floor(this.rand() * (this.botMs[1] - this.botMs[0])); }
  // When a waiting player will be acted for: bots think, offline players skip fast, others get the timer.
  dueFor(p, now) { return p.bot ? now + this.botDelay() : !p.online ? now + 600 : this.turnMs ? now + this.turnMs : null; }

  start(now) { this.startRound(now); }

  startRound(now) {
    this.round++;
    this.castNo = 0;
    this.casts = [];
    this.roundResult = null;
    const roll = () => 1 + Math.floor(this.rand() * 6);
    for (const p of this.players) {
      p.dice = [];
      for (let i = 0; i < WHITE; i++) p.dice.push({ v: roll(), kind: 'bone', used: false, shown: true });
      const veils = ['ruby', 'sapphire'].slice(0, this.o.veiled);
      for (const k of veils) p.dice.push({ v: roll(), kind: k, used: false, shown: false });
      p.moon = null; p.pts = 0; p.cast = null;
      p.actAt = this.dueFor(p, now);
    }
    this.phase = 'moon';
    this.turn = -1;
    this.phaseEnd = null;
    this.say(`Round ${this.round}: dice are rolled. Pick a moon.`);
  }

  chooseMoon(id, moon, now) {
    const s = this.idx(id);
    if (s < 0) return 'You are watching';
    if (this.phase !== 'moon') return 'Not the time for moon cards';
    if (!MOONS[moon]) return 'Pick a moon card';
    const p = this.players[s];
    if (p.moon) return 'Your moon is already set';
    p.moon = moon; p.actAt = null;
    if (this.players.every((q) => q.moon)) this.startCast(now);
    return null;
  }

  startCast(now) {
    this.castNo++;
    this.phase = 'cast';
    this.phaseEnd = null;
    this.order = this.rank.slice();
    for (const p of this.players) { p.cast = null; p.actAt = null; }
    if (this.o.order === 'leader') {
      this.turn = this.order[0];
      const p = this.players[this.turn];
      p.actAt = this.dueFor(p, now);
    } else {
      this.turn = -1;
      for (const p of this.players) p.actAt = this.dueFor(p, now);
    }
  }

  castDice(id, picks, now) {
    const s = this.idx(id);
    if (s < 0) return 'You are watching';
    if (this.phase !== 'cast') return 'Not the time to cast';
    const p = this.players[s];
    if (p.cast) return 'You already cast';
    if (this.o.order === 'leader' && this.turn !== s) return 'Wait for your turn';
    if (!Array.isArray(picks) || picks.length !== 3) return 'Pick exactly three dice';
    const ix = picks.map(Number);
    if (new Set(ix).size !== 3 || ix.some((i) => !Number.isInteger(i) || i < 0 || i >= p.dice.length || p.dice[i].used)) return 'Pick three of your unused dice';
    for (const i of ix) p.dice[i].used = true;
    p.cast = { at: now, dice: ix.slice().sort((a, b) => a - b) };
    p.actAt = null;
    if (this.o.order === 'leader') {
      const k = this.order.indexOf(s);
      if (k < this.order.length - 1) {
        this.turn = this.order[k + 1];
        const q = this.players[this.turn];
        q.actAt = this.dueFor(q, now);
        return null;
      }
    }
    if (this.players.every((q) => q.cast)) this.resolveCast(now);
    return null;
  }

  resolveCast(now) {
    const rows = this.players.map((p, seat) => {
      const vals = p.cast.dice.map((i) => p.dice[i].v);
      for (const i of p.cast.dice) p.dice[i].shown = true;
      return { seat, dice: p.cast.dice.map((i) => ({ v: p.dice[i].v, kind: p.dice[i].kind })), hand: evaluate(vals, this.o.wrap) };
    });
    // Rank; equal hands share the average of the places they cover.
    const sorted = rows.slice().sort((a, b) => cmpKey(b.hand.key, a.hand.key));
    let i = 0;
    while (i < sorted.length) {
      let j = i;
      while (j + 1 < sorted.length && cmpKey(sorted[j + 1].hand.key, sorted[i].hand.key) === 0) j++;
      let sum = 0;
      for (let k = i; k <= j; k++) sum += this.ladder[k];
      const pts = Math.floor((sum / (j - i + 1)) * 2) / 2; // shared, rounded down to a half point
      for (let k = i; k <= j; k++) { sorted[k].place = i + 1; sorted[k].pts = pts; sorted[k].tied = j > i; }
      i = j + 1;
    }
    for (const r of rows) this.players[r.seat].pts += r.pts;
    // Next cast's order: best hand first; ties go to the higher game total, then the old order.
    const prev = this.order.slice();
    this.rank = rows.slice().sort((a, b) => a.place - b.place
      || (this.players[b.seat].total + this.players[b.seat].pts) - (this.players[a.seat].total + this.players[a.seat].pts)
      || prev.indexOf(a.seat) - prev.indexOf(b.seat)).map((r) => r.seat);
    const res = { cast: this.castNo, order: prev, rows: rows.map((r) => ({ seat: r.seat, dice: r.dice, kind: r.hand.kind, label: r.hand.label, place: r.place, pts: r.pts, tied: r.tied })) };
    this.casts.push(res);
    const top = sorted.filter((r) => r.place === 1).map((r) => this.players[r.seat].name);
    this.say(`Cast ${this.castNo}: ${top.join(' & ')} ${top.length > 1 ? 'tie' : 'takes'} first with ${sorted[0].hand.label}.`);
    this.phase = 'reveal';
    this.turn = -1;
    this.phaseEnd = now + this.revealMs;
  }

  endRound(now) {
    for (const p of this.players) for (const d of p.dice) d.shown = true;
    const rows = this.players.map((p, seat) => {
      const m = moonScore(p.pts, p.moon, this.bonus);
      p.total += m.score;
      p.history.push(m.score);
      return { seat, moon: p.moon, pts: p.pts, hit: m.hit, score: m.score, total: p.total };
    });
    this.roundResult = { round: this.round, rows };
    this.rounds.push(this.roundResult);
    for (const r of rows) {
      const p = this.players[r.seat];
      this.say(`${p.name}: ${MOONS[r.moon].name}, ${fmt(r.pts)} point${r.pts === 1 ? '' : 's'}${r.hit ? (r.moon === 'new' ? `, foretold! +${r.score}` : `, foretold! Doubled to ${fmt(r.score)}`) : ''}.`);
    }
    this.phase = 'roundEnd';
    this.phaseEnd = now + this.roundMs;
  }

  finish() {
    this.phase = 'over';
    this.phaseEnd = null;
    this.finished = true;
    const best = Math.max(...this.players.map((p) => p.total));
    this.winners = this.players.map((p, i) => (p.total === best ? i : -1)).filter((i) => i >= 0);
    this.say(`${this.winners.map((i) => this.players[i].name).join(' & ')} ${this.winners.length > 1 ? 'share the win' : 'wins'} with ${fmt(best)}.`);
  }

  setOnline(id, online, now) {
    const s = this.idx(id);
    if (s < 0) return;
    const p = this.players[s];
    p.online = online;
    if (this.waitingOn(s)) p.actAt = this.dueFor(p, now);
  }

  waitingOn(s) {
    const p = this.players[s];
    if (this.phase === 'moon') return !p.moon;
    if (this.phase === 'cast') return !p.cast && (this.o.order !== 'leader' || this.turn === s);
    return false;
  }

  get deadline() {
    if (this.finished) return null;
    let t = this.phaseEnd ?? Infinity;
    for (let s = 0; s < this.players.length; s++) if (this.waitingOn(s) && this.players[s].actAt != null) t = Math.min(t, this.players[s].actAt);
    return t === Infinity ? null : t;
  }

  tick(now) {
    for (let guard = 0; guard < 200 && !this.finished; guard++) {
      const t = this.deadline;
      if (t == null || t > now) return;
      if (this.phaseEnd != null && this.phaseEnd <= t) {
        this.phaseEnd = null;
        if (this.phase === 'reveal') { if (this.castNo < CASTS) this.startCast(t); else this.endRound(t); }
        else if (this.phase === 'roundEnd') { if (this.round < this.o.rounds) this.startRound(t); else this.finish(); }
        continue;
      }
      const s = this.players.findIndex((p, i) => this.waitingOn(i) && p.actAt != null && p.actAt <= t);
      if (s < 0) return;
      const p = this.players[s];
      // Bots, and anyone whose time ran out, are played by the bot brain.
      if (this.phase === 'moon') this.chooseMoon(p.id, this.botMoon(s), t);
      else this.castDice(p.id, this.botCast(s), t);
    }
  }

  // ---------- bots ----------
  // Ways to split `idx` into `c` disjoint triples (the rest are left over), as lists of percentiles.
  plans(s, c) {
    const p = this.players[s];
    const free = p.dice.map((d, i) => i).filter((i) => !p.dice[i].used);
    const seen = new Map();
    const pc = (tri) => percentile(tri.map((i) => p.dice[i].v), this.o.wrap);
    const rec = (left, need, acc) => {
      if (need === 0) {
        const key = acc.map((a) => a.p).sort().join(',');
        if (!seen.has(key)) seen.set(key, acc.slice());
        return;
      }
      // The next triple's lowest die is left[skip]; the dice before it are left over.
      for (let skip = 0; skip < left.length; skip++) {
        if (left.length - skip < need * 3) break;
        const a = left[skip];
        const rest = left.slice(skip + 1);
        for (let x = 0; x < rest.length; x++) for (let y = x + 1; y < rest.length; y++) {
          const tri = [a, rest[x], rest[y]];
          rec(rest.filter((i) => !tri.includes(i)), need - 1, acc.concat({ tri, p: pc(tri) }));
        }
      }
    };
    rec(free, c, []);
    return [...seen.values()];
  }

  // Chance of each point total. Each cast is a list of chances to beat each rival.
  dist(casts) {
    const n = this.players.length, L = this.ladder;
    let d = new Map([[0, 1]]);
    for (const beats of casts) {
      // How many rivals this cast beats (one at a time, since the chances can differ).
      let k = [1];
      for (const q of beats) {
        const nk = Array(k.length + 1).fill(0);
        k.forEach((pr, j) => { nk[j] += pr * (1 - q); nk[j + 1] += pr * q; });
        k = nk;
      }
      const nd = new Map();
      for (const [a, pa] of d) k.forEach((pb, j) => { const t = a + L[n - 1 - j]; nd.set(t, (nd.get(t) || 0) + pa * pb); });
      d = nd;
    }
    return d;
  }

  value(casts, moon, cur) {
    let v = 0;
    for (const [t, pr] of this.dist(casts)) v += pr * moonScore(cur + t, moon, this.bonus).score;
    return v;
  }

  // Chances that this triple beats each rival in the current cast. A rival who has already
  // cast with every die showing is a sure win, loss or half; anyone else is a typical rival.
  beatsNow(s, tri) {
    const p = this.players[s];
    const vals = tri.map((i) => p.dice[i].v);
    const mine = evaluate(vals, this.o.wrap).key;
    const generic = percentile(vals, this.o.wrap);
    const out = [];
    this.players.forEach((q, i) => {
      if (i === s) return;
      const seen = this.o.order === 'leader' && q.cast && q.cast.dice.every((j) => q.dice[j].kind === 'bone');
      if (!seen) return out.push(generic);
      const d = cmpKey(mine, evaluate(q.cast.dice.map((j) => q.dice[j].v), this.o.wrap).key);
      out.push(d > 0 ? 1 : d === 0 ? 0.5 : 0);
    });
    return out;
  }

  // Pick the plan (and moon) worth the most. In a cast, each triple of each plan is tried as
  // the one to play now, against what rivals have already shown.
  best(s, moons) {
    const p = this.players[s];
    const rivals = this.players.length - 1;
    const now = this.phase === 'cast';
    const casts = now ? CASTS - this.castNo + 1 : CASTS;
    let top = null;
    for (const plan of this.plans(s, casts)) {
      const tries = now ? plan.map((_, k) => k) : [-1];
      for (const k of tries) {
        const cs = plan.map((x, j) => (j === k ? this.beatsNow(s, x.tri) : Array(rivals).fill(x.p)));
        for (const m of moons) {
          const v = this.value(cs, m, p.pts) * (0.9 + this.rand() * 0.2);
          if (!top || v > top.v) top = { v, tri: k >= 0 ? plan[k].tri : null, moon: m };
        }
      }
    }
    return top;
  }

  botMoon(s) { return this.best(s, MOON_IDS).moon; }
  botCast(s) { return this.best(s, [this.players[s].moon || 'crescent']).tri; }

  // ---------- view ----------
  state(viewerId) {
    const me = this.idx(viewerId);
    const sealed = this.o.order === 'sealed' && this.phase === 'cast';
    const open = this.phase === 'roundEnd' || this.phase === 'over';
    return {
      phase: this.phase,
      round: this.round,
      castNo: this.castNo,
      casts: CASTS,
      options: this.o,
      bonus: this.bonus,
      ladder: this.ladder,
      order: this.order,
      turn: this.turn,
      me,
      phaseEnd: this.phaseEnd,
      players: this.players.map((p, i) => {
        const mine = i === me;
        return {
          name: p.name, bot: p.bot, online: p.bot ? true : p.online, total: p.total, pts: p.pts, history: p.history,
          moon: mine || open ? p.moon : null, moonSet: !!p.moon,
          dice: p.dice.map((d) => ({ v: mine || d.shown ? d.v : null, kind: d.kind, used: sealed && !mine && p.cast ? false : d.used })),
          cast: p.cast ? (sealed && !mine ? { ready: true } : { dice: p.cast.dice }) : null,
          actAt: this.waitingOn(i) ? p.actAt : null,
          waiting: this.waitingOn(i),
        };
      }),
      castsDone: this.casts,
      roundResult: this.roundResult,
      rounds: this.rounds.map((r) => r.rows.map((x) => ({ moon: x.moon, pts: x.pts, hit: x.hit, score: x.score }))),
      winners: this.finished ? this.winners : null,
      log: this.log.slice(-40),
    };
  }
}

function autoBonus(n) { return n <= 2 ? 20 : n === 3 ? 30 : 40; }
function fmt(x) { return Number.isInteger(x) ? String(x) : x.toFixed(2).replace(/0$/, ''); }

module.exports = { OmenDice, autoBonus, OPTIONS, DEFAULTS, MAX_PLAYERS, LADDERS, MOONS, evaluate, moonScore, percentile, cmpKey };
