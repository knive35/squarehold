const assert = require('assert');
const { Driftlands, GEO, RES, makeMap, mulberry32 } = require('../game');
const ok = (e) => assert.strictEqual(e, null);
const P = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];

// Board: 22 tiles, 4 of each good + 2 marsh, no 6/8 neighbours.
const rand = mulberry32(5);
for (let i = 0; i < 50; i++) {
  const m = makeMap(rand);
  assert.strictEqual(m.length, 22);
  assert.strictEqual(m.filter((t) => t.kind === 'marsh').length, 2);
  m.forEach((t, j) => { if (t.num === 6 || t.num === 8) assert.ok(GEO.tiles[j].near.every((k) => m[k].num !== 6 && m[k].num !== 8)); });
}

// Pick spread-out corners for setup.
function farSpots(g, n) {
  const out = [];
  for (let v = 0; v < GEO.vertices.length && out.length < n; v++) {
    if (GEO.vertices[v].tiles.length < 2) continue;
    if (out.every((u) => u !== v && !GEO.vertices[u].adj.includes(v) && GEO.vertices[u].adj.every((w) => !GEO.vertices[w].adj.includes(v)))) out.push(v);
  }
  return out;
}
let t = 0;
const g = new Driftlands(P, { seed: 11 });
const spots = farSpots(g, 6);
const order = [0, 1, 2, 2, 1, 0];
assert.strictEqual(g.turn, 0);
assert.match(g.setupPath('a', 0, t), /camp first/);
order.forEach((p, k) => {
  const id = P[p].id, v = spots[k];
  if (k === 0) {
    const nb = GEO.vertices[v].adj[0];
    ok(g.setupCamp(id, v, t));
    // distance rule for the next player
  } else ok(g.setupCamp(id, v, t));
  const bad = GEO.edges.findIndex((e) => e.a !== v && e.b !== v);
  assert.match(g.setupPath(id, bad, t), /touch the camp/);
  ok(g.setupPath(id, GEO.vertices[v].edges[0], t));
});
assert.strictEqual(g.phase, 'roll');
assert.strictEqual(g.turn, 0);
// Second-round camps collected their tiles' goods.
const startGoods = (v) => GEO.vertices[v].tiles.filter((ti) => g.tiles[ti].kind !== 'marsh').length;
[0, 1, 2].forEach((p) => assert.strictEqual(Object.values(g.players[p].hand).reduce((a, b) => a + b, 0), startGoods(spots[5 - p])));
// Distance rule.
const nearA = GEO.vertices[spots[0]].adj[0];
assert.ok(!g.freeSpot(nearA));

