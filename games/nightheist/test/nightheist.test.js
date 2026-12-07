'use strict';
const assert = require('assert');
const { NightHeist, plan, distances } = require('../game');
const { BOARDS } = require('../maps');

const ok = (e) => assert.strictEqual(e, null, e);
const P = (n) => [...Array(n)].map((_, i) => ({ id: `p${i}`, name: `P${i}` }));
const t = 1000;

// ---------- scaling ----------
for (let n = 3; n <= 14; n++) {
  const s = plan(n);
  assert.ok(s.thieves >= 1 && s.police >= 2, `n=${n}`);
  assert.ok(s.teams >= 1 && s.teams <= 3);
  assert.ok(s.moles <= s.teams);
  assert.strictEqual(s.thieves + s.police, n);
}
assert.deepStrictEqual([plan(4).thieves, plan(8).thieves, plan(14).thieves], [1, 2, 3]);
assert.deepStrictEqual([plan(4).moles, plan(8).moles, plan(14).moles], [0, 1, 2]);
assert.strictEqual(plan(14).teams, 3);
assert.strictEqual(plan(14).target, 16);
assert.strictEqual(plan(8, { moles: 'none' }).moles, 0);
assert.strictEqual(plan(4, { thieves: 3 }).thieves, 2); // always leave 2 police
assert.strictEqual(plan(6, { teams: 3 }).teams, 2);    // squads need 2 officers

for (const key of Object.keys(BOARDS)) {
  for (const n of [3, 7, 14]) {
    const g = new NightHeist(P(n), { map: key, seed: n });
    const thieves = g.players.filter((p) => p.role === 'thief').length;
    assert.strictEqual(thieves, g.setup.thieves);
    assert.strictEqual(g.players.filter((p) => p.mole).length, g.setup.moles);
    const moleTeams = g.players.filter((p) => p.mole).map((p) => p.team);
    assert.strictEqual(new Set(moleTeams).size, moleTeams.length, 'moles in different squads');
    assert.ok(g.totalLoot >= g.target * 1.5, `${key} has enough loot`);
    assert.ok(g.board.nodes.some((v) => g.canHide(v.id)));
  }
}

// ---------- a scripted game ----------
const g = new NightHeist(P(8), { map: 'harbor', seed: 42, sightings: 3 });
const thieves = g.players.map((p, i) => i).filter((i) => g.players[i].role === 'thief');
const cops = g.police();
const mole = g.players.findIndex((p) => p.mole);
const honest = cops.find((c) => !g.players[c].mole);
assert.strictEqual(thieves.length, 2); assert.ok(mole >= 0);

// Privacy before anything moves.
const sCop = g.state(honest), sThief = g.state(thieves[0]), sMole = g.state(mole);
assert.strictEqual(sCop.loot, null); assert.ok(sThief.loot);
assert.ok(sCop.players.every((p) => p.mole === undefined), 'police cannot see moles');
assert.strictEqual(sThief.players[mole].mole, true);
assert.strictEqual(sMole.players[mole].mole, true);
assert.ok(sCop.players.filter((p) => p.role === 'thief').every((p) => p.at === null));
assert.ok(!JSON.stringify(sCop).includes('"id":"p'), 'no reconnect tokens');
assert.deepStrictEqual(sCop.chats.den, undefined);
assert.ok(sMole.chats.den && sMole.chats[`t${g.players[mole].team}`]);

// Hideouts.
const B = g.board, lab = (l) => B.nodes.find((n) => n.label === l).id;
assert.ok(g.hide(`p${honest}`, lab('A1'), t));
assert.ok(g.hide(`p${thieves[0]}`, g.station, t));
ok(g.hide(`p${thieves[0]}`, lab('A1'), t));
assert.strictEqual(g.phase, 'hide');
ok(g.hide(`p${thieves[1]}`, lab('I1'), t));
assert.strictEqual(g.phase, 'thieves'); assert.strictEqual(g.round, 1);

// Thief moves: up to 2 steps along streets or tunnels, never onto a squad.
const A1 = lab('A1'), B1 = lab('B1'), C1 = lab('C1');
assert.ok(g.move(`p${thieves[0]}`, [B1, C1, lab('D1')], t), 'too far');
assert.ok(g.move(`p${thieves[0]}`, [C1], t), 'not linked');
const lootB1 = g.loot[B1] + g.loot[C1];
ok(g.move(`p${thieves[0]}`, [B1, C1], t));
assert.strictEqual(g.phase, 'thieves');
const I6 = lab('I6');
ok(g.move(`p${thieves[1]}`, [lab('E6')], t)); // tunnel I1 -> E6
assert.strictEqual(g.phase, 'police');
assert.strictEqual(g.players[thieves[0]].loot, lootB1);
assert.strictEqual(g.players[thieves[1]].at, lab('E6'));
void I6;

