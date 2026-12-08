'use strict';
// Counterfeit coin: one fake coin among n, found with a balance scale in a few weighings.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.COINS = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const VARIANTS = {
    twelve: { n: 12, heavyOnly: false, weighings: 3, name: '12 coins, heavier or lighter, 3 weighings' },
    nine: { n: 9, heavyOnly: true, weighings: 2, name: '9 coins, the fake is heavier, 2 weighings' },
    twentyseven: { n: 27, heavyOnly: true, weighings: 3, name: '27 coins, the fake is heavier, 3 weighings' },
  };
  // A hypothesis is { c: coin index, d: +1 heavier or -1 lighter }.
  const allHyps = (v) => {
    const out = [];
    for (let c = 0; c < v.n; c++) { out.push({ c, d: 1 }); if (!v.heavyOnly) out.push({ c, d: -1 }); }
    return out;
  };
  // Which pan goes down: 'left', 'right' or 'even'.
  function outcome(h, left, right) {
    if (left.includes(h.c)) return h.d > 0 ? 'left' : 'right';
    if (right.includes(h.c)) return h.d > 0 ? 'right' : 'left';
    return 'even';
  }
  const consistent = (hyps, left, right, res) => hyps.filter((h) => outcome(h, left, right) === res);
  // Tricky scale: answer so that as many possibilities as possible stay open.
  function trickyOutcome(hyps, left, right, rand = Math.random) {
    const groups = { left: [], right: [], even: [] };
    for (const h of hyps) groups[outcome(h, left, right)].push(h);
    const max = Math.max(...Object.values(groups).map((g) => g.length));
    const best = Object.keys(groups).filter((k) => groups[k].length === max);
    return best[Math.floor(rand() * best.length)];
  }
  // What we know about each coin given the remaining possibilities.
  function coinStatus(hyps, n) {
    return [...Array(n)].map((_, c) => {
      const heavy = hyps.some((h) => h.c === c && h.d > 0), light = hyps.some((h) => h.c === c && h.d < 0);
      return heavy && light ? 'either' : heavy ? 'heavy' : light ? 'light' : 'genuine';
    });
  }
  return { VARIANTS, allHyps, outcome, consistent, trickyOutcome, coinStatus };
});
