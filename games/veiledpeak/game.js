'use strict';
// Veiled Peak: climbers race to the summit of a numbered mountain. A few sealed laws decide
// which moves are allowed; they're in force from the first step but revealed one at a time.

const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIRS8 = [...DIRS4, [1, 1], [1, -1], [-1, 1], [-1, -1]];
const TERRAINS = ['meadow', 'forest', 'rock', 'ice'];

// Every law in the codex. kind 'limit' forbids moves; kind 'gift' allows extra moves.
const LAWS = {
  noDown: { kind: 'limit', name: 'No Descent', text: 'You can never step down onto a lower number.' },
  fresh: { kind: 'limit', name: 'Fresh Ground', text: "You can't step onto a tile you've already stood on this climb." },
  thinIce: { kind: 'limit', name: 'Thin Ice', text: "You can't move from one ice tile straight onto another ice tile." },
  loner: { kind: 'limit', name: 'Lone Climber', text: "You can't end a move right next to (side by side with) another climber." },
  window: { kind: 'limit', name: 'Summit Window', text: 'The summit can be entered only on even-numbered rounds.' },
  burden: { kind: 'limit', name: "Leader's Burden", text: "If you're alone on the highest tile of all climbers, you can't climb higher this turn." },
  oddFoot: { kind: 'limit', name: 'Odd Footing', text: "On odd-numbered rounds you can't step onto an odd number (the summit is exempt)." },
  goat: { kind: 'gift', name: 'Goat Path', text: 'You may also step diagonally (still at most 1 higher).' },
  rope: { kind: 'gift', name: 'Rope', text: 'You may climb up to 2 higher in a single side step.' },
  trail: { kind: 'gift', name: 'Trail', text: 'You may move 2 tiles in a straight line if both tiles are the same terrain as the one you leave (each step at most 1 higher).' },
  shove: { kind: 'gift', name: 'Shove', text: 'You may step into a side-by-side climber\'s tile (at most 1 higher); they slide one tile on in the same direction, if it is free.' },
  vault: { kind: 'gift', name: 'Vault', text: 'You may jump straight over a side-by-side climber to the free tile beyond, at any height.' },
  secondWind: { kind: 'gift', name: 'Second Wind', text: "If you're on the lowest tile of all climbers, you may move up to 2 tiles in a straight line at any height." },
  springs: { kind: 'gift', name: 'Meadow Springs', text: 'From a meadow tile you may leap to any meadow tile up to 3 tiles away in a straight line.' },
};
// Pairs that are never dealt together (one would cancel the other out).
const CLASH = [['loner', 'shove'], ['noDown', 'secondWind'], ['fresh', 'noDown']];

const MAPS = ['cone', 'ridge', 'crater', 'terraces', 'wild'];
const OPTIONS = {
  map: [...MAPS, 'random'],
  size: ['auto', 9, 11, 13],
  laws: [3, 5, 7],
  pace: ['round', 'two'],
  practice: [0, 3, 5],
  rounds: ['auto', 10, 15, 20, 25],
  blocked: ['public', 'private'],
  order: ['rotate', 'lowest'],
  bots: [0, 1, 2, 3, 4],
  turnSec: [0, 30, 60, 90],
};
const DEFAULTS = { map: 'cone', size: 'auto', laws: 5, pace: 'round', practice: 3, rounds: 'auto', blocked: 'public', order: 'rotate', bots: 0, turnSec: 60 };
const BOT_NAMES = ['Bot Edda', 'Bot Sherpa', 'Bot Ibex', 'Bot Marmot', 'Bot Pika'];

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (arr, rnd) => {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
};

// ---------- mountain generation ----------
function sizeFor(n) { return n <= 3 ? 9 : n <= 6 ? 11 : 13; }

