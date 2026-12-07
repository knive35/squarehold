'use strict';
// The 21 shapes made of 1 to 5 squares, plus helpers to turn and flip them.
// Shared by the server and the browser.
(function (root) {
  const SHAPES = [
    { id: 'o1', cells: [[0, 0]] },
    { id: 'i2', cells: [[0, 0], [1, 0]] },
    { id: 'i3', cells: [[0, 0], [1, 0], [2, 0]] },
    { id: 'v3', cells: [[0, 0], [1, 0], [0, 1]] },
    { id: 'i4', cells: [[0, 0], [1, 0], [2, 0], [3, 0]] },
    { id: 'o4', cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
    { id: 't4', cells: [[0, 0], [1, 0], [2, 0], [1, 1]] },
    { id: 'l4', cells: [[0, 0], [0, 1], [0, 2], [1, 2]] },
    { id: 's4', cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
    { id: 'f5', cells: [[1, 0], [2, 0], [0, 1], [1, 1], [1, 2]] },
    { id: 'i5', cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]] },
    { id: 'l5', cells: [[0, 0], [0, 1], [0, 2], [0, 3], [1, 3]] },
    { id: 'n5', cells: [[1, 0], [1, 1], [0, 2], [1, 2], [0, 3]] },
    { id: 'p5', cells: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]] },
    { id: 't5', cells: [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2]] },
    { id: 'u5', cells: [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]] },
    { id: 'v5', cells: [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]] },
    { id: 'w5', cells: [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2]] },
    { id: 'x5', cells: [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]] },
    { id: 'y5', cells: [[1, 0], [0, 1], [1, 1], [1, 2], [1, 3]] },
    { id: 'z5', cells: [[0, 0], [1, 0], [1, 1], [1, 2], [2, 2]] },
  ];
  const BY_ID = Object.fromEntries(SHAPES.map((s) => [s.id, s]));

  const norm = (cells) => {
    const mx = Math.min(...cells.map((c) => c[0])), my = Math.min(...cells.map((c) => c[1]));
    return cells.map(([x, y]) => [x - mx, y - my]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  };
  // r quarter turns clockwise, after an optional mirror.
  function orient(cells, r, f) {
    let out = cells.map(([x, y]) => [f ? -x : x, y]);
    for (let k = 0; k < ((r % 4) + 4) % 4; k++) out = out.map(([x, y]) => [-y, x]);
    return norm(out);
  }
  const key = (cells) => cells.map((c) => c.join(',')).join(';');
  // Distinct orientations of a shape: [{ r, f, cells }].
  function orientations(cells) {
    const seen = new Set(), out = [];
    for (const f of [false, true]) for (let r = 0; r < 4; r++) {
      const o = orient(cells, r, f), k = key(o);
      if (!seen.has(k)) { seen.add(k); out.push({ r, f, cells: o }); }
    }
    return out;
  }
  const api = { SHAPES, BY_ID, orient, orientations, norm, key };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CS_SHAPES = api;
})(typeof window !== 'undefined' ? window : globalThis);
