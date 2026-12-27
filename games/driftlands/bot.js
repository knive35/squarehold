'use strict';
// Driftlands bot: settles where the dice pay best, always has one next build in mind, and trades
// at the market or with others for whatever that build still needs.
const { between, pick, best, notes } = require('../_shared/brain');
const { RES, COST, LIMITS, TILE_RES } = require('./game');

const note = notes();
const pips = (num) => (num ? 6 - Math.abs(7 - num) : 0);
const total = (h) => RES.reduce((s, r) => s + h[r], 0);
const others = (g, p) => g.players.map((_, i) => i).filter((i) => i !== p);

// What each good earns this player per roll, roughly.
function income(g, p) {
  const out = Object.fromEntries(RES.map((r) => [r, 0]));
  for (const [v, b] of Object.entries(g.buildings)) {
    if (b.owner !== p) continue;
    for (const t of g.geo.vertices[v].tiles) { const r = TILE_RES[g.tiles[t].kind]; if (r) out[r] += pips(g.tiles[t].num) * (b.kind === 'town' ? 2 : 1); }
  }
  return out;
}
function spotValue(g, p, v, have = income(g, p)) {
  let s = 0;
  const fresh = new Set();
  for (const t of g.geo.vertices[v].tiles) {
    const r = TILE_RES[g.tiles[t].kind];
    if (!r) continue;
    s += pips(g.tiles[t].num) * (t === g.storm ? 0.7 : 1);
    if (!have[r]) fresh.add(r);
  }
  return s + fresh.size * 1.8;
}

// Cheapest run of new paths from this player's network to a free corner worth settling.
function route(g, p) {
  const { vertices, edges } = g.geo;
  const dist = Array(vertices.length).fill(Infinity), first = Array(vertices.length).fill(null);
  const queue = [];
  vertices.forEach((_, v) => {
    const b = g.buildings[v];
    if ((b && b.owner === p) || (g.ownsPathAt(p, v) && !b)) { dist[v] = 0; queue.push(v); }
  });
  for (let v = queue.shift(); v !== undefined; v = queue.shift()) {
    const b = g.buildings[v];
    if (b && b.owner !== p) continue; // can't pass a rival's building
    for (const e of vertices[v].edges) {
      if (g.paths[e] !== undefined) continue;
      const w = edges[e].a === v ? edges[e].b : edges[e].a;
      if (dist[w] <= dist[v] + 1) continue;
      dist[w] = dist[v] + 1;
      first[w] = first[v] === null ? e : first[v];
      queue.push(w);
    }
  }
  const have = income(g, p);
  const spots = vertices.map((_, v) => v).filter((v) => dist[v] > 0 && dist[v] <= 5 && g.freeSpot(v));
  const goal = best(spots, (v) => spotValue(g, p, v, have) - dist[v] * 2.5);
  if (goal !== null) return first[goal];
  // Nowhere left to settle: keep the trail growing instead.
  const open = edges.map((_, e) => e).filter((e) => g.canPath(p, e));
  return best(open, (e) => { g.paths[e] = p; const len = g.trailLength(p); delete g.paths[e]; return len + Math.random() * 0.1; });
}

// Everything this player could build next, best first: { kind, at }.
function plans(g, p) {
  const out = [], left = (k) => LIMITS[k] - g.count(p, k);
  const camps = Object.entries(g.buildings).filter(([, b]) => b.owner === p && b.kind === 'camp').map(([v]) => Number(v));
  const worth = (v) => g.geo.vertices[v].tiles.reduce((s, t) => s + pips(g.tiles[t].num), 0);
  const spots = left('camp') ? g.geo.vertices.map((_, v) => v).filter((v) => g.canCamp(p, v)) : [];
  if (spots.length) out.push({ kind: 'camp', at: best(spots, (v) => spotValue(g, p, v)) });
  if (camps.length && left('town')) out.push({ kind: 'town', at: best(camps, worth) });
  if (!spots.length && left('path')) {
    const e = route(g, p);
    if (e !== null && (left('camp') || !left('town') || g.trailLength(p) >= 3)) out.push({ kind: 'path', at: e });
  }
  if (left('monument')) out.push({ kind: 'monument', at: null });
  return out;
}
const missing = (hand, cost) => {
  const out = {};
  for (const [r, n] of Object.entries(cost)) if (hand[r] < n) out[r] = n - hand[r];
  return out;
};
const size = (b) => Object.values(b).reduce((a, n) => a + n, 0);

// The build to save for: the one with the fewest goods still missing, weighed by what it earns.
function target(g, p) {
  const hand = g.players[p].hand, have = income(g, p);
  const bonus = { camp: 2.2, town: 1.9, path: 1, monument: 0.2 };
  return best(plans(g, p), (pl) => {
    const need = missing(hand, COST[pl.kind]);
    let wait = 0;
    for (const [r, n] of Object.entries(need)) wait += n * (have[r] ? 1 + 2 / have[r] : 2.5);
    return bonus[pl.kind] + (g.score(p) + 1 >= g.target && pl.kind !== 'path' ? 3 : 0) - wait;
  });
}
const spare = (hand, cost) => RES.map((r) => [r, hand[r] - (cost[r] || 0)]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);

