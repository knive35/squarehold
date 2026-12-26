'use strict';
// Cornerstone bot: lays big stones first, keeps many corners open for itself, and covers the
// corners its rivals need.
const { between, pick, best } = require('../_shared/brain');
const { BY_ID } = require('./public/shapes');

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const CORNERS = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
const size = (m) => BY_ID[m.piece].cells.length;

function choose(g, level) {
  const c = g.turn, moves = g.legal(c);
  const big = Math.max(...moves.map(size));
  if (level === 'easy') return pick(moves.filter((m) => size(m) >= big - 1));

  const n = g.board.n, mine = g.colours[c].owner, mid = (n - 1) / 2;
  const danger = new Map(); // corners rivals could grow from
  g.colours.forEach((col, k) => {
    if (col.owner === mine || col.done) return;
    for (const [x, y] of g.anchors(k)) danger.set(y * n + x, (danger.get(y * n + x) || 0) + 1);
  });
  const early = g.colours[c].placed < 5;
  let pool = moves.filter((m) => size(m) >= big - 1);
  const limit = level === 'hard' ? 500 : 150;
  if (pool.length > limit) pool = pool.sort(() => Math.random() - 0.5).slice(0, limit);
  return best(pool, (m) => {
    const cells = g.cellsFor(m.piece, m.r, m.f, m.x, m.y);
    const own = new Set(cells.map(([x, y]) => y * n + x));
    let opened = 0, blocked = 0, centre = 0;
    const seen = new Set();
    for (const [x, y] of cells) {
      blocked += danger.get(y * n + x) || 0;
      centre -= Math.hypot(x - mid, y - mid);
      for (const [dx, dy] of CORNERS) {
        const ax = x + dx, ay = y + dy, k = ay * n + ax;
        if (seen.has(k) || own.has(k) || g.at(ax, ay) !== -1) continue;
        seen.add(k);
        if (SIDES.every(([sx, sy]) => g.at(ax + sx, ay + sy) !== c && !own.has((ay + sy) * n + ax + sx))) {
          // A corner with open ground beyond it is worth more.
          opened += 0.5 + SIDES.filter(([sx, sy]) => g.at(ax + sx, ay + sy) === -1).length * 0.2;
        }
      }
    }
    return cells.length * 3 + opened * 0.9 + blocked * (level === 'hard' ? 1.1 : 0.5)
      + (centre / cells.length) * (early ? 0.5 : 0.05) + Math.random() * (level === 'hard' ? 0.3 : 2);
  });
}

module.exports = {
  pending(g, id) {
    return g.phase === 'play' && g.colours[g.turn].owner === g.idx(id) ? { key: g.moves, delay: between(900, 1900) } : null;
  },
  act(g, id, level, now) { return g.place(id, choose(g, level), now); },
  choose,
};
