'use strict';
// Shikaku: split the grid into rectangles so that each holds exactly one number,
// and that number is the rectangle's area. Generator, solver and checks.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SHIKAKU = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  // Seeded random numbers (mulberry32), so a puzzle code always gives the same puzzle.
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (rand, list) => list[Math.floor(rand() * list.length)];

  const SIZES = {
    5: { w: 5, h: 5 }, 7: { w: 7, h: 7 }, 10: { w: 10, h: 10 }, 12: { w: 12, h: 12 }, 15: { w: 15, h: 15 }, '10x15': { w: 10, h: 15 },
  };
  // Difficulty shapes the rectangles: bigger and longer ones are harder to place.
  const LEVELS = {
    easy: { maxArea: 6, big: 0.15, ones: 0.12, centre: false },
    medium: { maxArea: 10, big: 0.35, ones: 0.06, centre: true },
    hard: { maxArea: 16, big: 0.6, ones: 0.03, centre: true },
  };

  const area = (q) => q.w * q.h;
  const inside = (q, r, c) => r >= q.r && r < q.r + q.h && c >= q.c && c < q.c + q.w;
  const overlaps = (a, b) => a.r < b.r + b.h && b.r < a.r + a.h && a.c < b.c + b.w && b.c < a.c + a.w;
  const same = (a, b) => a.r === b.r && a.c === b.c && a.w === b.w && a.h === b.h;
  const norm = (r1, c1, r2, c2) => ({ r: Math.min(r1, r2), c: Math.min(c1, c2), h: Math.abs(r1 - r2) + 1, w: Math.abs(c1 - c2) + 1 });

  // Split a w x h grid into random rectangles.
  function partition(W, H, rand, lv) {
    const used = new Uint8Array(W * H);
    const rects = [];
    for (let i = 0; i < W * H; i++) {
      if (used[i]) continue;
      const r = Math.floor(i / W), c = i % W;
      // How far right is free in this row, then every shape that fits from here.
      let maxW = 0;
      while (c + maxW < W && !used[r * W + c + maxW]) maxW++;
      const shapes = [];
      for (let w = 1; w <= maxW; w++) {
        for (let h = 1; r + h <= H; h++) {
          let free = true;
          for (let k = 0; k < w && free; k++) if (used[(r + h - 1) * W + c + k]) free = false;
          if (!free || w * h > lv.maxArea) break;
          shapes.push({ w, h });
        }
      }
      // Weight shapes: avoid single cells, favour big ones by difficulty, avoid long thin strips.
      const weights = shapes.map(({ w, h }) => {
        const a = w * h;
        if (a === 1) return lv.ones;
        const thin = Math.max(w, h) / Math.min(w, h);
        let wt = a >= lv.maxArea * 0.5 ? lv.big + 0.2 : 1 - lv.big * 0.6;
        if (thin > 4) wt *= 0.3;
        return wt;
      });
      let total = weights.reduce((s, x) => s + x, 0), x = rand() * total, k = 0;
      while (k < shapes.length - 1 && (x -= weights[k]) > 0) k++;
      const { w, h } = shapes[k];
      for (let rr = r; rr < r + h; rr++) for (let cc = c; cc < c + w; cc++) used[rr * W + cc] = 1;
      rects.push({ r, c, w, h });
    }
    return rects;
  }

  // All rectangles a clue could fill: right area, in bounds, covering no other clue.
  function candidates(W, H, clues, idx) {
    const cl = clues[idx], n = cl.n, out = [];
    const clueAt = new Map(clues.map((k, i) => [k.r * W + k.c, i]));
    for (let w = 1; w <= n; w++) {
      if (n % w) continue;
      const h = n / w;
      if (w > W || h > H) continue;
      for (let r = Math.max(0, cl.r - h + 1); r <= Math.min(cl.r, H - h); r++) {
        for (let c = Math.max(0, cl.c - w + 1); c <= Math.min(cl.c, W - w); c++) {
          let ok = true;
          for (let rr = r; rr < r + h && ok; rr++) for (let cc = c; cc < c + w && ok; cc++) {
            const j = clueAt.get(rr * W + cc);
            if (j !== undefined && j !== idx) ok = false;
          }
          if (ok) out.push({ r, c, w, h });
        }
      }
    }
    return out;
  }

  // Exact-cover search. Returns up to `limit` solutions (arrays of rects, one per clue).
  // `fixed` optionally pins some clues to a rect (used for hints from a partial board).
  function solve(W, H, clues, limit = 2, fixed = null) {
    const cands = clues.map((_, i) => candidates(W, H, clues, i));
    const byCell = Array.from({ length: W * H }, () => []);
    cands.forEach((list, i) => list.forEach((q, j) => {
      for (let r = q.r; r < q.r + q.h; r++) for (let c = q.c; c < q.c + q.w; c++) byCell[r * W + c].push([i, j]);
    }));
    const cover = new Int16Array(W * H).fill(-1);
    const placed = new Int32Array(clues.length).fill(-1);
    const sols = [];
    const fits = (q) => {
      for (let r = q.r; r < q.r + q.h; r++) for (let c = q.c; c < q.c + q.w; c++) if (cover[r * W + c] >= 0) return false;
      return true;
    };
    const put = (q, v) => { for (let r = q.r; r < q.r + q.h; r++) for (let c = q.c; c < q.c + q.w; c++) cover[r * W + c] = v; };
    if (fixed) {
      for (const [i, q] of fixed) {
        if (!fits(q)) return [];
        put(q, i); placed[i] = cands[i].findIndex((x) => same(x, q));
        if (placed[i] < 0) return [];
      }
    }
    let steps = 0;
    const rec = () => {
      if (++steps > 400000) return; // give up on pathological searches
      let best = -1, bestOpts = null;
      for (let cell = 0; cell < W * H; cell++) {
        if (cover[cell] >= 0) continue;
        const opts = [];
        for (const [i, j] of byCell[cell]) if (placed[i] < 0 && fits(cands[i][j])) opts.push([i, j]);
        if (!opts.length) return;
        if (!bestOpts || opts.length < bestOpts.length) { best = cell; bestOpts = opts; if (opts.length === 1) break; }
      }
      if (best < 0) { sols.push(Array.from(placed, (j, i) => cands[i][j])); return; }
      for (const [i, j] of bestOpts) {
        const q = cands[i][j];
        put(q, i); placed[i] = j;
        rec();
        put(q, -1); placed[i] = -1;
        if (sols.length >= limit) return;
      }
    };
    rec();
    if (steps > 400000 && sols.length < limit) sols.aborted = true;
    return sols;
  }

  // Puzzle codes look like "10H-48213": size, difficulty letter, seed.
  const LETTER = { easy: 'E', medium: 'M', hard: 'H' };
  const FROM_LETTER = { E: 'easy', M: 'medium', H: 'hard' };
  function code(size, level, seed) { return `${size}${LETTER[level]}-${seed}`; }
  function parseCode(s) {
    const m = /^\s*(5|7|10|12|15|10x15)\s*([EMH])\s*-\s*(\d{1,9})\s*$/i.exec(String(s || ''));
    if (!m) return null;
    return { size: m[1].toLowerCase(), level: FROM_LETTER[m[2].toUpperCase()], seed: Number(m[3]) };
  }

  // Make a puzzle with exactly one solution. Same inputs always give the same puzzle.
  function generate(size, level, seed) {
    const { w: W, h: H } = SIZES[size];
    const lv = LEVELS[level];
    const rand = rng(seed * 2654435761 + W * 97 + H);
    for (let attempt = 0; attempt < 200; attempt++) {
      const rects = partition(W, H, rand, lv);
      // Too many single cells make dull puzzles.
      if (rects.filter((q) => area(q) === 1).length > Math.max(1, Math.floor(W * H / 40))) continue;
      for (let tries = 0; tries < 6; tries++) {
        const clues = rects.map((q) => {
          // Harder levels keep numbers away from the edges of their rectangle when they can.
          let cells = [];
          for (let r = q.r; r < q.r + q.h; r++) for (let c = q.c; c < q.c + q.w; c++) cells.push({ r, c });
          if (lv.centre && cells.length > 2 && rand() < 0.6) {
            const mid = cells.filter(({ r, c }) => (q.h < 3 || (r > q.r && r < q.r + q.h - 1)) && (q.w < 3 || (c > q.c && c < q.c + q.w - 1)));
            if (mid.length) cells = mid;
          }
          const { r, c } = pick(rand, cells);
          return { r, c, n: area(q) };
        });
        const sols = solve(W, H, clues, 2);
        if (sols.length === 1 && !sols.aborted) {
          clues.sort((a, b) => a.r - b.r || a.c - b.c);
          const sol = solve(W, H, clues, 1)[0];
          return { w: W, h: H, size: String(size), level, seed, code: code(size, level, seed), clues, solution: sol };
        }
      }
    }
    throw new Error('could not build a puzzle');
  }

  // Look at the player's rectangles. Each one is "good" if it holds exactly one number equal to its area.
  function check(p, rects) {
    const info = rects.map((q) => {
      const inner = p.clues.map((k, i) => (inside(q, k.r, k.c) ? i : -1)).filter((i) => i >= 0);
      const good = inner.length === 1 && p.clues[inner[0]].n === area(q);
      let why = '';
      if (!inner.length) why = 'no number';
      else if (inner.length > 1) why = 'two numbers';
      else if (!good) why = area(q) > p.clues[inner[0]].n ? 'too big' : 'too small';
      return { good, clue: inner.length === 1 ? inner[0] : -1, why };
    });
    let covered = 0;
    for (const q of rects) covered += area(q);
    const solved = covered === p.w * p.h && info.every((x) => x.good);
    return { info, covered, solved };
  }

  // Add a rectangle, removing any the new one overlaps.
  function place(rects, q) { return [...rects.filter((x) => !overlaps(x, q)), q]; }

  // A hint: first a wrong rectangle to remove, then a rectangle that is forced by the
  // numbers already placed, then any rectangle from the solution.
  function hint(p, rects) {
    for (const q of rects) if (!p.solution.some((s) => same(s, q))) return { kind: 'remove', rect: q };
    const done = new Set(rects.map((q) => p.solution.findIndex((s) => same(s, q))));
    const todo = p.solution.map((s, i) => i).filter((i) => !done.has(i));
    if (!todo.length) return null;
    // A number with only one rectangle that still fits is the most natural next step.
    const used = new Uint8Array(p.w * p.h);
    for (const q of rects) for (let r = q.r; r < q.r + q.h; r++) for (let c = q.c; c < q.c + q.w; c++) used[r * p.w + c] = 1;
    const free = (q) => { for (let r = q.r; r < q.r + q.h; r++) for (let c = q.c; c < q.c + q.w; c++) if (used[r * p.w + c]) return false; return true; };
    let best = null;
    for (const i of todo) {
      const n = candidates(p.w, p.h, p.clues, i).filter(free).length;
      if (!best || n < best.n) best = { i, n };
    }
    return { kind: best.n === 1 ? 'forced' : 'place', rect: p.solution[best.i], clue: best.i, options: best.n };
  }

  // The puzzle of the day, the same for everyone.
  function dailySeed(date = new Date()) {
    const d = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
    return Number(d) % 1000000007;
  }

  return { rng, SIZES, LEVELS, partition, candidates, solve, generate, check, place, hint, code, parseCode, dailySeed, norm, overlaps, same, inside, area };
});
