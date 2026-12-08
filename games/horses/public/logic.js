'use strict';
// 25 Horses: race logic and "what do the races prove" checks. Works in the browser and in Node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HORSES = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const N = 25, LANES = 5, TOP = 3, BEST = 7;

  // rank[h] = finishing position of horse h among all 25 (0 = fastest).
  function newField(rand = Math.random) {
    const rank = [...Array(N).keys()];
    for (let i = N - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [rank[i], rank[j]] = [rank[j], rank[i]]; }
    return rank;
  }
  const race = (rank, ids) => ids.slice().sort((a, b) => rank[a] - rank[b]);

  // faster[a] = set of horses known to be slower than a, from race results (transitive).
  function knowledge(races, n = N) {
    const slower = [...Array(n)].map(() => new Set());
    for (const r of races) for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) slower[r[i]].add(r[j]);
    // Transitive closure (n is small).
    let changed = true;
    while (changed) {
      changed = false;
      for (let a = 0; a < n; a++) for (const b of [...slower[a]]) for (const c of slower[b]) if (!slower[a].has(c)) { slower[a].add(c); changed = true; }
    }
    const fasterCount = Array(n).fill(0);
    for (let a = 0; a < n; a++) for (const b of slower[a]) fasterCount[b]++;
    return { slower, fasterCount };
  }
  // Horses that could still be in the top k.
  const candidates = (races, k = TOP, n = N) => {
    const { fasterCount } = knowledge(races, n);
    return [...Array(n).keys()].filter((h) => fasterCount[h] < k);
  };
  // The top k in order if the races force it, else null.
  function proven(races, k = TOP, n = N) {
    const { slower } = knowledge(races, n);
    let left = new Set([...Array(n).keys()]);
    const out = [];
    for (let step = 0; step < k; step++) {
      const minimal = [...left].filter((h) => ![...left].some((o) => o !== h && slower[o].has(h)));
      if (minimal.length !== 1) return null;
      out.push(minimal[0]);
      left.delete(minimal[0]);
    }
    return out;
  }
  // The classic 7-race plan, as a function of results so far.
  function nextOptimalRace(races) {
    const heats = [0, 1, 2, 3, 4].map((g) => [0, 1, 2, 3, 4].map((i) => g * 5 + i));
    if (races.length < 5) return heats[races.length];
    const winnersOf = races.slice(0, 5).map((r) => r[0]);
    if (races.length === 5) return winnersOf;
    if (races.length === 6) {
      const order = races[5];                                   // heat winners, fastest first
      const heatOf = (h) => races.slice(0, 5).find((r) => r.includes(h));
      const A = heatOf(order[0]), B = heatOf(order[1]), C = heatOf(order[2]);
      return [A[1], A[2], B[0], B[1], C[0]];
    }
    return null;
  }
  return { N, LANES, TOP, BEST, newField, race, knowledge, candidates, proven, nextOptimalRace };
});
