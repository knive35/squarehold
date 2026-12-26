'use strict';
// Fleetfall bot. It counts how many ways the ships still afloat could cover each square, given
// only its own hits and misses, and fires where that count is highest.
const { between, pick, best } = require('../_shared/brain');
const { FLEET, SIZE, randomPlacements } = require('./game');

function choose(st, seat, level) {
  const me = st.players[seat];
  const at = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  for (const s of me.shots) at[s.r][s.c] = s.result;
  const sunk = new Set();
  for (const s of me.sunkEnemy) {
    sunk.add(s.name);
    for (const [r, c] of s.cells) {
      at[r][c] = 'sunk';
      if (!st.noTouch) continue;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (at[r + dr] && at[r + dr][c + dc] === null) at[r + dr][c + dc] = 'clear';
    }
  }
  const open = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (at[r][c] === null) open.push([r, c]);
  const free = open.length ? open : [];
  const nextToHit = ([r, c]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => at[r + dr] && at[r + dr][c + dc] === 'hit');
  if (level === 'easy') { const near = free.filter(nextToHit); return pick(near.length && Math.random() < 0.8 ? near : free); }

  const heat = at.map((row) => row.map(() => 0));
  const hunting = free.some(nextToHit);
  for (const ship of FLEET) {
    if (sunk.has(ship.name)) continue;
    for (const [dr, dc] of [[0, 1], [1, 0]]) for (let r = 0; r + dr * (ship.len - 1) < SIZE; r++) for (let c = 0; c + dc * (ship.len - 1) < SIZE; c++) {
      let hits = 0, ok = true;
      for (let k = 0; k < ship.len && ok; k++) { const v = at[r + dr * k][c + dc * k]; if (v === 'hit') hits++; else if (v !== null) ok = false; }
      if (!ok || (hunting && !hits)) continue;
      for (let k = 0; k < ship.len; k++) if (at[r + dr * k][c + dc * k] === null) heat[r + dr * k][c + dc * k] += 20 ** hits;
    }
  }
  // Normal hunts well but searches loosely; hard also keeps to one colour of the checkerboard.
  const wobble = level === 'hard' ? 0.05 : 0.6;
  return best(free, ([r, c]) => heat[r][c] * (1 - Math.random() * (hunting ? 0.02 : wobble)) * (level === 'hard' && !hunting && (r + c) % 2 ? 0.6 : 1));
}

module.exports = {
  pending(g, id) {
    const i = g.idx(id);
    if (g.phase === 'place') return g.players[i].ships ? null : { key: 'place', delay: between(800, 1800) };
    return g.phase === 'battle' && g.turn === i ? { key: `fire${g.players[i].shots.size}`, delay: between(900, 1800) } : null;
  },
  act(g, id, level) {
    if (g.phase === 'place') return g.setFleet(id, randomPlacements(Math.random, { noTouch: g.noTouch }));
    const i = g.idx(id);
    const [r, c] = choose(g.state(i), i, level);
    return g.fire(id, r, c);
  },
  choose,
};
