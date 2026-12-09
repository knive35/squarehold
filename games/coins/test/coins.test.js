'use strict';
const assert = require('assert');
const C = require('../public/logic');

const v = C.VARIANTS.twelve;
assert.strictEqual(C.allHyps(v).length, 24);
assert.strictEqual(C.allHyps(C.VARIANTS.nine).length, 9);
assert.strictEqual(C.outcome({ c: 0, d: 1 }, [0], [1]), 'left');
assert.strictEqual(C.outcome({ c: 0, d: -1 }, [0], [1]), 'right');
assert.strictEqual(C.outcome({ c: 5, d: -1 }, [0], [1]), 'even');

// The classic 12-coin strategy (coins numbered from 0) finds every fake in 3 weighings.
function classic(scale) {
  const r1 = scale([0, 1, 2, 3], [4, 5, 6, 7]);
  if (r1 === 'even') {
    const r2 = scale([8, 9, 10], [0, 1, 2]);
    if (r2 === 'even') return scale([11], [0]) === 'left' ? [11, 1] : [11, -1];
    const d = r2 === 'left' ? 1 : -1;
    const r3 = scale([8], [9]);
    if (r3 === 'even') return [10, d];
    return [(r3 === 'left') === (d > 0) ? 8 : 9, d];
  }
  // Make "left down" the case: swap names when right went down.
  const flip = r1 === 'right';
  const H = flip ? [4, 5, 6, 7] : [0, 1, 2, 3], L = flip ? [0, 1, 2, 3] : [4, 5, 6, 7];
  const down = (r) => (flip ? { left: 'right', right: 'left', even: 'even' }[r] : r);
  // Weigh H0,H1,L0 against H2,L1,genuine(8).
  const r2 = down(flip ? scale([H[2], L[1], 8], [H[0], H[1], L[0]]) : scale([H[0], H[1], L[0]], [H[2], L[1], 8]));
  if (r2 === 'even') {   // H3 heavy, L2 or L3 light
    const r3 = scale([L[2]], [L[3]]);
    return r3 === 'even' ? [H[3], 1] : r3 === 'right' ? [L[2], -1] : [L[3], -1];
  }
  if (r2 === 'left') {   // H0 or H1 heavy, or L1 light
    const r3 = scale([H[0]], [H[1]]);
    return r3 === 'even' ? [L[1], -1] : r3 === 'left' ? [H[0], 1] : [H[1], 1];
  }
  // H2 heavy or L0 light
  return scale([H[2]], [8]) === 'even' ? [L[0], -1] : [H[2], 1];
}
for (const h of C.allHyps(v)) {
  let n = 0;
  const got = classic((l, r) => { n++; return C.outcome(h, l, r); });
  assert.deepStrictEqual(got, [h.c, h.d], JSON.stringify(h));
  assert.ok(n <= 3);
}
// The tricky scale keeps the biggest group alive.
const hy = C.allHyps(v);
const res = C.trickyOutcome(hy, [0], [1]);
assert.strictEqual(res, 'even');
assert.strictEqual(C.consistent(hy, [0], [1], res).length, 20);
const st = C.coinStatus(C.consistent(hy, [0, 1, 2, 3], [4, 5, 6, 7], 'left'), 12);
assert.deepStrictEqual(st.slice(0, 9), ['heavy', 'heavy', 'heavy', 'heavy', 'light', 'light', 'light', 'light', 'genuine']);
console.log('coins ok');
