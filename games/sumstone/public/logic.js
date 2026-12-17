'use strict';
// Sumstone maths, shared by the server and the browser (window.SumLogic).
// A formula takes three different stones in order. The first stone gives only its number;
// the second and third bring their sign and number: n1 op2 n2 op3 n3.
// "rules" order does × and ÷ before + and −; "left" works strictly left to right.
(function (root) {
  const OPS = ['+', '-', '*', '/'];
  const SHOW = { '+': '+', '-': '−', '*': '×', '/': '÷' };
  const LETTERS = 'ABCDEFGHIJ';
  const KINS = ['sun', 'moon', 'earth'];

  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
  const frac = (n, d = 1) => { if (d < 0) { n = -n; d = -d; } const g = gcd(n, d); return { n: n / g, d: d / g }; };
  function apply(a, op, b) {
    switch (op) {
      case '+': return frac(a.n * b.d + b.n * a.d, a.d * b.d);
      case '-': return frac(a.n * b.d - b.n * a.d, a.d * b.d);
      case '*': return frac(a.n * b.n, a.d * b.d);
      default: return frac(a.n * b.d, a.d * b.n);
    }
  }
  const high = (op) => op === '*' || op === '/';

  // Value of stones [x, y, z] (each {op, n}) as a fraction.
  function value(stones, order = 'rules') {
    const [x, y, z] = stones;
    const a = frac(x.n), b = frac(y.n), c = frac(z.n);
    if (order === 'rules' && high(z.op) && !high(y.op)) return apply(a, y.op, apply(b, z.op, c));
    return apply(apply(a, y.op, b), z.op, c);
  }
  const hits = (stones, target, order) => { const v = value(stones, order); return v.d === 1 && v.n === target; };

  // Kin rule: three stones all of one kin, or all of different kins.
  const kinOk = (stones) => { const k = new Set(stones.map((s) => s.kin)); return k.size !== 2; };

  const text = (stones) => stones.map((s, i) => (i ? `${SHOW[s.op]} ${s.n}` : `${s.n}`)).join(' ');
  const key = (idx) => idx.slice().sort((a, b) => a - b).map((i) => LETTERS[i]).join('');

  const PERMS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

  // Every set of three stones, with the whole-number results any order of it can make.
  // Returns Map target -> [{ key, order: [i,j,k] }] (one example order per set).
  function solutions(tiles, o = {}) {
    const order = o.order || 'rules';
    const map = new Map();
    for (let i = 0; i < tiles.length; i++) for (let j = i + 1; j < tiles.length; j++) for (let k = j + 1; k < tiles.length; k++) {
      const set = [i, j, k];
      if (o.kin && !kinOk(set.map((t) => tiles[t]))) continue;
      const seen = new Set();
      for (const p of PERMS) {
        const idx = p.map((q) => set[q]);
        const v = value(idx.map((t) => tiles[t]), order);
        if (v.d !== 1 || seen.has(v.n)) continue;
        seen.add(v.n);
        if (!map.has(v.n)) map.set(v.n, []);
        map.get(v.n).push({ key: key(set), order: idx });
      }
    }
    return map;
  }

  const api = { OPS, SHOW, LETTERS, KINS, value, hits, kinOk, text, key, solutions };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SumLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
