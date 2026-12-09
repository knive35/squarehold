'use strict';
// Water jugs: measure an exact amount using only unmarked jugs. Levels plus a BFS solver.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.JUGS = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  // tap: you can fill from the tap and pour out into the sink.
  // goal.any: some jug holds exactly that much. goal.split: the jugs hold exactly these amounts (any order).
  const LEVELS = [
    { name: 'Four from three and five', caps: [3, 5], start: [0, 0], tap: true, goal: { any: 4 } },
    { name: 'Share the jug', caps: [8, 5, 3], start: [8, 0, 0], tap: false, goal: { split: [4, 4, 0] } },
    { name: 'Six from four and nine', caps: [4, 9], start: [0, 0], tap: true, goal: { any: 6 } },
    { name: 'One from seven and eleven', caps: [7, 11], start: [0, 0], tap: true, goal: { any: 1 } },
    { name: 'Three jugs, eleven', caps: [5, 9, 13], start: [0, 0, 0], tap: true, goal: { any: 11 } },
    { name: 'Ten into halves', caps: [10, 7, 3], start: [10, 0, 0], tap: false, goal: { split: [5, 5, 0] } },
    { name: 'Twelve shared', caps: [12, 7, 5], start: [12, 0, 0], tap: false, goal: { split: [6, 6, 0] } },
  ];
  function moves(level, s) {
    const out = [];
    s.forEach((v, i) => {
      if (level.tap && v < level.caps[i]) out.push({ t: 'fill', i });
      if (level.tap && v > 0) out.push({ t: 'empty', i });
      if (v > 0) s.forEach((w, j) => { if (j !== i && w < level.caps[j]) out.push({ t: 'pour', i, j }); });
    });
    return out;
  }
  function apply(level, s, m) {
    const n = s.slice();
    if (m.t === 'fill') n[m.i] = level.caps[m.i];
    else if (m.t === 'empty') n[m.i] = 0;
    else { const amt = Math.min(n[m.i], level.caps[m.j] - n[m.j]); n[m.i] -= amt; n[m.j] += amt; }
    return n;
  }
  function done(level, s) {
    if (level.goal.any !== undefined) return s.includes(level.goal.any);
    const a = s.slice().sort((x, y) => x - y), b = level.goal.split.slice().sort((x, y) => x - y);
    return a.every((v, i) => v === b[i]);
  }
  // Shortest list of moves from s to the goal, or null.
  function solve(level, s) {
    const key = (x) => x.join(',');
    const prev = new Map([[key(s), null]]);
    const q = [s];
    while (q.length) {
      const cur = q.shift();
      if (done(level, cur)) {
        const path = [];
        let k = key(cur);
        while (prev.get(k)) { const p = prev.get(k); path.unshift(p.m); k = p.from; }
        return path;
      }
      for (const m of moves(level, cur)) {
        const nx = apply(level, cur, m), k = key(nx);
        if (!prev.has(k)) { prev.set(k, { from: key(cur), m }); q.push(nx); }
      }
    }
    return null;
  }
  return { LEVELS, moves, apply, done, solve };
});
