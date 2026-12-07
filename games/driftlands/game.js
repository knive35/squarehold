'use strict';
// Driftlands: an original hex settle-and-trade game for 2 to 4 players.
// Build camps on hex corners and paths on hex edges, collect goods when the dice
// match a tile's number, trade, and race to the target score.

const RES = ['reed', 'clay', 'fruit', 'salt', 'copper'];
const TILE_RES = { reedbed: 'reed', claypit: 'clay', orchard: 'fruit', saltflat: 'salt', mine: 'copper', marsh: null };
const COST = {
  path: { reed: 1, clay: 1 },
  camp: { reed: 1, clay: 1, fruit: 1, salt: 1 },
  town: { fruit: 2, copper: 3 },
  monument: { salt: 2, copper: 2, clay: 1 },
};
const LIMITS = { path: 15, camp: 5, town: 4, monument: 2 };
// Island layouts. '#' is a tile; odd rows sit half a hex to the left.
const MAPS = {
  shoreline: { name: 'Shoreline', rows: ['####', '#####', '####', '#####', '####'] },
  cove: { name: 'Little Cove', rows: ['###', '####', '###', '####', '###'] },
  shelf: { name: 'Great Shelf', rows: ['#####', '######', '#####', '######', '#####'] },
  twin: { name: 'Twin Isles', rows: ['##..##', '###.###', '######', '###.###', '##..##'] },
  lagoon: { name: 'Lagoon Ring', rows: ['.###', '#####', '##.##', '#..##', '##.##', '#####', '.###'] },
};
const OPTIONS = {
  map: Object.keys(MAPS),
  layout: ['random', 'balanced'],
  stormLimit: [0, 7, 9, 12],
  start: ['standard', 'both', 'kit'],
  market: [4, 3],
};

