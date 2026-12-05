'use strict';
// Fleetfall: two players hide a fleet on a 10x10 grid, then take turns firing
// at each other's grid. First to sink the whole enemy fleet wins.

const SIZE = 10;
const FLEET = [
  { name: 'Carrier', len: 5 },
  { name: 'Cruiser', len: 4 },
  { name: 'Destroyer', len: 3 },
  { name: 'Submarine', len: 3 },
  { name: 'Patrol boat', len: 2 },
];

// placements: one { r, c, dir: 'h'|'v' } per FLEET entry, in order.
// With partial, fewer placements are allowed (used while placing at random).
function buildFleet(placements, { noTouch = false, partial = false } = {}) {
  if (!Array.isArray(placements) || placements.length > FLEET.length || (!partial && placements.length !== FLEET.length)) return { error: 'Place every ship' };
  const taken = new Map();
  const ships = [];
  for (let k = 0; k < placements.length; k++) {
    const { r, c, dir } = placements[k] || {};
    if (!Number.isInteger(r) || !Number.isInteger(c) || (dir !== 'h' && dir !== 'v')) return { error: `Place your ${FLEET[k].name}` };
    const cells = [];
    for (let i = 0; i < FLEET[k].len; i++) {
      const rr = r + (dir === 'v' ? i : 0), cc = c + (dir === 'h' ? i : 0);
      if (rr < 0 || cc < 0 || rr >= SIZE || cc >= SIZE) return { error: `Your ${FLEET[k].name} is off the grid` };
      if (taken.has(`${rr},${cc}`)) return { error: `Your ${FLEET[k].name} overlaps your ${taken.get(`${rr},${cc}`)}` };
      cells.push([rr, cc]);
    }
    if (noTouch) {
      for (const [rr, cc] of cells) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const other = taken.get(`${rr + dr},${cc + dc}`);
        if (other) return { error: `Your ${FLEET[k].name} touches your ${other}` };
      }
    }
    for (const [rr, cc] of cells) taken.set(`${rr},${cc}`, FLEET[k].name);
    ships.push({ name: FLEET[k].name, len: FLEET[k].len, cells, hits: 0 });
  }
  return { ships };
}

function randomPlacements(rand = Math.random, { noTouch = false } = {}) {
  for (;;) {
    const out = [];
    for (let k = 0; k < FLEET.length; k++) {
      for (let tries = 0; tries < 300; tries++) {
        const p = { r: Math.floor(rand() * SIZE), c: Math.floor(rand() * SIZE), dir: rand() < 0.5 ? 'h' : 'v' };
        if (!buildFleet([...out, p], { noTouch, partial: true }).error) { out.push(p); break; }
      }
      if (out.length !== k + 1) break;
    }
    if (out.length === FLEET.length) return out;
  }
}

class Fleetfall {
  constructor(players, { first = 0, noTouch = false } = {}) {
    if (players.length !== 2) throw new Error('Fleetfall needs exactly 2 players');
    this.players = players.map((p) => ({ id: p.id, name: p.name, ships: null, shots: new Map() })); // shots fired BY this player: "r,c" -> 'miss'|'hit'
    this.noTouch = noTouch;
    this.phase = 'place';
    this.turn = first;
    this.winner = null;
    this.reason = null;
    this.last = null; // { by, r, c, result, sunk }
    this.log = [];
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  get finished() { return this.phase === 'over'; }
  say(s) { this.log.push(s); this.log = this.log.slice(-12); }

  setFleet(id, placements) {
    if (this.phase !== 'place') return 'Fleets are already locked in';
    const i = this.idx(id);
    if (i < 0) return 'You are not playing';
    const r = buildFleet(placements, { noTouch: this.noTouch });
    if (r.error) return r.error;
    this.players[i].ships = r.ships;
    if (this.players.every((p) => p.ships)) { this.phase = 'battle'; this.say('Both fleets are hidden. Open fire!'); }
    return null;
  }

  clearFleet(id) {
    if (this.phase !== 'place') return 'Fleets are already locked in';
    const i = this.idx(id);
    if (i < 0) return 'You are not playing';
    this.players[i].ships = null;
    return null;
  }

  fire(id, r, c) {
    if (this.phase !== 'battle') return 'Not firing yet';
    const i = this.idx(id);
    if (i !== this.turn) return 'Not your turn';
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r >= SIZE || c >= SIZE) return 'Off the grid';
    const me = this.players[i], foe = this.players[1 - i];
    const key = `${r},${c}`;
    if (me.shots.has(key)) return 'You already fired there';
    const ship = foe.ships.find((s) => s.cells.some(([rr, cc]) => rr === r && cc === c));
    const at = `${String.fromCharCode(65 + r)}${c + 1}`;
    let sunk = null;
    if (ship) {
      me.shots.set(key, 'hit');
      ship.hits++;
      if (ship.hits === ship.len) { sunk = ship.name; this.say(`${me.name} fired at ${at}: hit, and sank the ${ship.name}!`); }
      else this.say(`${me.name} fired at ${at}: hit`);
    } else {
      me.shots.set(key, 'miss');
      this.say(`${me.name} fired at ${at}: miss`);
    }
    this.last = { by: i, r, c, result: ship ? 'hit' : 'miss', sunk };
    if (foe.ships.every((s) => s.hits === s.len)) { this.phase = 'over'; this.winner = i; this.reason = 'sunk'; this.turn = -1; return null; }
    this.turn = 1 - i;
    return null;
  }

  resign(id) {
    if (this.phase === 'over') return 'The game is over';
    const i = this.idx(id);
    if (i < 0) return 'You are not playing';
    this.phase = 'over'; this.winner = 1 - i; this.reason = 'resign'; this.turn = -1;
    return null;
  }

  // viewer: seat index or -1. For each player: their fleet (own view or at game end),
  // shots they fired, and which enemy ships they've sunk (with cells).
  state(viewer) {
    const over = this.phase === 'over';
    return {
      phase: this.phase,
      size: SIZE,
      fleet: FLEET,
      noTouch: this.noTouch,
      turn: this.turn,
      winner: this.winner,
      reason: this.reason,
      last: this.last,
      log: this.log,
      players: this.players.map((p, i) => {
        const foe = this.players[1 - i];
        return {
          name: p.name,
          ready: !!p.ships,
          ships: p.ships && (i === viewer || over) ? p.ships.map((s) => ({ name: s.name, cells: s.cells, sunk: s.hits === s.len })) : null,
          shots: [...p.shots].map(([k, v]) => { const [r, c] = k.split(',').map(Number); return { r, c, result: v }; }),
          sunkEnemy: foe.ships ? foe.ships.filter((s) => s.hits === s.len).map((s) => ({ name: s.name, cells: s.cells })) : [],
          afloat: p.ships ? p.ships.filter((s) => s.hits < s.len).length : FLEET.length,
        };
      }),
    };
  }
}

module.exports = { Fleetfall, FLEET, SIZE, buildFleet, randomPlacements };
