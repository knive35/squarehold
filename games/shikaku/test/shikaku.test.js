'use strict';
const assert = require('assert');
const S = require('../public/logic');

// Same code, same puzzle.
const a = S.generate('7', 'medium', 42), b = S.generate('7', 'medium', 42);
assert.deepStrictEqual(a.clues, b.clues);
assert.strictEqual(a.code, '7M-42');
assert.deepStrictEqual(S.parseCode(' 10x15h-99 '), { size: '10x15', level: 'hard', seed: 99 });
assert.strictEqual(S.parseCode('11E-3'), null);

// Every size and level gives a puzzle with exactly one solution that tiles the grid.
for (const size of Object.keys(S.SIZES)) for (const level of Object.keys(S.LEVELS)) for (let seed = 1; seed <= 4; seed++) {
  const p = S.generate(size, level, seed);
  const sols = S.solve(p.w, p.h, p.clues, 2);
  assert.strictEqual(sols.length, 1, `${p.code} should be unique`);
  assert.ok(S.check(p, p.solution).solved, `${p.code} solution checks out`);
  assert.strictEqual(p.clues.reduce((s, k) => s + k.n, 0), p.w * p.h);
  assert.ok(p.clues.every((k) => k.n <= S.LEVELS[level].maxArea));
}

// A tiny hand-made puzzle: 2 x 2 with a 2 top-left and a 2 bottom-right has two answers.
assert.strictEqual(S.solve(2, 2, [{ r: 0, c: 0, n: 2 }, { r: 1, c: 1, n: 2 }], 5).length, 2);
assert.strictEqual(S.solve(2, 2, [{ r: 0, c: 0, n: 2 }, { r: 0, c: 1, n: 2 }], 5).length, 1);

// Checking rectangles.
const p = S.generate('5', 'easy', 7);
const half = p.solution.slice(0, 2);
let res = S.check(p, half);
assert.ok(!res.solved && res.info.every((x) => x.good));
res = S.check(p, [{ r: 0, c: 0, w: 5, h: 5 }]);
assert.strictEqual(res.info[0].why, 'two numbers');
// Placing replaces overlapping rectangles.
assert.deepStrictEqual(S.place([{ r: 0, c: 0, w: 2, h: 2 }, { r: 3, c: 3, w: 1, h: 1 }], { r: 1, c: 1, w: 1, h: 1 }), [{ r: 3, c: 3, w: 1, h: 1 }, { r: 1, c: 1, w: 1, h: 1 }]);

// Hints: remove a wrong rectangle first, then fill the solution, ending in a solve.
const wrong = { r: 0, c: 0, w: 1, h: 1 };
const startRects = p.solution.some((s) => S.same(s, wrong)) ? [] : [wrong];
let rects = startRects;
for (let i = 0; i < 60; i++) {
  const h = S.hint(p, rects);
  if (!h) break;
  if (i === 0 && startRects.length) assert.strictEqual(h.kind, 'remove');
  rects = h.kind === 'remove' ? rects.filter((q) => q !== h.rect) : S.place(rects, h.rect);
}
assert.ok(S.check(p, rects).solved, 'following hints solves the puzzle');
assert.ok(S.dailySeed(new Date(2026, 11, 10)) === 20261210);
console.log('shikaku ok');
