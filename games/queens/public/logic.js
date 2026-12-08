'use strict';
// N queens: place n queens on an n x n board so that no two attack each other.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QUEENS = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const attacks = (a, b) => a.r === b.r || a.c === b.c || Math.abs(a.r - b.r) === Math.abs(a.c - b.c);
  // Pairs of queens (indexes) that attack each other.
  function conflicts(qs) {
    const out = [];
    for (let i = 0; i < qs.length; i++) for (let j = i + 1; j < qs.length; j++) if (attacks(qs[i], qs[j])) out.push([i, j]);
    return out;
  }
  // Squares attacked by any queen.
  function attacked(qs, n) {
    const set = new Set();
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qs.some((q) => attacks(q, { r, c }))) set.add(r * n + c);
    return set;
  }
  // Complete the given queens into a full solution, or null. Returns cols[r].
  function complete(qs, n, skip = new Set()) {
    if (conflicts(qs).length) return null;
    const cols = Array(n).fill(-1);
    for (const q of qs) cols[q.r] = q.c;
    const ok = (r, c) => { for (let k = 0; k < n; k++) if (cols[k] >= 0 && k !== r && (cols[k] === c || Math.abs(k - r) === Math.abs(cols[k] - c))) return false; return true; };
    const rec = (r) => {
      if (r === n) return !skip.has(cols.join(','));
      if (cols[r] >= 0) return rec(r + 1);
      for (let c = 0; c < n; c++) if (ok(r, c)) { cols[r] = c; if (rec(r + 1)) return true; cols[r] = -1; }
      return false;
    };
    return rec(0) ? cols.slice() : null;
  }
  function count(n) {
    let total = 0;
    const cols = [], rec = (r) => {
      if (r === n) { total++; return; }
      for (let c = 0; c < n; c++) if (cols.every((cc, k) => cc !== c && Math.abs(k - r) !== Math.abs(cc - c))) { cols.push(c); rec(r + 1); cols.pop(); }
    };
    rec(0);
    return total;
  }
  const key = (qs, n) => { const cols = Array(n).fill(-1); for (const q of qs) cols[q.r] = q.c; return cols.join(','); };
  return { attacks, conflicts, attacked, complete, count, key };
});