function mainAct(g, id, level, now) {
  const p = g.turn, hand = g.players[p].hand, me = note(g, id);
  const can = plans(g, p).filter((pl) => !size(missing(hand, COST[pl.kind])));
  const goal = target(g, p);
  if (goal) {
    if (!size(missing(hand, COST[goal.kind]))) return g.build(id, goal.kind, goal.at, now);
    // Build something else only when it doesn't eat into the goal, or the hand is getting risky.
    const risky = g.stormLimit && total(hand) > g.stormLimit - 1;
    const extra = can.find((pl) => risky || Object.entries(COST[pl.kind]).every(([r, n]) => hand[r] - n >= (COST[goal.kind][r] || 0)));
    if (extra) return g.build(id, extra.kind, extra.at, now);

    const need = missing(hand, COST[goal.kind]), wants = Object.keys(need);
    const extras = spare(hand, COST[goal.kind]);
    const rate = g.rate(p);
    const swaps = extras.reduce((s, [, n]) => s + Math.floor(n / rate), 0);
    if (swaps && wants.length && (swaps >= size(need) || risky || level === 'easy')) {
      return g.bankTrade(id, extras.find(([, n]) => n >= rate)[0], best(wants, (r) => need[r]), now);
    }
    if (level !== 'easy' && !me.offered && size(need) <= 2 && extras.length && others(g, p).some((i) => total(g.players[i].hand) > 0)) {
      me.offered = true;
      const [give, n] = extras[0];
      return g.makeOffer(id, { [give]: n >= 3 && level === 'hard' ? 2 : 1 }, { [wants[0]]: 1 }, now);
    }
  }
  return g.endTurn(id, now);
}

function act(g, id, level, now) {
  const p = g.idx(id);
  if (g.offer && g.offer.from !== p) return g.respond(id, wantsTrade(g, p, level));
  if (g.phase === 'setup') {
    if (g.sub === 'camp') {
      const spots = g.geo.vertices.map((_, v) => v).filter((v) => g.canCamp(p, v));
      const ranked = spots.map((v) => [v, spotValue(g, p, v)]).sort((a, b) => b[1] - a[1]);
      return g.setupCamp(id, level === 'easy' ? pick(ranked.slice(0, 10))[0] : level === 'normal' ? pick(ranked.slice(0, 3))[0] : ranked[0][0], now);
    }
    const near = g.geo.vertices[g.lastCamp].edges.filter((e) => g.canPath(p, e));
    return g.setupPath(id, best(near, (e) => {
      const { a, b } = g.geo.edges[e], end = a === g.lastCamp ? b : a;
      return Math.max(0, ...g.geo.vertices[end].adj.filter((v) => g.freeSpot(v)).map((v) => spotValue(g, p, v)));
    }), now);
  }
  if (g.phase === 'roll') { note(g, id).offered = false; return g.roll(id, now); }
  if (g.phase === 'storm') {
    if (g.sub === 'steal') return g.takeFrom(id, best(g.victims(g.storm), (v) => g.score(v) * 2 + total(g.players[v].hand)), now);
    const tiles = g.tiles.map((_, i) => i).filter((i) => i !== g.storm);
    if (level === 'easy') return g.moveStorm(id, pick(tiles), now);
    return g.moveStorm(id, best(tiles, (t) => {
      let v = g.victims(t).length ? 1 : 0;
      for (const c of g.geo.tiles[t].corners) {
        const b = g.buildings[c];
        if (b) v += pips(g.tiles[t].num) * (b.kind === 'town' ? 2 : 1) * (b.owner === p ? -2 : 1 + g.score(b.owner) / g.target);
      }
      return v + Math.random() * 0.5;
    }), now);
  }
  return mainAct(g, id, level, now);
}

// Take a trade when it brings the next build closer, and never help someone about to win.
function wantsTrade(g, p, level) {
  const { give, want, from } = g.offer, hand = g.players[p].hand;
  if (Object.entries(want).some(([r, n]) => hand[r] < n)) return false;
  if (level !== 'easy' && g.score(from) >= g.target - 2) return false;
  const goal = target(g, p), cost = goal ? COST[goal.kind] : {};
  const value = (h) => -3 * size(missing(h, cost)) + 0.6 * total(h);
  const after = { ...hand };
  for (const [r, n] of Object.entries(want)) after[r] -= n;
  for (const [r, n] of Object.entries(give)) after[r] += n;
  return value(after) - value(hand) > (level === 'easy' ? -1 : 0.5);
}

module.exports = {
  pending(g, id) {
    const p = g.idx(id);
    if (g.phase === 'over') return null;
    if (g.offer) {
      const key = `offer${g.offer.from}:${JSON.stringify([g.offer.give, g.offer.want])}`;
      if (g.offer.from !== p) return g.offer.declined.includes(p) ? null : { key, delay: between(1200, 2500) };
      const waiting = g.offer.declined.length < g.players.length - 1;
      return { key: `${key}:${waiting}`, delay: waiting ? 12000 : 700 };
    }
    if (g.turn !== p) return null;
    return { key: `${g.phase}:${g.sub}:${g.setupStep}:${JSON.stringify(g.players[p].hand)}:${g.count(p, 'path')}`, delay: between(900, 1700) };
  },
  act,
};