// Production: force a roll matching one of A's tiles.
const tA = GEO.vertices[spots[0]].tiles.find((ti) => g.tiles[ti].num && ti !== g.storm);
const num = g.tiles[tA].num;
const before = g.players[0].hand[require('../game').TILE_RES[g.tiles[tA].kind]];
assert.match(g.build('a', 'path', 0, t), /can't do that/);
ok(g.roll('a', t, num <= 6 ? [1, num - 1] : [6, num - 6]));
assert.ok(g.players[0].hand[require('../game').TILE_RES[g.tiles[tA].kind]] > before);
assert.strictEqual(g.phase, 'main');

// Building: path must connect; give A goods.
const give = (p, h) => RES.forEach((r) => { g.players[p].hand[r] = h[r] || 0; });
give(0, { reed: 5, clay: 5, fruit: 5, salt: 5, copper: 5 });
const far = GEO.edges.findIndex((e, i) => ![e.a, e.b].some((v) => GEO.vertices[v].edges.some((x) => g.paths[x] === 0) || (g.buildings[v] && g.buildings[v].owner === 0)));
assert.match(g.build('a', 'path', far, t), /join/);
const myEdge = Number(Object.keys(g.paths).find((e) => g.paths[e] === 0 && (GEO.edges[e].a === spots[0] || GEO.edges[e].b === spots[0])));
const tip = GEO.edges[myEdge].a === spots[0] ? GEO.edges[myEdge].b : GEO.edges[myEdge].a;
const next = GEO.vertices[tip].edges.find((e) => g.paths[e] === undefined);
ok(g.build('a', 'path', next, t));
assert.strictEqual(g.players[0].hand.reed, 4);
// Town upgrade and monument.
ok(g.build('a', 'town', spots[0], t));
assert.strictEqual(g.buildings[spots[0]].kind, 'town');
assert.match(g.build('a', 'town', spots[0], t), /Upgrade one of your camps|Not enough/);
ok(g.build('a', 'monument', null, t));
assert.strictEqual(g.score(0), 2 + 1 + 1); // town + camp + monument
// Market: 3:1 with a town.
give(0, { salt: 3 });
ok(g.bankTrade('a', 'salt', 'copper', t));
assert.deepStrictEqual([g.players[0].hand.salt, g.players[0].hand.copper], [0, 1]);
assert.strictEqual(g.rate(1), 4);

// Player trade.
give(0, { reed: 2 }); give(1, { fruit: 1 }); give(2, {});
assert.match(g.makeOffer('a', { reed: 3 }, { fruit: 1 }, t), /don't have/);
ok(g.makeOffer('a', { reed: 2 }, { fruit: 1 }, t));
assert.match(g.respond('a', true), /isn't for you/);
assert.match(g.respond('c', true), /don't have/);
ok(g.respond('c', false));
ok(g.respond('b', true));
assert.deepStrictEqual([g.players[0].hand.reed, g.players[0].hand.fruit, g.players[1].hand.reed, g.players[1].hand.fruit], [0, 1, 2, 0]);
assert.strictEqual(g.offer, null);

// End turn; B rolls a 7: discard over 9 and storm + steal.
ok(g.endTurn('a', t));
assert.strictEqual(g.turn, 1);
give(2, { reed: 12 }); give(0, { clay: 1 });
ok(g.roll('b', t, [3, 4]));
assert.strictEqual(g.players[2].hand.reed, 6);
assert.strictEqual(g.phase, 'storm');
assert.match(g.moveStorm('b', g.storm, t), /different/);
const aTile = GEO.vertices[spots[0]].tiles.find((ti) => ti !== g.storm);
const cTiles = new Set(GEO.vertices[spots[2]].tiles.concat(GEO.vertices[spots[3]].tiles));
ok(g.moveStorm('b', aTile, t));
if (g.phase === 'storm') ok(g.takeFrom('b', g.victims(g.storm)[0], t));
assert.strictEqual(g.phase, 'main');
assert.strictEqual(g.players[1].hand.clay + g.players[1].hand.reed + g.players[1].hand.fruit + g.players[1].hand.salt + g.players[1].hand.copper > 0, true);

// Storm tile produces nothing.
ok(g.endTurn('b', t));
const stormNum = g.tiles[g.storm].num;
if (stormNum) {
  const h0 = JSON.stringify(g.players[0].hand);
  const onlyStorm = GEO.vertices[spots[0]].tiles.filter((ti) => g.tiles[ti].num === stormNum && ti !== g.storm).length === 0
    && GEO.vertices[spots[5]].tiles.filter((ti) => g.tiles[ti].num === stormNum).length === 0;
  ok(g.roll('c', t, stormNum <= 6 ? [1, stormNum - 1] : [6, stormNum - 6]));
  if (onlyStorm) assert.strictEqual(JSON.stringify(g.players[0].hand), h0);
} else ok(g.roll('c', t, [2, 3]));

// Long trail and winning.
const g2 = new Driftlands(P.slice(0, 2), { seed: 3, target: 5 });
g2.phase = 'main'; g2.turn = 0;
// A camp and a chain of 5 paths along one tile's edge loop.
const ring = GEO.tiles[10].corners;
g2.buildings[ring[0]] = { owner: 0, kind: 'camp' };
g2.players[0].hand = { reed: 9, clay: 9, fruit: 9, salt: 9, copper: 9 };
const edgeOf = (a, b) => GEO.edges.findIndex((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));
for (let k = 0; k < 4; k++) { ok(g2.build('a', 'path', edgeOf(ring[k], ring[k + 1]), 0)); }
assert.strictEqual(g2.trailLength(0), 4); assert.strictEqual(g2.longest, null);
ok(g2.build('a', 'path', edgeOf(ring[4], ring[5]), 0));
assert.strictEqual(g2.longest, 0);
assert.strictEqual(g2.score(0), 1 + 2);
// A rival camp in the middle cuts the trail.
g2.buildings[ring[2]] = { owner: 1, kind: 'camp' };
assert.ok(g2.trailLength(0) < 5);
delete g2.buildings[ring[2]];
ok(g2.build('a', 'town', ring[0], 0)); // 2 + 2 = 4
ok(g2.build('a', 'monument', null, 0)); // 5 -> win
assert.ok(g2.finished); assert.strictEqual(g2.winner, 0);

// Timeouts move the game along.
const g3 = new Driftlands(P.slice(0, 2), { seed: 8, turnSec: 10 });
let now = 0;
g3.touch(now);
for (let i = 0; i < 4; i++) { now += 10001; g3.tick(now); }
assert.strictEqual(g3.phase, 'roll');
assert.strictEqual(Object.keys(g3.buildings).length, 4); assert.strictEqual(Object.keys(g3.paths).length, 4);
now += 10001; g3.tick(now);
assert.ok(['main', 'roll'].includes(g3.phase));
for (let i = 0; i < 6; i++) { now += 10001; g3.tick(now); }
assert.ok(!g3.finished);

// Hands stay private.
const s = g.state(1);
assert.strictEqual(s.players[0].hand, null); assert.ok(s.players[1].hand);
assert.ok(!JSON.stringify(s).includes('"id":'));

// ---------- maps and setup options ----------
{
  const { GEOS, MAPS } = require('../game');
  for (const [k, geo] of Object.entries(GEOS)) {
    const seen = new Set([0]), st = [0];
    while (st.length) { const i = st.pop(); for (const j of geo.tiles[i].near) if (!seen.has(j)) { seen.add(j); st.push(j); } }
    assert.strictEqual(seen.size, geo.tiles.length, `${k} is one island`);
    for (const layout of ['random', 'balanced']) {
      for (let sd = 0; sd < 5; sd++) {
        const m = makeMap(mulberry32(sd), geo, layout);
        assert.strictEqual(m.length, geo.tiles.length);
        m.forEach((t, j) => {
          for (const k2 of geo.tiles[j].near) {
            if ((t.num === 6 || t.num === 8)) assert.ok(m[k2].num !== 6 && m[k2].num !== 8);
            if (layout === 'balanced') assert.notStrictEqual(m[k2].kind, t.kind, `${k} balanced kinds`);
          }
        });
      }
    }
    const gm = new Driftlands(P.slice(0, 3), { seed: 4, map: k });
    assert.strictEqual(gm.state(0).tiles.length, geo.tiles.length);
    assert.deepStrictEqual(gm.state(0).rows, MAPS[k].rows);
    assert.strictEqual(gm.tiles[gm.storm].kind, 'marsh');
  }
  // Starting kit and market rate.
  const gk = new Driftlands(P.slice(0, 2), { seed: 2, start: 'kit', market: 3 });
  assert.deepStrictEqual(gk.players[0].hand, { reed: 2, clay: 2, fruit: 1, salt: 1, copper: 0 });
  assert.strictEqual(gk.rate(0), 3);
  // Both camps pay out.
  const gb = new Driftlands(P.slice(0, 2), { seed: 2, start: 'both' });
  const v0 = gb.geo.vertices.findIndex((v, i) => v.tiles.length === 3 && v.tiles.every((t) => gb.tiles[t].kind !== 'marsh'));
  ok(gb.setupCamp(P[0].id, v0, t));
  assert.strictEqual(Object.values(gb.players[0].hand).reduce((a, b) => a + b, 0), 3);
  // No storm discards when the limit is off; a limit of 7 discards at 8.
  for (const [limit, held, after] of [[0, 15, 15], [7, 8, 4], [9, 8, 8]]) {
    const gs = new Driftlands(P.slice(0, 2), { seed: 5, stormLimit: limit });
    gs.phase = 'roll'; gs.turn = 0; gs.players[1].hand.reed = held;
    ok(gs.roll(P[0].id, t, [3, 4]));
    assert.strictEqual(gs.players[1].hand.reed, after, `storm limit ${limit}`);
  }
}

console.log('all driftlands tests passed');
