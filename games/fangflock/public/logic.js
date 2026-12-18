'use strict';
// Fang & Flock rules engine, shared by the server (Node) and the browser.
// A board is a set of points joined by straight lines. Pieces step along a line to the next
// point; a tiger may instead jump a goat that sits next to it on a line, landing on the point
// right after it on the same line, and takes that goat.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FANGFLOCK = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  const EMPTY = 0, GOAT = 1, TIGER = 2;
  const GOATS = 0, TIGERS = 1; // sides; goats always move first

  // Build adjacency and jump tables from a list of lines (each an ordered list of points).
  function build(def) {
    const n = def.pts.length;
    const adj = [...Array(n)].map(() => new Set());
    const jumps = [...Array(n)].map(() => []);
    for (const line of def.lines) {
      for (let i = 0; i + 1 < line.length; i++) { adj[line[i]].add(line[i + 1]); adj[line[i + 1]].add(line[i]); }
      for (let i = 0; i + 2 < line.length; i++) {
        jumps[line[i]].push([line[i + 1], line[i + 2]]);
        jumps[line[i + 2]].push([line[i + 1], line[i]]);
      }
    }
    return { ...def, n, adj: adj.map((s) => [...s].sort((a, b) => a - b)), jumps };
  }

  // Square boards: every row and column, plus diagonals through the points where row+col is even.
  function squareBoard(id, name, N, extra) {
    const pts = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) pts.push([c, r]);
    const at = (r, c) => r * N + c;
    const lines = [];
    for (let r = 0; r < N; r++) lines.push([...Array(N)].map((_, c) => at(r, c)));
    for (let c = 0; c < N; c++) lines.push([...Array(N)].map((_, r) => at(r, c)));
    for (let k = -(N - 1); k <= N - 1; k++) {
      if (k % 2) continue;
      const d1 = [], d2 = [];
      for (let r = 0; r < N; r++) {
        const c1 = r - k; if (c1 >= 0 && c1 < N) d1.push(at(r, c1));
        const c2 = k + (N - 1) - r; if (c2 >= 0 && c2 < N) d2.push(at(r, c2));
      }
      if (d1.length > 1) lines.push(d1);
      if (d2.length > 1) lines.push(d2);
    }
    const label = (i) => `${String.fromCharCode(65 + (i % N))}${Math.floor(i / N) + 1}`;
    return build({ id, name, pts, lines, label, w: N - 1, h: N - 1, ...extra(at) });
  }

  // The hill: an apex with four slopes running down, four ledges across, and two wing posts.
  function hillBoard() {
    const pts = [[0, 0]];
    const rays = [-6, -2, 2, 6];
    const rowIdx = [[0]];
    for (let y = 1; y <= 4; y++) {
      const row = [];
      for (const xk of rays) { row.push(pts.length); pts.push([(xk * y) / 4, y]); }
      rowIdx.push(row);
    }
    const wing = (x, y) => { pts.push([x, y]); return pts.length - 1; };
    const lw2 = wing(-6, 2), lw3 = wing(-6, 3), rw2 = wing(6, 2), rw3 = wing(6, 3);
    const lines = [];
    for (let k = 0; k < 4; k++) lines.push([0, rowIdx[1][k], rowIdx[2][k], rowIdx[3][k], rowIdx[4][k]]);
    lines.push(rowIdx[1]);
    lines.push([lw2, ...rowIdx[2], rw2]);
    lines.push([lw3, ...rowIdx[3], rw3]);
    lines.push(rowIdx[4]);
    lines.push([lw2, lw3, rowIdx[4][0]]);
    lines.push([rw2, rw3, rowIdx[4][3]]);
    // Shift so every x is >= 0 for drawing.
    for (const p of pts) p[0] += 6;
    const names = ['Peak'];
    const label = (i) => {
      if (i === 0) return names[0];
      for (let y = 1; y <= 4; y++) { const k = rowIdx[y].indexOf(i); if (k >= 0) return `${'ABCD'[k]}${y}`; }
      return { [lw2]: 'W2', [lw3]: 'W3', [rw2]: 'E2', [rw3]: 'E3' }[i];
    };
    return build({ id: 'hill', name: 'Hill', pts, lines, label, w: 12, h: 4, tigers: [0, rowIdx[1][1], rowIdx[1][2]], goats: 13, win: 4 });
  }

  const BOARDS = {
    square: squareBoard('square', 'Courtyard 5×5', 5, (at) => ({ tigers: [at(0, 0), at(0, 4), at(4, 0), at(4, 4)], goats: 20, win: 5 })),
    hill: hillBoard(),
    wide: squareBoard('wide', 'Grassland 7×7', 7, (at) => ({ tigers: [at(0, 0), at(0, 6), at(6, 0), at(6, 6)], goats: 40, win: 10 })),
  };

  // Game state: { b: board id, cells: [], toPlace, captured, side, win }.
  function initial(boardId, opts = {}) {
    const B = BOARDS[boardId];
    const cells = new Array(B.n).fill(EMPTY);
    for (const t of B.tigers) cells[t] = TIGER;
    return { b: boardId, cells, toPlace: opts.goats || B.goats, captured: 0, side: GOATS, win: opts.win || B.win };
  }
  const clone = (S) => ({ ...S, cells: S.cells.slice() });

  // Legal moves for the side to move: { from (-1 = place), to, over (captured goat or -1) }.
  function moves(S) {
    const B = BOARDS[S.b];
    const out = [];
    const c = S.cells;
    if (S.side === GOATS) {
      if (S.toPlace > 0) { for (let i = 0; i < B.n; i++) if (c[i] === EMPTY) out.push({ from: -1, to: i, over: -1 }); return out; }
      for (let i = 0; i < B.n; i++) if (c[i] === GOAT) for (const j of B.adj[i]) if (c[j] === EMPTY) out.push({ from: i, to: j, over: -1 });
      return out;
    }
    for (let i = 0; i < B.n; i++) {
      if (c[i] !== TIGER) continue;
      for (const [o, t] of B.jumps[i]) if (c[o] === GOAT && c[t] === EMPTY) out.push({ from: i, to: t, over: o });
      for (const j of B.adj[i]) if (c[j] === EMPTY) out.push({ from: i, to: j, over: -1 });
    }
    return out;
  }
  const sameMove = (a, b) => a.from === b.from && a.to === b.to;
  function findMove(S, from, to) { return moves(S).find((m) => sameMove(m, { from, to })) || null; }

  function apply(S, m) {
    const N = clone(S);
    if (m.from < 0) { N.cells[m.to] = GOAT; N.toPlace--; }
    else { N.cells[m.to] = N.cells[m.from]; N.cells[m.from] = EMPTY; }
    if (m.over >= 0) { N.cells[m.over] = EMPTY; N.captured++; }
    N.side = 1 - S.side;
    return N;
  }

  // null while play goes on; otherwise { winner: GOATS | TIGERS, why }.
  function result(S) {
    if (S.captured >= S.win) return { winner: TIGERS, why: 'captures' };
    if (!moves(S).length) return S.side === TIGERS ? { winner: GOATS, why: 'trapped' } : { winner: TIGERS, why: 'stuck' };
    return null;
  }

  // Goats a tiger could take on its next move, and tigers with no move at all.
  function threats(S) {
    const B = BOARDS[S.b];
    const c = S.cells;
    const danger = new Set();
    const stuck = [];
    for (let i = 0; i < B.n; i++) {
      if (c[i] !== TIGER) continue;
      let any = false;
      for (const [o, t] of B.jumps[i]) if (c[o] === GOAT && c[t] === EMPTY) { danger.add(o); any = true; }
      if (!any) for (const j of B.adj[i]) if (c[j] === EMPTY) { any = true; break; }
      if (!any) stuck.push(i);
    }
    return { danger: [...danger], stuck };
  }

  const key = (S) => `${S.side}${S.toPlace > 0 ? 'p' : 'm'}${S.cells.join('')}`;

  // ---------- bot ----------
  // Score from the tigers' point of view.
  function evaluate(S) {
    const B = BOARDS[S.b];
    const c = S.cells;
    let mob = 0, trapped = 0;
    const danger = new Set();
    for (let i = 0; i < B.n; i++) {
      if (c[i] !== TIGER) continue;
      let m = 0;
      for (const [o, t] of B.jumps[i]) if (c[o] === GOAT && c[t] === EMPTY) { danger.add(o); m += 2; }
      for (const j of B.adj[i]) if (c[j] === EMPTY) m++;
      if (!m) trapped++;
      mob += Math.min(m, 6);
    }
    return S.captured * 260 + mob * 6 + danger.size * (S.side === TIGERS ? 90 : 30) - trapped * 55;
  }

  const WIN = 1e6;
  function search(S, depth, alpha, beta, ctx) {
    ctx.nodes++;
    const r = result(S);
    const sign = S.side === TIGERS ? 1 : -1;
    if (r) return (r.winner === S.side ? 1 : -1) * (WIN + depth);
    if (depth === 0 || ctx.nodes > ctx.cap) return sign * evaluate(S);
    const list = moves(S);
    list.sort((a, b) => (b.over >= 0) - (a.over >= 0));
    let best = -Infinity;
    for (const m of list) {
      const v = -search(apply(S, m), depth - 1, -beta, -alpha, ctx);
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return best;
  }

  const LEVELS = { easy: { depth: 1, noise: 160 }, normal: { depth: 3, noise: 12 }, hard: { depth: 5, noise: 2 } };

  // Pick a move. avoid: optional set of position keys that would repeat a position.
  function botMove(S, level = 'normal', rand = Math.random, avoid = null) {
    const L = LEVELS[level] || LEVELS.normal;
    let list = moves(S);
    if (!list.length) return null;
    if (avoid && list.length > 1) {
      const fresh = list.filter((m) => !avoid.has(key(apply(S, m))));
      if (fresh.length) list = fresh;
    }
    const ctx = { nodes: 0, cap: level === 'hard' ? 90000 : 40000 };
    let best = null, bestV = -Infinity;
    for (const m of list) {
      const v = -search(apply(S, m), L.depth - 1, -Infinity, Infinity, ctx) + rand() * L.noise;
      if (v > bestV) { bestV = v; best = m; }
    }
    return best;
  }

  return { EMPTY, GOAT, TIGER, GOATS, TIGERS, BOARDS, initial, clone, moves, findMove, apply, result, threats, key, evaluate, botMove, LEVELS };
}));
