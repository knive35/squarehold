'use strict';
// Vaultword logic: the 26 cards, the clue types and a generator whose clues fit exactly one
// set of four cards. Loads in Node and in the browser.
(function (root) {
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const COLORS = ['pink', 'green', 'blue', 'amber'];
  const SHAPES = ['circle', 'star', 'triangle', 'square'];
  const SIZE = 26;
  const ORD = ['first', 'second', 'third', 'fourth'];
  const RANK = ['lowest', 'second-lowest', 'second-highest', 'highest'];
  const FREQ = ['most often', 'second most often', 'third most often', 'least often'];
  // How many cards of each colour (or shape). Always four different counts, so that
  // "appears most often" has one answer.
  const SPREADS = [[10, 7, 5, 4], [9, 8, 5, 4], [9, 7, 6, 4], [8, 7, 6, 5], [11, 7, 5, 3], [10, 8, 5, 3]];

  const pick = (a, rand) => a[Math.floor(rand() * a.length)];
  function shuffle(a, rand) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // ---------- cards ----------
  function dealCards(maxNumber, rand) {
    const numbers = shuffle(Array.from({ length: maxNumber }, (_, i) => i + 1), rand).slice(0, SIZE);
    const spread = (kinds) => {
      const counts = pick(SPREADS, rand);
      return shuffle(shuffle(kinds.slice(), rand).flatMap((k, i) => Array(counts[i]).fill(k)), rand);
    };
    const colors = spread(COLORS), shapes = spread(SHAPES);
    return numbers.map((n, i) => ({ l: LETTERS[i], n, c: colors[i], s: shapes[i] }));
  }
  // Kinds from the most to the least common.
  function byFrequency(cards, key) {
    const count = {};
    for (const c of cards) count[c[key]] = (count[c[key]] || 0) + 1;
    return Object.keys(count).sort((a, b) => count[b] - count[a]);
  }
  const context = (cards) => ({ cards, c: byFrequency(cards, 'c'), s: byFrequency(cards, 's') });

  // Four card positions, seen the two ways clues talk about them: by letter and by number.
  function view(cards, four) {
    const a = four.slice().sort((x, y) => x - y).map((i) => cards[i]);
    const r = a.slice().sort((x, y) => x.n - y.n);
    return { a, r, sum: a[0].n + a[1].n + a[2].n + a[3].n };
  }
  const kinds = (a, key) => new Set(a.map((x) => x[key])).size;
  const NOUN = { c: 'colour', s: 'shape' };
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const compare = (op, v, x) => (op === 'eq' ? v === x : op === 'max' ? v <= x : v >= x);
  const amount = (op, x) => (op === 'eq' ? `is ${x}` : op === 'max' ? `is at most ${x}` : `is at least ${x}`);

  // ---------- clues ----------
  // Each clue is plain data { t, ... }. `value` is what the clue measures, `text` how it reads.
  const CLUES = {
    kinds: {
      test: (v, q) => kinds(v.a, q.k) === q.x,
      text: (q) => (q.x === 1 ? `All four cards share one ${NOUN[q.k]}.` : `The four cards show exactly ${q.x} different ${NOUN[q.k]}s.`),
      why: (v, q) => [...new Set(v.a.map((x) => x[q.k]))].join(', '),
    },
    sum: {
      test: (v, q) => compare(q.op, v.sum, q.x),
      text: (q) => `The sum of all four numbers ${amount(q.op, q.x)}.`,
      why: (v) => `${v.a.map((x) => x.n).join(' + ')} = ${v.sum}`,
    },
    diff: {
      test: (v, q) => Math.abs(v.a[q.i].n - v.a[q.j].n) === q.x,
      text: (q) => `The numbers on the ${ORD[q.i]} and ${ORD[q.j]} cards differ by ${q.x}.`,
      why: (v, q) => `${v.a[q.i].n} and ${v.a[q.j].n}`,
    },
    pair: {
      test: (v, q) => compare(q.op, v.a[q.i].n + v.a[q.j].n, q.x),
      text: (q) => `The sum of the ${ORD[q.i]} and ${ORD[q.j]} cards' numbers ${amount(q.op, q.x)}.`,
      why: (v, q) => `${v.a[q.i].n} + ${v.a[q.j].n} = ${v.a[q.i].n + v.a[q.j].n}`,
    },
    product: {
      test: (v, q) => compare(q.op, v.a[q.i].n * v.a[q.j].n, q.x),
      text: (q) => `The product of the ${ORD[q.i]} and ${ORD[q.j]} cards' numbers ${amount(q.op, q.x)}.`,
      why: (v, q) => `${v.a[q.i].n} × ${v.a[q.j].n} = ${v.a[q.i].n * v.a[q.j].n}`,
    },
    ends: {
      test: (v, q) => compare(q.op, v.r[0].n + v.r[3].n, q.x),
      text: (q) => `The sum of the highest and lowest numbers ${amount(q.op, q.x)}.`,
      why: (v) => `${v.r[3].n} + ${v.r[0].n} = ${v.r[3].n + v.r[0].n}`,
    },
    freq: {
      test: (v, q, ctx) => v.r[q.r][q.k] === ctx[q.k][q.f],
      text: (q) => `The card with the ${RANK[q.r]} number has the ${NOUN[q.k]} that appears ${FREQ[q.f]} among all 26 cards.`,
      why: (v, q) => `${v.r[q.r].l} (${v.r[q.r].n}) is ${v.r[q.r][q.k]}`,
    },
    place: {
      test: (v, q) => v.a[q.i] === v.r[q.r],
      text: (q) => `The ${ORD[q.i]} card has the ${RANK[q.r]} number.`,
      why: (v, q) => `${v.a[q.i].l} is ${v.a[q.i].n}`,
    },
    same: {
      test: (v, q) => (v.a[q.i][q.k] === v.a[q.j][q.k]) === q.y,
      text: (q) => `The ${ORD[q.i]} and ${ORD[q.j]} cards have ${q.y ? 'the same' : 'different'} ${NOUN[q.k]}${q.y ? '' : 's'}.`,
      why: (v, q) => `${v.a[q.i][q.k]} and ${v.a[q.j][q.k]}`,
    },
    even: {
      test: (v, q) => v.a.filter((x) => x.n % 2 === 0).length === q.x,
      text: (q) => (q.x === 0 ? 'All four numbers are odd.' : q.x === 4 ? 'All four numbers are even.' : `Exactly ${plural(q.x, 'number')} ${q.x === 1 ? 'is' : 'are'} even.`),
      why: (v) => v.a.map((x) => x.n).join(', '),
    },
    is: {
      test: (v, q) => v.a[q.i][q.k] === q.x,
      text: (q) => `The ${ORD[q.i]} card is ${q.k === 'c' ? q.x : `a ${q.x}`}.`,
      why: (v, q) => `${v.a[q.i].l} is ${v.a[q.i][q.k]}`,
    },
  };
  const test = (v, q, ctx) => CLUES[q.t].test(v, q, ctx);
  const text = (q) => CLUES[q.t].text(q);
  const why = (v, q) => CLUES[q.t].why(v, q);

  // Which clue types each level draws from (repeats make a type more likely).
  const LEVELS = {
    easy: { sum: ['eq'], ops: ['eq'], pool: ['is', 'is', 'place', 'diff', 'pair', 'same', 'even'], max: 7 },
    normal: { sum: ['eq', 'eq', 'eq', 'max'], ops: ['eq', 'max', 'min'], pool: ['diff', 'diff', 'freq', 'freq', 'product', 'ends', 'pair', 'place'], max: 6 },
    hard: { sum: ['max', 'min'], ops: ['max', 'min'], pool: ['diff', 'freq', 'freq', 'product', 'ends', 'pair', 'even', 'same'], max: 7 },
  };

  // A bound a little looser than the true value, rounded to look like a clue someone wrote.
  function bound(op, x, rand, slack, step) {
    if (op === 'eq') return x;
    const off = Math.floor(rand() * slack);
    return op === 'max' ? Math.ceil((x + off) / step) * step : Math.max(step, Math.floor((x - off) / step) * step);
  }

  function makeClue(t, v, ctx, level, rand) {
    const L = LEVELS[level];
    const [i, j] = shuffle([0, 1, 2, 3], rand).slice(0, 2).sort((a, b) => a - b);
    const k = rand() < 0.5 ? 'c' : 's';
    const r = Math.floor(rand() * 4);
    const op = pick(L.ops, rand);
    switch (t) {
      case 'diff': return { t, i, j, x: Math.abs(v.a[i].n - v.a[j].n) };
      case 'pair': return { t, i, j, op, x: bound(op, v.a[i].n + v.a[j].n, rand, 4, 1) };
      case 'product': {
        const o = op === 'eq' ? 'max' : op;
        return { t, i, j, op: o, x: bound(o, v.a[i].n * v.a[j].n, rand, 12, 10) };
      }
      case 'ends': return { t, op, x: bound(op, v.r[0].n + v.r[3].n, rand, 4, 1) };
      case 'freq': return { t, r, k, f: ctx[k].indexOf(v.r[r][k]) };
      case 'place': return { t, i, r: v.r.indexOf(v.a[i]) };
      case 'same': return { t, i, j, k, y: v.a[i][k] === v.a[j][k] };
      case 'even': return { t, x: v.a.filter((c) => c.n % 2 === 0).length };
      default: return { t: 'is', i, k, x: v.a[i][k] };
    }
  }

  // Two clues about the same thing read badly together.
  const topic = (q) => [q.t === 'is' || q.t === 'freq' || q.t === 'same' ? q.t + q.k : q.t, q.i, q.j, q.r].join('|');

  const COMBOS = [];
  for (let a = 0; a < SIZE; a++) for (let b = a + 1; b < SIZE; b++) for (let c = b + 1; c < SIZE; c++) for (let d = c + 1; d < SIZE; d++) COMBOS.push([a, b, c, d]);

  // Every set of four cards that fits all the clues.
  function solve(cards, clues) {
    const ctx = context(cards);
    return COMBOS.filter((m) => { const v = view(cards, m); return clues.every((q) => test(v, q, ctx)); });
  }

  function makeRound({ level = 'normal', maxNumber = 26 } = {}, rand = Math.random) {
    const L = LEVELS[level];
    for (;;) {
      const cards = dealCards(maxNumber, rand);
      const ctx = context(cards);
      const code = pick(COMBOS, rand);
      const v = view(cards, code);
      const op = pick(L.sum, rand);
      const base = [
        { t: 'sum', op, x: bound(op, v.sum, rand, 4, 1) },
        { t: 'kinds', k: 'c', x: kinds(v.a, 'c') },
        { t: 'kinds', k: 's', x: kinds(v.a, 's') },
      ];
      // The sum rules most sets out, so check it before building the full views.
      const fits = COMBOS
        .filter((m) => compare(op, cards[m[0]].n + cards[m[1]].n + cards[m[2]].n + cards[m[3]].n, base[0].x))
        .map((m) => view(cards, m)).filter((w) => test(w, base[1], ctx) && test(w, base[2], ctx));
      let left = fits;
      let extra = [];
      const seen = new Set();
      for (let tries = 0; tries < 60 && left.length > 1 && base.length + extra.length < L.max + 1; tries++) {
        const q = makeClue(pick(L.pool, rand), v, ctx, level, rand);
        if (seen.has(topic(q)) || extra.filter((e) => e.t === q.t).length >= 2) continue;
        const next = left.filter((w) => test(w, q, ctx));
        if (next.length > left.length * 0.75) continue; // says too little
        seen.add(topic(q));
        extra.push(q);
        left = next;
      }
      if (left.length !== 1) continue;
      // Drop clues the others already imply.
      for (const q of extra.slice()) {
        const rest = extra.filter((e) => e !== q);
        if (fits.filter((w) => rest.every((e) => test(w, e, ctx))).length === 1) extra = rest;
      }
      if (extra.length < 2 || base.length + extra.length > L.max) continue;
      return { cards, code, clues: [...base, ...extra] };
    }
  }

  // Sets that miss exactly one clue: the mistakes a careless solver makes.
  function nearMisses(cards, clues) {
    const ctx = context(cards);
    return COMBOS.filter((m) => { const v = view(cards, m); return clues.filter((q) => !test(v, q, ctx)).length === 1; });
  }

  const api = { LETTERS, COLORS, SHAPES, SIZE, LEVELS, COMBOS, dealCards, byFrequency, context, view, test, text, why, solve, makeRound, nearMisses };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VaultLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