function rawHeights(map, n, rnd) {
  const R = (n - 1) / 2, top = R + 2, far = R * 1.2;
  const h = [];
  const ang = rnd() * Math.PI;
  const notches = [0, 1, 2].map(() => rnd() * Math.PI * 2);
  const bumps = Array.from({ length: 4 }, () => ({ x: rnd() * (n - 1), y: rnd() * (n - 1), a: 1 + rnd() * 2, s: 1 + rnd() * 1.6 }));
  for (let y = 0; y < n; y++) {
    const row = [];
    for (let x = 0; x < n; x++) {
      const dx = x - R, dy = y - R;
      const dc = Math.hypot(dx, dy);
      const ring = Math.max(Math.abs(dx), Math.abs(dy));
      let v;
      if (map === 'ridge') {
        const dl = Math.abs(dx * Math.sin(ang) - dy * Math.cos(ang));
        v = 1 + (top - 1.5) * (1 - (0.85 * dl + 0.35 * dc) / R);
      } else if (map === 'crater') {
        const rw = R * 0.62;
        if (dc >= rw) v = 1 + (top - 2) * (far - dc) / (far - rw);
        else v = top - 3 + (rw - dc) / rw * 2;
        // a few low passes through the rim
        const th = Math.atan2(dy, dx);
        if (dc > rw - 1 && dc < rw + 1.5 && notches.some((t) => Math.abs(Math.atan2(Math.sin(th - t), Math.cos(th - t))) < 0.35)) v -= 1.5;
      } else if (map === 'terraces') {
        const h0 = ring === 0 ? top : 1 + (top - 2) * (R - ring) / Math.max(1, R - 1);
        v = Math.min(top - 1, 2 * Math.round((h0 + 1) / 2) - 1);
      } else if (map === 'wild') {
        v = 1 + (top - 2) * Math.max(0, 1 - dc / far) * 0.75;
        for (const b of bumps) v += b.a * Math.exp(-((x - b.x) ** 2 + (y - b.y) ** 2) / (2 * b.s * b.s));
      } else {
        v = 1 + (top - 1) * (1 - dc / far);
      }
      if (map !== 'terraces') {
        const r = rnd();
        if (r < 0.18) v -= 1; else if (r > (map === 'wild' ? 0.7 : 0.82)) v += 1;
      }
      row.push(Math.max(1, Math.min(top - 1, Math.round(v))));
    }
    h.push(row);
  }
  if (map === 'terraces') {
    // Stairs: a few tiles at the outer lip of each terrace drop by 1, so the next level can be reached.
    const lips = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (DIRS4.some(([a, b]) => h[y + b] && h[y + b][x + a] === h[y][x] - 2)) lips.push([x, y]);
    }
    shuffle(lips, rnd);
    const per = {};
    for (const [x, y] of lips) {
      const k = h[y][x];
      if ((per[k] = (per[k] || 0) + 1) <= 3 + Math.floor(R / 2)) h[y][x] -= 1;
    }
  }
  const c = (n - 1) / 2;
  h[c][c] = top;
  for (const [a, b] of DIRS4) h[c + b][c + a] = top - 1;
  return h;
}

// Fewest base-rule steps (side steps, at most 1 higher) from each tile to the summit.
function baseDistances(h) {
  const n = h.length, c = (n - 1) / 2;
  const dist = h.map((r) => r.map(() => Infinity));
  dist[c][c] = 0;
  const q = [[c, c]];
  while (q.length) {
    const [x, y] = q.shift();
    for (const [a, b] of DIRS4) {
      const px = x + a, py = y + b; // predecessor: could step from (px,py) to (x,y)?
      if (px < 0 || py < 0 || px >= n || py >= n || dist[py][px] !== Infinity) continue;
      if (h[y][x] - h[py][px] <= 1) { dist[py][px] = dist[y][x] + 1; q.push([px, py]); }
    }
  }
  return dist;
}

function edgeTiles(n) {
  const out = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (x === 0 || y === 0 || x === n - 1 || y === n - 1) out.push([x, y]);
  return out;
}

function makeMountain(map, n, rnd) {
  for (let tries = 0; tries < 300; tries++) {
    const h = rawHeights(map, n, rnd);
    const dist = baseDistances(h);
    const edges = edgeTiles(n);
    const ok = edges.filter(([x, y]) => dist[y][x] < Infinity).length;
    if (ok < edges.length * 0.5) continue;
    const top = (n - 1) / 2 + 2;
    const terrain = h.map((row) => row.map((v) => {
      let band = Math.min(3, Math.floor((v / top) * 4.2 - 0.2));
      const r = rnd();
      if (r < 0.14) band = Math.max(0, band - 1); else if (r > 0.86) band = Math.min(3, band + 1);
      return TERRAINS[Math.max(0, band)];
    }));
    const c = (n - 1) / 2;
    terrain[c][c] = 'peak';
    return { h, terrain, top, n };
  }
  throw new Error('could not build mountain');
}

function dealLaws(count, rnd) {
  for (;;) {
    const ids = shuffle(Object.keys(LAWS), rnd).slice(0, count);
    const gifts = ids.filter((k) => LAWS[k].kind === 'gift').length;
    if (gifts < Math.min(2, count - 1) || gifts === count) continue;
    if (CLASH.some(([a, b]) => ids.includes(a) && ids.includes(b))) continue;
    return ids;
  }
}

