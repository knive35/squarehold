'use strict';
// Drystone rules engine: shepherds on a square field, stone walls on the lines between squares.
// On your turn you move one shepherd 0 to 2 squares (up, down, left, right, one turn allowed,
// never through a wall or another shepherd), then build a wall on one side of the square it
// stands on. A walled-off area that holds only your shepherds is your pasture.
// Loads in the browser (window.DRYSTONE) and in Node (the server and tests).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DRYSTONE = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const DIRS = { n: [-1, 0], e: [0, 1], s: [1, 0], w: [0, -1] };
  const DIR_IDS = ['n', 'e', 's', 'w'];

  // Cells are numbered r * N + c. A wall is the edge between two neighbouring cells.
  const ekey = (a, b) => (a < b ? a * 1000 + b : b * 1000 + a);
  const ends = (k) => [Math.floor(k / 1000), k % 1000];
  function step(N, cell, dir) {
    const r = Math.floor(cell / N) + DIRS[dir][0], c = (cell % N) + DIRS[dir][1];
    return r < 0 || c < 0 || r >= N || c >= N ? -1 : r * N + c;
  }
  // A side is open when there is a square beyond it and no wall on it.
  const isOpen = (S, cell, dir) => { const b = step(S.N, cell, dir); return b >= 0 && !S.walls.has(ekey(cell, b)); };
  const openSides = (S, cell) => DIR_IDS.filter((d) => isOpen(S, cell, d));

  // Split the field into areas: squares joined by sides without walls.
  function regions(S) {
    const { N } = S, of = new Array(N * N).fill(-1), list = [];
    for (let s = 0; s < N * N; s++) {
      if (of[s] >= 0) continue;
      const id = list.length, cells = [s];
      of[s] = id;
      for (let i = 0; i < cells.length; i++) {
        for (const d of DIR_IDS) {
          const b = step(N, cells[i], d);
          if (b >= 0 && of[b] < 0 && !S.walls.has(ekey(cells[i], b))) { of[b] = id; cells.push(b); }
        }
      }
      list.push({ id, cells, seats: [], pieces: [] });
    }
    S.pieces.forEach((p, i) => {
      if (p.cell < 0) return;
      const r = list[of[p.cell]];
      r.pieces.push(i);
      if (!r.seats.includes(p.owner)) r.seats.push(p.owner);
    });
    // owner: the one seat inside, -1 for an empty area, -2 while two or more players share it.
    for (const r of list) r.owner = r.seats.length === 1 ? r.seats[0] : r.seats.length ? -2 : -1;
    return { of, list };
  }

  // Where a shepherd can go: 0, 1 or 2 steps, not through walls or other shepherds.
  function reach(S, pieceIdx) {
    const from = S.pieces[pieceIdx].cell;
    const occ = new Set(S.pieces.filter((p, i) => i !== pieceIdx && p.cell >= 0).map((p) => p.cell));
    const out = new Map([[from, [from]]]);
    for (const d1 of DIR_IDS) {
      if (!isOpen(S, from, d1)) continue;
      const a = step(S.N, from, d1);
      if (occ.has(a)) continue;
      if (!out.has(a)) out.set(a, [from, a]);
      for (const d2 of DIR_IDS) {
        if (!isOpen(S, a, d2)) continue;
        const b = step(S.N, a, d2);
        if (b === from || occ.has(b) || out.has(b)) continue;
        out.set(b, [from, a, b]);
      }
    }
    return out;
  }

  // A shepherd is in play while its area still holds a rival.
  function activePieces(S, seat, reg = regions(S)) {
    return S.pieces.map((p, i) => i).filter((i) => S.pieces[i].owner === seat && S.pieces[i].cell >= 0 && reg.list[reg.of[S.pieces[i].cell]].owner === -2);
  }

  // Walls a shepherd could break at the start of a move (one per player per game, if allowed).
  function breakable(S, pieceIdx) {
    const cell = S.pieces[pieceIdx].cell;
    return DIR_IDS.filter((d) => { const b = step(S.N, cell, d); return b >= 0 && S.walls.has(ekey(cell, b)); });
  }
  const canBreak = (S, seat) => !!S.breakOn && !S.breaksUsed[seat];

  const clone = (S) => ({ ...S, walls: new Map(S.walls), pieces: S.pieces.map((p) => ({ ...p })), breaksUsed: S.breaksUsed.slice() });

  // Check a move. a = { piece, to, wall (side of the square you end on), brk (side of the start square, optional) }.
  // Returns null when legal, or a reason.
  function check(S, seat, a, reg = regions(S)) {
    const p = S.pieces[a.piece];
    if (!p || p.owner !== seat) return 'Pick one of your shepherds';
    if (!activePieces(S, seat, reg).includes(a.piece)) return 'That shepherd is already safe in its pasture';
    let T = S;
    if (a.brk) {
      if (!canBreak(S, seat)) return 'You have no wall break left';
      if (!breakable(S, a.piece).includes(a.brk)) return 'You can only break a wall right next to the shepherd';
      T = clone(S);
      T.walls.delete(ekey(p.cell, step(S.N, p.cell, a.brk)));
    }
    if (!reach(T, a.piece).has(a.to)) return 'Shepherds move up to 2 squares, not through walls or others';
    if (!DIR_IDS.includes(a.wall)) return 'Pick a side to build on';
    const moved = clone(T);
    moved.pieces[a.piece].cell = a.to;
    if (!isOpen(moved, a.to, a.wall)) return 'There is already a wall (or the field edge) there';
    return null;
  }

  // Apply a legal move and return the new state (the old one is left alone).
  function apply(S, seat, a) {
    const T = clone(S);
    const p = T.pieces[a.piece];
    let broke = null;
    if (a.brk) {
      const b = step(T.N, p.cell, a.brk);
      broke = [p.cell, b];
      T.walls.delete(ekey(p.cell, b));
      T.breaksUsed[seat] = true;
    }
    const path = reach(T, a.piece).get(a.to);
    p.cell = a.to;
    const nb = step(T.N, a.to, a.wall);
    T.walls.set(ekey(a.to, nb), seat);
    return { S: T, path, wall: [a.to, nb], broke };
  }

  // Every legal move for a seat (with wall breaks only when asked).
  function moves(S, seat, withBreaks = false) {
    const reg = regions(S);
    const out = [];
    const add = (T, piece, brk) => {
      for (const to of reach(T, piece).keys()) {
        const M = clone(T);
        M.pieces[piece].cell = to;
        for (const wall of openSides(M, to)) out.push({ piece, to, wall, brk });
      }
    };
    for (const piece of activePieces(S, seat, reg)) {
      add(S, piece, null);
      if (withBreaks && canBreak(S, seat)) {
        for (const brk of breakable(S, piece)) {
          const T = clone(S);
          const c = S.pieces[piece].cell;
          T.walls.delete(ekey(c, step(S.N, c, brk)));
          add(T, piece, brk);
        }
      }
    }
    return out;
  }
  const canMove = (S, seat) => moves(S, seat, true).length > 0;

  // The game is settled once no area holds two players.
  const contested = (S, reg = regions(S)) => reg.list.some((r) => r.owner === -2);

  // Pasture per seat: total squares, largest single pasture. If play stops with rivals still
  // sharing an area that nobody can change, each of those shepherds keeps just its own square.
  // Pass final = true only at the end; during play, only closed pastures count.
  function score(S, seats, final = false) {
    const reg = regions(S);
    const out = [...Array(seats)].map(() => ({ area: 0, largest: 0, pastures: 0 }));
    for (const r of reg.list) {
      if (r.owner >= 0) {
        const o = out[r.owner];
        o.area += r.cells.length; o.pastures++;
        o.largest = Math.max(o.largest, r.cells.length);
      } else if (r.owner === -2 && final) {
        for (const i of r.pieces) { const o = out[S.pieces[i].owner]; o.area += 1; o.largest = Math.max(o.largest, 1); }
      }
    }
    return out;
  }

  // Rank seats: most squares, then the largest single pasture. Returns the winning seats.
  function winners(sc) {
    let best = [];
    sc.forEach((s, i) => {
      if (!best.length) best = [i];
      else {
        const b = sc[best[0]];
        const d = s.area - b.area || s.largest - b.largest;
        if (d > 0) best = [i]; else if (d === 0) best.push(i);
      }
    });
    return best;
  }

  // ---------- bots ----------
  // Estimate of the land each seat will end with: settled pastures count fully; inside shared
  // areas each square goes to whoever's shepherd is strictly nearest (walking around walls).
  function estimate(S, seats) {
    const reg = regions(S);
    const est = new Array(seats).fill(0);
    const { N } = S;
    for (const r of reg.list) {
      if (r.owner >= 0) { est[r.owner] += r.cells.length; continue; }
      if (r.owner === -1) continue;
      const dist = new Map(), who = new Map(), q = [];
      for (const i of r.pieces) { const c = S.pieces[i].cell, o = S.pieces[i].owner; if (dist.has(c)) continue; dist.set(c, 0); who.set(c, o); q.push(c); }
      for (let h = 0; h < q.length; h++) {
        const c = q[h];
        for (const d of DIR_IDS) {
          const b = step(N, c, d);
          if (b < 0 || S.walls.has(ekey(c, b))) continue;
          if (!dist.has(b)) { dist.set(b, dist.get(c) + 1); who.set(b, who.get(c)); q.push(b); }
          else if (dist.get(b) === dist.get(c) + 1 && who.get(b) !== who.get(c)) who.set(b, -1);
        }
      }
      for (const [c, o] of who) if (o >= 0) est[o] += 1;
    }
    return est;
  }

  const margin = (est, seat) => est[seat] - Math.max(...est.filter((_, i) => i !== seat));

  // Pick a move: the best land margin after it, with a little noise so games differ.
  function botMove(S, seat, seats, rand = Math.random) {
    let best = null, bestV = -Infinity;
    for (const a of moves(S, seat, false)) {
      const v = margin(estimate(apply(S, seat, a).S, seats), seat) + rand() * 0.3;
      if (v > bestV) { bestV = v; best = a; }
    }
    // Break a wall only when it clearly pays.
    if (canBreak(S, seat)) {
      for (const a of moves(S, seat, true)) {
        if (!a.brk) continue;
        const v = margin(estimate(apply(S, seat, a).S, seats), seat) - 2.5 + rand() * 0.3;
        if (v > bestV) { bestV = v; best = a; }
      }
    }
    return best;
  }

  // Pick a square to place a shepherd on.
  function botPlace(S, seat, seats, rand = Math.random) {
    let best = -1, bestV = -Infinity;
    const occ = new Set(S.pieces.map((p) => p.cell));
    for (let c = 0; c < S.N * S.N; c++) {
      if (occ.has(c)) continue;
      const T = clone(S);
      const i = T.pieces.findIndex((p) => p.owner === seat && p.cell < 0);
      T.pieces[i].cell = c;
      const v = margin(estimate(T, seats), seat) + rand() * 0.5;
      if (v > bestV) { bestV = v; best = c; }
    }
    return best;
  }

  // Starting squares when some shepherds begin on fixed spots: evenly round a ring one or two
  // squares in from the edge, dealt round so each player's spots are spread out.
  function startSpots(N, seats, each) {
    const inset = N >= 9 ? 2 : 1, lo = inset, hi = N - 1 - inset;
    const ring = [];
    for (let c = lo; c < hi; c++) ring.push(lo * N + c);
    for (let r = lo; r < hi; r++) ring.push(r * N + hi);
    for (let c = hi; c > lo; c--) ring.push(hi * N + c);
    for (let r = hi; r > lo; r--) ring.push(r * N + lo);
    const total = seats * each;
    const spots = [...Array(seats)].map(() => []);
    for (let k = 0; k < total; k++) spots[k % seats].push(ring[Math.floor((k * ring.length) / total)]);
    return spots;
  }

  return { DIRS, DIR_IDS, ekey, ends, step, isOpen, openSides, regions, reach, activePieces, breakable, canBreak, clone, check, apply, moves, canMove, contested, score, winners, estimate, botMove, botPlace, startSpots };
});
