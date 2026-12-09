'use strict';
// Pancake flipping: stacks, flips and an optimal solver (IDA* with the gap heuristic).
// A stack is listed top first. Sizes are 1..n (1 = smallest). In the burnt version a
// negative size means the burnt side is facing up; the goal has every burnt side down.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PANCAKES = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  function flip(stack, k, burnt) {
    const top = stack.slice(0, k).reverse();
    return (burnt ? top.map((v) => -v) : top).concat(stack.slice(k));
  }
  const solved = (stack) => stack.every((v, i) => v === i + 1);
  // Lower bound on flips: each flip can fix at most one "gap" between neighbours.
  function gaps(stack, burnt) {
    const n = stack.length;
    let g = 0;
    for (let i = 0; i < n; i++) {
      const a = stack[i], b = i + 1 < n ? stack[i + 1] : n + 1;
      if (burnt ? b - a !== 1 : Math.abs(b - a) !== 1) g++;
    }
    // Burnt: a correctly placed but upside-down top pancake still needs a flip.
    return g;
  }
  function solve(start, burnt) {
    if (solved(start)) return [];
    const n = start.length;
    const path = [];
    let bound = gaps(start, burnt);
    const search = (s, g, last) => {
      const h = gaps(s, burnt);
      if (h === 0 && solved(s)) return true;
      const f = g + h;
      if (f > bound) { next = Math.min(next, f); return false; }
      for (let k = burnt ? 1 : 2; k <= n; k++) {
        if (k === last) continue;
        path.push(k);
        if (search(flip(s, k, burnt), g + 1, k)) return true;
        path.pop();
      }
      return false;
    };
    let next;
    for (;;) {
      next = Infinity;
      if (search(start, 0, 0)) return path.slice();
      if (next === Infinity) return null;
      bound = next;
    }
  }
  function scramble(n, burnt, rand = Math.random) {
    for (;;) {
      const s = [...Array(n)].map((_, i) => i + 1);
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [s[i], s[j]] = [s[j], s[i]]; }
      if (burnt) for (let i = 0; i < n; i++) if (rand() < 0.5) s[i] = -s[i];
      if (!solved(s) && gaps(s, burnt) >= Math.min(n - 1, 3)) return s;
    }
  }
  return { flip, solved, gaps, solve, scramble };
});