class VeiledPeak {
  constructor(people, settings = {}, seed = (Math.random() * 2 ** 32) >>> 0) {
    const s = { ...DEFAULTS, ...settings };
    this.rnd = mulberry(seed);
    this.settings = s;
    const bots = Math.max(0, Math.min(8 - people.length, s.bots | 0));
    this.players = people.map((p) => ({ id: p.id, name: p.name, bot: false }));
    for (let i = 0; i < bots; i++) this.players.push({ id: `bot${i}`, name: BOT_NAMES[i % BOT_NAMES.length], bot: true });
    shuffle(this.players, this.rnd);
    this.players.forEach((p, i) => Object.assign(p, { color: i, x: -1, y: -1, start: null, visited: new Set(), tried: new Set() }));
    this.map = s.map === 'random' ? MAPS[Math.floor(this.rnd() * MAPS.length)] : s.map;
    const n = s.size === 'auto' ? sizeFor(this.players.length) : Number(s.size);
    this.mtn = makeMountain(this.map, n, this.rnd);
    this.n = n;
    this.c = (n - 1) / 2;
    this.laws = s.lawIds || dealLaws(s.laws, this.rnd);
    this.revealed = 0;
    this.maxRounds = s.rounds === 'auto' ? n + 4 : Number(s.rounds);
    this.practiceRounds = Number(s.practice) || 0;
    this.turnMs = (Number(s.turnSec) || 0) * 1000;
    this.phase = 'pick';
    this.practice = this.practiceRounds > 0;
    this.round = 1;
    this.order = this.players.map((_, i) => i);
    this.turn = 0; // index into this.order
    this.log = [];
    this.lastMove = null;
    this.finished = false;
    this.winner = -1;
    this.standings = null;
    this.deadline = null;
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  get current() { return this.order[this.turn]; }
  occupant(x, y) { return this.players.findIndex((p) => p.x === x && p.y === y); }
  inside(x, y) { return x >= 0 && y >= 0 && x < this.n && y < this.n; }
  height(x, y) { return this.mtn.h[y][x]; }
  ter(x, y) { return this.mtn.terrain[y][x]; }
  isSummit(x, y) { return x === this.c && y === this.c; }
  say(text, extra = {}) { this.log.push({ text, round: this.round, practice: this.practice, ...extra }); if (this.log.length > 200) this.log.shift(); }

  touch(now) {
    if (this.finished) { this.deadline = null; return; }
    const p = this.players[this.current];
    this.deadline = p.bot ? now + 900 : this.turnMs ? now + this.turnMs : null;
  }

  // ---------- picking start tiles ----------
  pick(id, x, y, now) {
    if (this.phase !== 'pick') return 'Not picking now';
    const i = this.idx(id);
    if (i !== this.current) return 'Not your pick';
    if (!this.inside(x, y) || !(x === 0 || y === 0 || x === this.n - 1 || y === this.n - 1)) return 'Start on the outer edge';
    if (this.occupant(x, y) >= 0) return 'Someone is already there';
    const p = this.players[i];
    p.x = x; p.y = y; p.start = [x, y]; p.visited = new Set([`${x},${y}`]);
    this.say(`${p.name} sets up camp at a ${this.height(x, y)}.`, { who: i });
    this.turn++;
    if (this.turn >= this.order.length) this.beginRound(true);
    if (now != null) this.touch(now);
    return null;
  }

  beginRound(first) {
    this.phase = 'play';
    if (!first) this.round++;
    if (this.settings.order === 'lowest') {
      this.order = this.players.map((_, i) => i).sort((a, b) => this.height(this.players[a].x, this.players[a].y) - this.height(this.players[b].x, this.players[b].y) || a - b);
    } else {
      const k = (this.round - 1) % this.players.length;
      this.order = this.players.map((_, i) => (i + k) % this.players.length);
    }
    this.turn = 0;
  }

  // ---------- rules ----------
  // All the ways a move from p to (x, y) could be allowed, using only the given gifts.
  ways(i, x, y, laws) {
    const p = this.players[i];
    const has = (k) => laws.includes(k);
    const dx = x - p.x, dy = y - p.y, adx = Math.abs(dx), ady = Math.abs(dy);
    const h0 = this.height(p.x, p.y), h1 = this.height(x, y);
    const occ = this.occupant(x, y);
    const out = [];
    const straight = (dx === 0 || dy === 0 || adx === ady) && (adx || ady);
    const sx = Math.sign(dx), sy = Math.sign(dy), len = Math.max(adx, ady);
    const free = (a, b) => this.inside(a, b) && this.occupant(a, b) < 0;
    if (occ < 0) {
      if (adx + ady === 1 && h1 - h0 <= 1) out.push({ kind: 'step' });
      if (has('goat') && adx === 1 && ady === 1 && h1 - h0 <= 1) out.push({ kind: 'goat' });
      if (has('rope') && adx + ady === 1 && h1 - h0 <= 2) out.push({ kind: 'rope' });
      if (has('trail') && len === 2 && adx + ady === 2 && (dx === 0 || dy === 0)) {
        const mx = p.x + sx, my = p.y + sy, t = this.ter(p.x, p.y);
        if (free(mx, my) && this.ter(mx, my) === t && this.ter(x, y) === t && this.height(mx, my) - h0 <= 1 && h1 - this.height(mx, my) <= 1) out.push({ kind: 'trail' });
      }
      if (has('vault') && adx + ady === 2 && (dx === 0 || dy === 0) && this.occupant(p.x + sx, p.y + sy) >= 0) out.push({ kind: 'vault' });
      if (has('secondWind') && straight && len <= 2 && (dx === 0 || dy === 0) && this.isLowest(i)) {
        if (len === 1 || free(p.x + sx, p.y + sy)) out.push({ kind: 'secondWind' });
      }
      if (has('springs') && straight && len >= 2 && len <= 3 && this.ter(p.x, p.y) === 'meadow' && this.ter(x, y) === 'meadow') out.push({ kind: 'springs' });
    } else if (has('shove') && adx + ady === 1 && h1 - h0 <= 1 && free(x + dx, y + dy)) {
      out.push({ kind: 'shove', push: occ, to: [x + dx, y + dy] });
    }
    return out;
  }

  isLowest(i) {
    const hs = this.players.map((q) => this.height(q.x, q.y));
    return hs[i] === Math.min(...hs);
  }
  isSoleHighest(i) {
    const hs = this.players.map((q) => this.height(q.x, q.y));
    const m = Math.max(...hs);
    return hs[i] === m && hs.filter((v) => v === m).length === 1;
  }

  // Name of the first limit (of the given ones) that forbids this move, or null.
  forbids(i, x, y, way, laws) {
    const p = this.players[i];
    const h0 = this.height(p.x, p.y), h1 = this.height(x, y);
    const has = (k) => laws.includes(k);
    if (has('noDown') && h1 < h0) return 'noDown';
    if (has('fresh') && p.visited.has(`${x},${y}`)) return 'fresh';
    if (has('thinIce') && this.ter(p.x, p.y) === 'ice' && this.ter(x, y) === 'ice') return 'thinIce';
    if (has('loner')) {
      const near = DIRS4.some(([a, b]) => {
        const o = this.occupant(x + a, y + b);
        return o >= 0 && o !== i && !(way.push === o);
      });
      if (near) return 'loner';
    }
    if (has('window') && this.isSummit(x, y) && this.round % 2 === 1) return 'window';
    if (has('burden') && h1 > h0 && this.isSoleHighest(i)) return 'burden';
    if (has('oddFoot') && this.round % 2 === 1 && h1 % 2 === 1 && !this.isSummit(x, y)) return 'oddFoot';
    return null;
  }

  // Returns the allowed way, or null. `laws` = the set of laws to judge by.
  judge(i, x, y, laws = this.laws) {
    const p = this.players[i];
    if (!this.inside(x, y) || (x === p.x && y === p.y)) return null;
    const gifts = laws.filter((k) => LAWS[k].kind === 'gift');
    const limits = laws.filter((k) => LAWS[k].kind === 'limit');
    for (const w of this.ways(i, x, y, gifts)) if (!this.forbids(i, x, y, w, limits)) return w;
    return null;
  }

  knownLaws() { return this.practice ? [] : this.laws.slice(0, this.revealed); }

  // Tiles the current player can reach judging only by the base rule and revealed laws.
  known(i) {
    const out = [];
    const laws = this.knownLaws();
    for (let y = 0; y < this.n; y++) for (let x = 0; x < this.n; x++) if (this.judge(i, x, y, laws)) out.push([x, y]);
    return out;
  }

  move(id, x, y, now) {
    if (this.phase !== 'play') return 'Not moving now';
    const i = this.idx(id);
    if (i !== this.current) return 'Not your turn';
    if (!this.inside(x, y)) return 'Off the mountain';
    const p = this.players[i];
    if (x === p.x && y === p.y) return this.stay(id, now);
    if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) > 3) return 'Too far away to try';
    const knownWay = this.judge(i, x, y, this.knownLaws());
    const way = this.judge(i, x, y);
    const from = [p.x, p.y];
    if (!way) {
      const key = `${p.x},${p.y}>${x},${y}`;
      p.tried.add(key);
      const why = knownWay ? ' by a sealed law' : '';
      this.lastMove = { who: i, from, to: [x, y], blocked: true };
      this.say(`${p.name} tried ${this.height(p.x, p.y)} → ${this.height(x, y)} but was held back${why}.`, { who: i, blocked: true, from, to: [x, y] });
      return this.next(now);
    }
    if (way.kind === 'shove') {
      const q = this.players[way.push];
      q.x = way.to[0]; q.y = way.to[1]; q.visited.add(`${q.x},${q.y}`);
    }
    p.x = x; p.y = y; p.visited.add(`${x},${y}`);
    this.lastMove = { who: i, from, to: [x, y], kind: way.kind, push: way.push };
    const surprise = !knownWay;
    const verb = { step: 'steps', goat: 'steps diagonally', rope: 'ropes up', trail: 'runs the trail', vault: 'vaults', secondWind: 'surges', springs: 'leaps', shove: 'shoves through' }[way.kind];
    let text = `${p.name} ${verb} to a ${this.isSummit(x, y) ? 'the summit' : this.height(x, y)}`.replace('a the', 'the');
    if (way.kind === 'shove') text += `, pushing ${this.players[way.push].name} aside`;
    this.say(text + (surprise ? ' (a sealed law allowed it!)' : '.'), { who: i, from, to: [x, y], surprise });
    if (this.isSummit(x, y)) {
      if (this.practice) { this.say(`${p.name} reached the summit in practice. The real climb begins.`); this.endPractice(); if (now != null) this.touch(now); return null; }
      this.finish(i);
      return null;
    }
    return this.next(now);
  }

  stay(id, now) {
    if (this.phase !== 'play') return 'Not moving now';
    const i = this.idx(id);
    if (i !== this.current) return 'Not your turn';
    this.lastMove = { who: i, stay: true };
    this.say(`${this.players[i].name} stays put.`, { who: i });
    return this.next(now);
  }

  next(now) {
    this.turn++;
    if (this.turn >= this.order.length) this.endRound();
    if (!this.finished && now != null) this.touch(now);
    return null;
  }

  endRound() {
    if (this.practice) {
      if (this.round >= this.practiceRounds) { this.say('Practice is over. Everyone goes back to camp for the real climb.'); this.endPractice(); return; }
      this.beginRound(false);
      return;
    }
    if (this.round >= this.maxRounds) { this.finish(-1); return; }
    const every = this.settings.pace === 'two' ? 2 : 1;
    if (this.round % every === 0 && this.revealed < this.laws.length) {
      const k = this.laws[this.revealed++];
      this.say(`A law is unveiled: ${LAWS[k].name}. ${LAWS[k].text}`, { law: k });
    }
    this.beginRound(false);
  }

  endPractice() {
    this.practice = false;
    this.round = 0;
    for (const p of this.players) { [p.x, p.y] = p.start; p.visited = new Set([`${p.x},${p.y}`]); }
    this.lastMove = null;
    this.beginRound(false);
  }

  finish(winner) {
    this.finished = true;
    this.phase = 'over';
    this.winner = winner;
    this.deadline = null;
    this.revealed = this.laws.length;
    const c = this.c;
    const rows = this.players.map((p, i) => ({ i, h: this.height(p.x, p.y), d: Math.max(Math.abs(p.x - c), Math.abs(p.y - c)), summit: i === winner }));
    rows.sort((a, b) => b.summit - a.summit || b.h - a.h || a.d - b.d);
    let place = 0;
    this.standings = rows.map((r, k) => {
      if (k === 0 || rows[k - 1].h !== r.h || rows[k - 1].d !== r.d || rows[k - 1].summit !== r.summit) place = k + 1;
      return { seat: r.i, place, height: r.h, summit: r.summit };
    });
    const top = Math.ceil(this.players.length / 2);
    for (const s of this.standings) s.stars = s.summit ? 3 : s.place <= top && s.place > (winner >= 0 ? 1 : 0) ? 1 : 0;
    this.say(winner >= 0 ? `${this.players[winner].name} reaches the summit and wins!` : 'Time is up. The highest climber wins.');
  }

  // ---------- bots ----------
  botAct(now) {
    const i = this.current, p = this.players[i];
    if (this.phase === 'pick') {
      const opts = edgeTiles(this.n).filter(([x, y]) => this.occupant(x, y) < 0);
      const dist = baseDistances(this.mtn.h);
      opts.sort((a, b) => dist[a[1]][a[0]] - dist[b[1]][b[0]] + (this.rnd() - 0.5) * 2);
      return this.pick(p.id, opts[0][0], opts[0][1], now);
    }
    const dist = baseDistances(this.mtn.h);
    const c = this.c;
    const score = ([x, y]) => (this.isSummit(x, y) ? 1000 : 0) + this.height(x, y) * 3 - (dist[y][x] === Infinity ? 30 : dist[y][x]) - Math.max(Math.abs(x - c), Math.abs(y - c)) + this.rnd();
    const here = score([p.x, p.y]);
    const known = this.known(i).filter(([x, y]) => !p.tried.has(`${p.x},${p.y}>${x},${y}`));
    // Sometimes experiment with an untested move that looks good, to find hidden gifts.
    if (this.rnd() < 0.3) {
      const guesses = [];
      for (let y = p.y - 2; y <= p.y + 2; y++) for (let x = p.x - 2; x <= p.x + 2; x++) {
        if (!this.inside(x, y) || this.occupant(x, y) >= 0 || p.tried.has(`${p.x},${p.y}>${x},${y}`)) continue;
        if (known.some(([a, b]) => a === x && b === y)) continue;
        if (score([x, y]) > here + 2) guesses.push([x, y]);
      }
      if (guesses.length) { const g = guesses[Math.floor(this.rnd() * guesses.length)]; return this.move(p.id, g[0], g[1], now); }
    }
    known.sort((a, b) => score(b) - score(a));
    if (known.length && score(known[0]) > here - 1) return this.move(p.id, known[0][0], known[0][1], now);
    return this.stay(p.id, now);
  }

  tick(now) {
    if (this.finished || this.deadline === null || now < this.deadline) return false;
    const p = this.players[this.current];
    if (p.bot) this.botAct(now);
    else if (this.phase === 'pick') {
      const opts = edgeTiles(this.n).filter(([x, y]) => this.occupant(x, y) < 0);
      const o = opts[Math.floor(this.rnd() * opts.length)];
      this.pick(p.id, o[0], o[1], now);
    } else this.stay(p.id, now);
    return true;
  }

  state(viewer) {
    const priv = this.settings.blocked === 'private';
    const log = this.log.slice(-80).map((e) => {
      if (priv && e.blocked && e.who !== viewer) return { text: `${this.players[e.who].name} tried a move and stayed put.`, round: e.round, practice: e.practice, blocked: true };
      return e;
    });
    let last = this.lastMove;
    if (priv && last && last.blocked && last.who !== viewer) last = { who: last.who, stay: true };
    const mine = viewer >= 0 ? this.players[viewer] : null;
    return {
      n: this.n,
      map: this.map,
      heights: this.mtn.h,
      terrain: this.mtn.terrain,
      top: this.mtn.top,
      phase: this.phase,
      practice: this.practice,
      practiceRounds: this.practiceRounds,
      round: this.round,
      maxRounds: this.maxRounds,
      order: this.order,
      turn: this.turn,
      current: this.finished ? -1 : this.current,
      deadline: this.deadline,
      turnMs: this.turnMs,
      players: this.players.map((p) => ({ name: p.name, bot: p.bot, color: p.color, x: p.x, y: p.y })),
      lawCount: this.laws.length,
      laws: this.laws.slice(0, this.revealed).map((k) => ({ id: k, ...LAWS[k] })),
      known: !this.finished && this.phase === 'play' && viewer === this.current ? this.known(viewer) : [],
      tried: mine ? [...mine.tried].filter((k) => k.startsWith(`${mine.x},${mine.y}>`)).map((k) => k.split('>')[1].split(',').map(Number)) : [],
      lastMove: last,
      log,
      finished: this.finished,
      winner: this.winner,
      standings: this.standings,
    };
  }
}

module.exports = { VeiledPeak, LAWS, OPTIONS, DEFAULTS, MAPS, makeMountain, baseDistances, dealLaws, mulberry };