// Police votes: majority per squad.
const team = g.players[honest].team;
const mates = cops.filter((c) => g.players[c].team === team);
const reach = g.reachable(team);
assert.ok(!reach.includes(A1), 'A1 is too far for a 2-step squad');
assert.ok(g.vote(`p${honest}`, A1, 'search', t));
const target = reach.find((v) => v !== g.station);
assert.ok(target !== undefined);
for (const c of cops) ok(g.vote(`p${c}`, g.players[c].team === team ? target : g.station, 'search', t));
assert.strictEqual(g.phase, 'thieves'); assert.strictEqual(g.round, 2);
const rep = g.reports.find((r) => r.team === team && r.round === 1);
assert.strictEqual(rep.node, target);
assert.ok(Array.isArray(rep.found));
// Only that squad (and the thieves' side) sees the search result.
const other = cops.find((c) => g.players[c].team !== team && !g.players[c].mole);
if (other !== undefined) assert.strictEqual(g.state(other).reports.find((r) => r.team === team).found, undefined);
assert.ok(g.state(mates[0]).reports.find((r) => r.team === team).found);

// Tracks: a thief stood on C1 in round 1.
assert.deepStrictEqual(g.trail[C1], [1]);
assert.deepStrictEqual(g.trail[A1], [0]);

// Squads block thieves.
g.squads[0].at = lab('D1');
assert.ok(g.move(`p${thieves[0]}`, [lab('D1')], t), 'blocked');
ok(g.move(`p${thieves[0]}`, [], t));
ok(g.move(`p${thieves[1]}`, [], t));
// Round 2 police: arrest the thief at C1.
assert.strictEqual(g.phase, 'police');
const t0 = g.players[thieves[0]];
const d = distances(B, g.squads[0].at);
assert.ok(d[C1] <= 2);
for (const c of cops) ok(g.vote(`p${c}`, g.players[c].team === 0 ? C1 : g.squads[g.players[c].team].at, g.players[c].team === 0 ? 'arrest' : 'search', t));
assert.ok(t0.caught); assert.strictEqual(t0.loot, 0, 'loot confiscated');
assert.strictEqual(g.state(honest).players[thieves[0]].at, C1, 'caught thieves are shown');

// Round 3: sighting reveals the free thief.
ok(g.move(`p${thieves[1]}`, [], t));
assert.strictEqual(g.sightings.length, 1);
assert.strictEqual(g.sightings[0].node, g.players[thieves[1]].at);

// Chat channels.
ok(g.chat(`p${honest}`, `t${team}`, 'go north'));
assert.ok(g.chat(`p${honest}`, 'den', 'hi'));
ok(g.chat(`p${mole}`, 'den', 'they search E1'));
assert.strictEqual(g.state(honest).chats.den, undefined);
assert.strictEqual(g.state(thieves[1]).chats.den.length, 1);

// Timeouts: police phase resolves with whatever votes are in.
assert.strictEqual(g.phase, 'police');
assert.ok(g.tick(g.deadline + 1));
assert.strictEqual(g.phase, 'thieves');

// Thieves win by reaching the target; then the mole vote.
g.players[thieves[1]].loot = g.target;
ok(g.move(`p${thieves[1]}`, [], t));
assert.strictEqual(g.side, 'thieves'); assert.strictEqual(g.phase, 'unmask');
// The mole's squad names the mole: they lose their share of the win.
const moleTeam = g.players[mole].team;
for (const c of cops) ok(g.accuse(`p${c}`, g.players[c].team === moleTeam && c !== mole ? mole : -1, t));
assert.strictEqual(g.phase, 'over');
assert.ok(g.unmasked.includes(mole));
assert.ok(g.won(thieves[0]) && g.won(thieves[1]));
assert.ok(!g.won(mole)); assert.ok(!g.won(honest));
assert.strictEqual(g.state(honest).players[mole].mole, true, 'everything revealed at the end');

// Police win when the rounds run out; no moles means no vote.
const g2 = new NightHeist(P(4), { map: 'casino', seed: 3, rounds: 10 });
assert.strictEqual(g2.setup.moles, 0);
g2.touch(t);
g2.tick(g2.deadline + 1);
for (let r = 0; r < 10; r++) { g2.tick(g2.deadline + 1); g2.tick(g2.deadline + 1); }
assert.strictEqual(g2.phase, 'over');
assert.ok(['police', 'thieves'].includes(g2.side));
if (g2.side === 'police') assert.ok(g2.won(g2.police()[0]));

// Arresting every thief ends it.
const g3 = new NightHeist(P(3), { map: 'casino', seed: 1 });
const th = g3.players.findIndex((p) => p.role === 'thief');
g3.touch(t);
g3.tick(g3.deadline + 1);
ok(g3.move(`p${th}`, [], t));
const at = g3.players[th].at;
g3.squads[0].at = g3.board.adj[at][0];
for (const c of g3.police()) ok(g3.vote(`p${c}`, at, 'arrest', t));
assert.strictEqual(g3.phase, 'over'); assert.strictEqual(g3.side, 'police');

console.log('all nightheist tests passed');