// ---------- board geometry ----------
function geometry(rows) {
  const tiles = [];
  rows.forEach((line, r) => {
    for (let c = 0; c < line.length; c++) {
      if (line[c] !== '#') continue;
      const x = Math.sqrt(3) * (c - (r % 2 ? 0.5 : 0)), y = 1.5 * r;
      tiles.push({ r, c, x, y });
    }
  });
  const vKey = new Map(), vertices = [], edges = [], eKey = new Map();
  const vid = (x, y) => {
    const k = `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
    if (!vKey.has(k)) { vKey.set(k, vertices.length); vertices.push({ x, y, tiles: [], adj: [], edges: [] }); }
    return vKey.get(k);
  };
  tiles.forEach((t, ti) => {
    t.corners = [];
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI / 180) * (60 * k - 30);
      const v = vid(t.x + Math.cos(a), t.y + Math.sin(a));
      t.corners.push(v);
      vertices[v].tiles.push(ti);
    }
    for (let k = 0; k < 6; k++) {
      const a = t.corners[k], b = t.corners[(k + 1) % 6];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!eKey.has(key)) {
        eKey.set(key, edges.length);
        edges.push({ a: Math.min(a, b), b: Math.max(a, b) });
        vertices[a].adj.push(b); vertices[b].adj.push(a);
        vertices[a].edges.push(edges.length - 1); vertices[b].edges.push(edges.length - 1);
      }
    }
  });
  // Neighbouring tiles share an edge (two corners).
  tiles.forEach((t, i) => { t.near = tiles.map((u, j) => (j !== i && u.corners.filter((v) => t.corners.includes(v)).length === 2 ? j : -1)).filter((j) => j >= 0); });
  return { tiles, vertices, edges };
}
const GEOS = Object.fromEntries(Object.entries(MAPS).map(([k, m]) => [k, geometry(m.rows)]));
const GEO = GEOS.shoreline;

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (arr, rand) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };

// Number tokens are dealt from this list in order, so every size gets a fair spread.
const NUMBERS = [6, 8, 5, 9, 4, 10, 3, 11, 2, 12, 5, 9, 4, 10, 3, 11, 6, 8, 4, 10, 5, 9, 3, 11, 2, 12, 6, 8, 5, 9, 4, 10];
const KINDS = ['reedbed', 'claypit', 'orchard', 'saltflat', 'mine'];

// layout 'random': only keeps 6s and 8s apart. 'balanced': also no two tiles of the
// same kind side by side, and no equal numbers side by side.
function makeMap(rand, geo = GEO, layout = 'random') {
  const n = geo.tiles.length, marsh = n >= 25 ? 3 : 2, prod = n - marsh;
  const pool = [...Array(prod)].map((_, i) => KINDS[i % 5]).concat(Array(marsh).fill('marsh'));
  const nums = NUMBERS.slice(0, prod);
  const hot = (x) => x === 6 || x === 8;
  const near = (i) => geo.tiles[i].near;
  for (let attempt = 0; ; attempt++) {
    let kinds = shuffle(pool.slice(), rand);
    if (layout === 'balanced' && attempt < 400) {
      // Backtracking fill so no two neighbours share a kind.
      const left = {}; pool.forEach((k) => { left[k] = (left[k] || 0) + 1; });
      const out = Array(n).fill(null);
      let steps = 0;
      const fill = (i) => {
        if (i === n) return true;
        if (++steps > 20000) return false;
        for (const k of shuffle(Object.keys(left), rand)) {
          if (!left[k] || near(i).some((j) => out[j] === k)) continue;
          out[i] = k; left[k]--;
          if (fill(i + 1)) return true;
          out[i] = null; left[k]++;
        }
        return false;
      };
      if (!fill(0)) continue;
      kinds = out;
    }
    shuffle(nums, rand);
    let m = 0;
    const tiles = kinds.map((kind) => ({ kind, num: kind === 'marsh' ? null : nums[m++] }));
    const ok = tiles.every((t, i) => !t.num || near(i).every((j) => {
      const u = tiles[j].num;
      if (hot(t.num) && hot(u)) return false;
      return layout !== 'balanced' || attempt >= 4000 || u !== t.num;
    }));
    if (ok) return tiles;
  }
}

const emptyHand = () => Object.fromEntries(RES.map((r) => [r, 0]));
const total = (h) => RES.reduce((s, r) => s + h[r], 0);
const canPay = (h, cost) => Object.entries(cost).every(([r, n]) => h[r] >= n);
const pay = (h, cost) => { for (const [r, n] of Object.entries(cost)) h[r] -= n; };
const cleanBundle = (b) => {
  const out = {};
  if (!b || typeof b !== 'object') return null;
  for (const r of RES) { const n = b[r] ?? 0; if (!Number.isInteger(n) || n < 0 || n > 19) return null; if (n) out[r] = n; }
  return out;
};

class Driftlands {
  constructor(players, { target = 10, seed, turnSec = 120, map = 'shoreline', layout = 'random', stormLimit = 9, start = 'standard', market = 4 } = {}) {
    if (players.length < 2 || players.length > 4) throw new Error('Driftlands needs 2 to 4 players');
    this.rand = mulberry32(seed ?? Math.floor(Math.random() * 2 ** 31));
    this.players = players.map((p) => ({ id: p.id, name: p.name, hand: emptyHand(), monuments: 0 }));
    this.target = target;
    this.turnMs = turnSec * 1000;
    this.map = MAPS[map] ? map : 'shoreline';
    this.geo = GEOS[this.map];
    this.layout = layout === 'balanced' ? 'balanced' : 'random';
    this.stormLimit = OPTIONS.stormLimit.includes(stormLimit) ? stormLimit : 9;
    this.start = OPTIONS.start.includes(start) ? start : 'standard';
    this.market = market === 3 ? 3 : 4;
    this.tiles = makeMap(this.rand, this.geo, this.layout);
    if (this.start === 'kit') for (const p of this.players) Object.assign(p.hand, { reed: 2, clay: 2, fruit: 1, salt: 1 });
    this.storm = this.tiles.findIndex((t) => t.kind === 'marsh');
    this.buildings = {}; // vertex -> { owner, kind: 'camp'|'town' }
    this.paths = {};     // edge -> owner
    // Setup: forward then backward, a camp then a path each time.
    const n = players.length;
    this.setupOrder = [...Array(n).keys(), ...[...Array(n).keys()].reverse()];
    this.setupStep = 0;
    this.phase = 'setup';
    this.sub = 'camp';   // setup: camp|path ; storm: move|steal
    this.turn = this.setupOrder[0];
    this.lastCamp = null;
    this.dice = null;
    this.offer = null;   // { from, give, want }
    this.longest = null; // player index holding the long trail bonus
    this.winner = null;
    this.log = [];
    this.deadline = null;
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  get finished() { return this.phase === 'over'; }
  say(s) { this.log.push(s); this.log = this.log.slice(-14); }
  touch(now) { this.deadline = now + this.turnMs; }

  // ---------- rules helpers ----------
  freeSpot(v) { return !this.buildings[v] && this.geo.vertices[v].adj.every((u) => !this.buildings[u]); }
  ownsPathAt(p, v) { return this.geo.vertices[v].edges.some((e) => this.paths[e] === p); }
  canCamp(p, v) {
    if (!(v in this.geo.vertices) || !this.freeSpot(v)) return false;
    return this.phase === 'setup' || this.ownsPathAt(p, v);
  }
  canPath(p, e) {
    const edge = this.geo.edges[e];
    if (!edge || this.paths[e] !== undefined) return false;
    if (this.phase === 'setup') return edge.a === this.lastCamp || edge.b === this.lastCamp;
    return [edge.a, edge.b].some((v) => {
      const b = this.buildings[v];
      if (b && b.owner === p) return true;
      if (b && b.owner !== p) return false; // can't pass through a rival's building
      return this.ownsPathAt(p, v);
    });
  }
  count(p, kind) {
    if (kind === 'path') return Object.values(this.paths).filter((o) => o === p).length;
    if (kind === 'monument') return this.players[p].monuments;
    return Object.values(this.buildings).filter((b) => b.owner === p && b.kind === kind).length;
  }
  trailLength(p) {
    const mine = Object.keys(this.paths).map(Number).filter((e) => this.paths[e] === p);
    let best = 0;
    const used = new Set();
    const dfs = (v, len) => {
      best = Math.max(best, len);
      const b = this.buildings[v];
      if (len > 0 && b && b.owner !== p) return;
      for (const e of this.geo.vertices[v].edges) {
        if (this.paths[e] !== p || used.has(e)) continue;
        used.add(e);
        const { a, b: w } = this.geo.edges[e];
        dfs(a === v ? w : a, len + 1);
        used.delete(e);
      }
    };
    for (const e of mine) { dfs(this.geo.edges[e].a, 0); dfs(this.geo.edges[e].b, 0); }
    return best;
  }
  updateLongest() {
    const lens = this.players.map((_, p) => this.trailLength(p));
    const top = Math.max(...lens);
    const h = this.longest;
    if (h !== null && lens[h] >= 5 && lens[h] === top) return; // holder keeps it on a tie
    const leaders = lens.map((l, p) => (l === top ? p : -1)).filter((p) => p >= 0);
    this.longest = top >= 5 && leaders.length === 1 ? leaders[0] : null;
    if (this.longest !== h && this.longest !== null) this.say(`${this.players[this.longest].name} takes the Long Trail bonus (${top})`);
  }
  score(p) {
    let s = 0;
    for (const b of Object.values(this.buildings)) if (b.owner === p) s += b.kind === 'town' ? 2 : 1;
    s += this.players[p].monuments;
    if (this.longest === p) s += 2;
    return s;
  }
  checkWin(p) {
    if (this.score(p) >= this.target) {
      this.phase = 'over'; this.winner = p; this.deadline = null; this.offer = null;
      this.say(`${this.players[p].name} reaches ${this.score(p)} points and wins!`);
      return true;
    }
    return false;
  }

  guard(id, phases) {
    if (this.phase === 'over') return 'The game is over';
    const p = this.idx(id);
    if (p < 0) return 'You are not playing';
    if (p !== this.turn) return 'Not your turn';
    if (phases && !phases.includes(this.phase)) return 'You can\'t do that right now';
    return null;
  }

  // ---------- setup ----------
  setupCamp(id, v, now) {
    const err = this.guard(id, ['setup']); if (err) return err;
    if (this.sub !== 'camp') return 'Place a path next to your camp';
    const p = this.turn;
    if (!this.canCamp(p, v)) return 'Camps need an empty corner with no camp next to it';
    this.buildings[v] = { owner: p, kind: 'camp' };
    this.lastCamp = v;
    if (this.start === 'both' || this.setupStep >= this.players.length) { // second camp (or both): collect from its tiles
      for (const t of this.geo.vertices[v].tiles) { const r = TILE_RES[this.tiles[t].kind]; if (r) this.players[p].hand[r]++; }
    }
    this.sub = 'path';
    this.touch(now);
    return null;
  }
  setupPath(id, e, now) {
    const err = this.guard(id, ['setup']); if (err) return err;
    if (this.sub !== 'path') return 'Place a camp first';
    const p = this.turn;
    if (!this.canPath(p, e)) return 'The path must touch the camp you just placed';
    this.paths[e] = p;
    this.say(`${this.players[p].name} settled`);
    this.setupStep++;
    if (this.setupStep >= this.setupOrder.length) {
      this.phase = 'roll'; this.turn = 0; this.sub = null; this.say(`${this.players[0].name} rolls first`);
    } else { this.turn = this.setupOrder[this.setupStep]; this.sub = 'camp'; }
    this.lastCamp = null;
    this.touch(now);
    return null;
  }

  // ---------- turn ----------
  roll(id, now, forced) {
    const err = this.guard(id, ['roll']); if (err) return err;
    const d = forced || [1 + Math.floor(this.rand() * 6), 1 + Math.floor(this.rand() * 6)];
    const sum = d[0] + d[1];
    this.dice = d;
    const me = this.players[this.turn];
    this.say(`${me.name} rolled ${sum}`);
    if (sum === 7) {
      for (const pl of this.players) {
        const n = total(pl.hand);
        if (this.stormLimit && n > this.stormLimit) {
          let lose = Math.floor(n / 2);
          this.say(`${pl.name} loses ${lose} goods to the storm`);
          while (lose-- > 0) {
            const pool = RES.flatMap((r) => Array(pl.hand[r]).fill(r));
            pl.hand[pool[Math.floor(this.rand() * pool.length)]]--;
          }
        }
      }
      this.phase = 'storm'; this.sub = 'move';
    } else {
      const gains = this.players.map(() => emptyHand());
      this.tiles.forEach((t, ti) => {
        if (t.num !== sum || ti === this.storm) return;
        const r = TILE_RES[t.kind];
        for (const v of this.geo.tiles[ti].corners) {
          const b = this.buildings[v];
          if (b) gains[b.owner][r] += b.kind === 'town' ? 2 : 1;
        }
      });
      gains.forEach((g, p) => {
        RES.forEach((r) => { this.players[p].hand[r] += g[r]; });
        const got = RES.filter((r) => g[r]).map((r) => `${g[r]} ${r}`).join(', ');
        if (got) this.say(`${this.players[p].name} gets ${got}`);
      });
      this.phase = 'main';
    }
    this.touch(now);
    return null;
  }

  victims(tile) {
    const out = new Set();
    for (const v of this.geo.tiles[tile].corners) {
      const b = this.buildings[v];
      if (b && b.owner !== this.turn && total(this.players[b.owner].hand) > 0) out.add(b.owner);
    }
    return [...out];
  }
  moveStorm(id, tile, now) {
    const err = this.guard(id, ['storm']); if (err) return err;
    if (this.sub !== 'move') return 'Pick who to take from';
    if (!Number.isInteger(tile) || tile < 0 || tile >= this.tiles.length) return 'Pick a tile';
    if (tile === this.storm) return 'Move the storm to a different tile';
    this.storm = tile;
    this.say(`${this.players[this.turn].name} moves the storm`);
    const vs = this.victims(tile);
    if (vs.length === 0) this.phase = 'main';
    else if (vs.length === 1) this.steal(vs[0]);
    else this.sub = 'steal';
    this.touch(now);
    return null;
  }
  takeFrom(id, victim, now) {
    const err = this.guard(id, ['storm']); if (err) return err;
    if (this.sub !== 'steal') return 'Move the storm first';
    if (!this.victims(this.storm).includes(victim)) return 'Pick a player next to the storm';
    this.steal(victim);
    this.touch(now);
    return null;
  }
  steal(victim) {
    const h = this.players[victim].hand;
    const pool = RES.flatMap((r) => Array(h[r]).fill(r));
    const r = pool[Math.floor(this.rand() * pool.length)];
    h[r]--; this.players[this.turn].hand[r]++;
    this.say(`${this.players[this.turn].name} takes a good from ${this.players[victim].name}`);
    this.phase = 'main'; this.sub = null;
  }

  build(id, kind, at, now) {
    const err = this.guard(id, ['main']); if (err) return err;
    const p = this.turn, me = this.players[p];
    if (!COST[kind]) return 'Unknown build';
    if (this.count(p, kind) >= LIMITS[kind]) return `You have no ${kind}s left`;
    if (!canPay(me.hand, COST[kind])) return 'Not enough goods';
    if (kind === 'path') {
      if (!this.canPath(p, at)) return 'Paths must join your own path or building';
      this.paths[at] = p;
    } else if (kind === 'camp') {
      if (!this.canCamp(p, at)) return 'Camps need an empty corner on your path, with no camp next to it';
      this.buildings[at] = { owner: p, kind: 'camp' };
    } else if (kind === 'town') {
      const b = this.buildings[at];
      if (!b || b.owner !== p || b.kind !== 'camp') return 'Upgrade one of your camps';
      b.kind = 'town';
    } else if (kind === 'monument') {
      me.monuments++;
    }
    pay(me.hand, COST[kind]);
    this.say(`${me.name} builds a ${kind}`);
    if (kind === 'path' || kind === 'camp') this.updateLongest();
    this.touch(now);
    // A rival's new camp can break someone's trail on their turn too.
    if (this.longest !== null && this.longest !== p && this.checkWin(this.longest)) return null;
    this.checkWin(p);
    return null;
  }

  rate(p) { return Math.max(2, this.market - (this.count(p, 'town') > 0 ? 1 : 0)); }
  bankTrade(id, give, get, now) {
    const err = this.guard(id, ['main']); if (err) return err;
    if (!RES.includes(give) || !RES.includes(get) || give === get) return 'Pick two different goods';
    const me = this.players[this.turn], n = this.rate(this.turn);
    if (me.hand[give] < n) return `You need ${n} ${give}`;
    me.hand[give] -= n; me.hand[get]++;
    this.say(`${me.name} trades ${n} ${give} for 1 ${get} at the market`);
    this.touch(now);
    return null;
  }

  makeOffer(id, give, want, now) {
    const err = this.guard(id, ['main']); if (err) return err;
    const g = cleanBundle(give), w = cleanBundle(want);
    if (!g || !w || !Object.keys(g).length || !Object.keys(w).length) return 'Offer something and ask for something';
    if (!canPay(this.players[this.turn].hand, g)) return 'You don\'t have those goods';
    this.offer = { from: this.turn, give: g, want: w, declined: [] };
    this.say(`${this.players[this.turn].name} offers a trade`);
    this.touch(now);
    return null;
  }
  cancelOffer(id) {
    const err = this.guard(id, ['main']); if (err) return err;
    this.offer = null;
    return null;
  }
  respond(id, accept) {
    if (this.phase !== 'main' || !this.offer) return 'No trade on the table';
    const p = this.idx(id);
    if (p < 0 || p === this.offer.from) return 'This offer isn\'t for you';
    if (!accept) { if (!this.offer.declined.includes(p)) this.offer.declined.push(p); return null; }
    const a = this.players[this.offer.from], b = this.players[p];
    if (!canPay(a.hand, this.offer.give)) { this.offer = null; return 'The offer is no longer possible'; }
    if (!canPay(b.hand, this.offer.want)) return 'You don\'t have what they want';
    pay(a.hand, this.offer.give); pay(b.hand, this.offer.want);
    for (const [r, n] of Object.entries(this.offer.give)) b.hand[r] += n;
    for (const [r, n] of Object.entries(this.offer.want)) a.hand[r] += n;
    this.say(`${b.name} accepts ${a.name}'s trade`);
    this.offer = null;
    return null;
  }

  endTurn(id, now) {
    const err = this.guard(id, ['main']); if (err) return err;
    this.offer = null;
    this.turn = (this.turn + 1) % this.players.length;
    this.phase = 'roll'; this.dice = null;
    this.touch(now);
    return null;
  }

  resign(id) {
    if (this.phase === 'over') return 'The game is over';
    const p = this.idx(id);
    if (p < 0) return 'You are not playing';
    if (this.players.length === 2) {
      this.phase = 'over'; this.winner = 1 - p; this.deadline = null;
      this.say(`${this.players[p].name} resigns`);
      return null;
    }
    return 'Resigning is only for 2-player games. Leave the room instead.';
  }

  // Slow players: the game plays a sensible default for them.
  tick(now) {
    if (this.phase === 'over' || this.deadline === null || now < this.deadline) return false;
    const id = this.players[this.turn].id;
    if (this.phase === 'setup') {
      if (this.sub === 'camp') {
        const spots = this.geo.vertices.map((_, v) => v).filter((v) => this.canCamp(this.turn, v));
        this.setupCamp(id, spots[Math.floor(this.rand() * spots.length)], now);
      }
      const es = this.geo.vertices[this.lastCamp].edges.filter((e) => this.canPath(this.turn, e));
      this.setupPath(id, es[0], now);
    } else if (this.phase === 'roll') {
      this.roll(id, now);
      if (this.phase === 'storm') this.tick(now + this.turnMs);
    } else if (this.phase === 'storm') {
      if (this.sub === 'move') {
        const opts = this.tiles.map((_, i) => i).filter((i) => i !== this.storm);
        this.moveStorm(id, opts[Math.floor(this.rand() * opts.length)], now);
      }
      if (this.phase === 'storm' && this.sub === 'steal') this.takeFrom(id, this.victims(this.storm)[0], now);
      this.say(`${this.players[this.turn].name} ran out of time`);
      this.endTurn(id, now);
    } else if (this.phase === 'main') {
      this.say(`${this.players[this.turn].name} ran out of time`);
      this.endTurn(id, now);
    }
    return true;
  }

  state(viewer) {
    return {
      phase: this.phase,
      sub: this.sub,
      turn: this.turn,
      dice: this.dice,
      target: this.target,
      deadline: this.deadline,
      turnMs: this.turnMs,
      map: this.map,
      rows: MAPS[this.map].rows,
      options: { layout: this.layout, stormLimit: this.stormLimit, start: this.start, market: this.market },
      tiles: this.tiles,
      storm: this.storm,
      buildings: this.buildings,
      paths: this.paths,
      lastCamp: this.lastCamp,
      offer: this.offer,
      longest: this.longest,
      winner: this.winner,
      log: this.log,
      victims: this.phase === 'storm' && this.sub === 'steal' ? this.victims(this.storm) : [],
      players: this.players.map((pl, i) => ({
        name: pl.name,
        cards: total(pl.hand),
        hand: i === viewer || this.phase === 'over' ? pl.hand : null,
        score: this.score(i),
        trail: this.trailLength(i),
        monuments: pl.monuments,
        rate: this.rate(i),
        left: { path: LIMITS.path - this.count(i, 'path'), camp: LIMITS.camp - this.count(i, 'camp'), town: LIMITS.town - this.count(i, 'town'), monument: LIMITS.monument - pl.monuments },
      })),
    };
  }
}

module.exports = { Driftlands, GEO, GEOS, MAPS, OPTIONS, RES, COST, LIMITS, TILE_RES, makeMap, mulberry32 };
