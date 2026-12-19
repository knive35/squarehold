'use strict';
// Glimpse shared logic: cards, five-card hand ranking, best picks. Loads in Node and the browser.
(function (root) {
  const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']; // value = index + 2
  const SUITS = ['s', 'h', 'd', 'c'];
  const SUIT_SIGN = { s: '♠', h: '♥', d: '♦', c: '♣' };
  const CATS = ['High card', 'One pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
  const COLS = 'ABCDE';

  // A card is { r: 2..14, s: 's'|'h'|'d'|'c' }.
  const deck = () => SUITS.flatMap((s) => RANKS.map((_, i) => ({ r: i + 2, s })));
  const rankName = (r) => RANKS[r - 2];
  const cardText = (c) => `${rankName(c.r)}${SUIT_SIGN[c.s]}`;
  const red = (c) => c.s === 'h' || c.s === 'd';

  // Rank exactly five cards. Returns [category, ...tiebreak values]; compare with cmp().
  function evaluate(cards) {
    const rs = cards.map((c) => c.r).sort((a, b) => b - a);
    const flush = cards.every((c) => c.s === cards[0].s);
    const uniq = [...new Set(rs)];
    let straightHigh = 0;
    if (uniq.length === 5) {
      if (rs[0] - rs[4] === 4) straightHigh = rs[0];
      else if (rs[0] === 14 && rs[1] === 5) straightHigh = 5; // A-2-3-4-5
    }
    const counts = new Map();
    for (const r of rs) counts.set(r, (counts.get(r) || 0) + 1);
    // Groups by size then rank: [[count, rank], ...]
    const groups = [...counts.entries()].map(([r, n]) => [n, r]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    const byGroup = groups.map((g) => g[1]);
    if (straightHigh && flush) return [8, straightHigh];
    if (groups[0][0] === 4) return [7, ...byGroup];
    if (groups[0][0] === 3 && groups[1][0] === 2) return [6, ...byGroup];
    if (flush) return [5, ...rs];
    if (straightHigh) return [4, straightHigh];
    if (groups[0][0] === 3) return [3, ...byGroup];
    if (groups[0][0] === 2 && groups[1][0] === 2) return [2, ...byGroup];
    if (groups[0][0] === 2) return [1, ...byGroup];
    return [0, ...rs];
  }

  function cmp(a, b) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const d = (a[i] || 0) - (b[i] || 0);
      if (d) return d;
    }
    return 0;
  }

  // "Full house, kings over fives" style words.
  const PLURAL = { 6: 'sixes' };
  const many = (r) => PLURAL[r] || `${({ 2: 'two', 3: 'three', 4: 'four', 5: 'five', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 11: 'jack', 12: 'queen', 13: 'king', 14: 'ace' })[r]}s`;
  const one = (r) => ({ 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 11: 'jack', 12: 'queen', 13: 'king', 14: 'ace' })[r];
  function describe(v) {
    const [c, a, b] = v;
    switch (c) {
      case 8: return a === 14 ? 'Royal straight flush' : `Straight flush, ${one(a)} high`;
      case 7: return `Four ${many(a)}`;
      case 6: return `Full house, ${many(a)} over ${many(b)}`;
      case 5: return `Flush, ${one(a)} high`;
      case 4: return `Straight, ${one(a)} high`;
      case 3: return `Three ${many(a)}`;
      case 2: return `Two pair, ${many(a)} and ${many(b)}`;
      case 1: return `Pair of ${many(a)}`;
      default: return `High card ${one(a)}`;
    }
  }

  // Best two positions from a board of known cards (null = unknown) with the river.
  // Returns { picks: [i, j], value } or null when fewer than two cards are known.
  function bestPicks(board, river) {
    let best = null;
    for (let i = 0; i < board.length; i++) {
      if (!board[i]) continue;
      for (let j = i + 1; j < board.length; j++) {
        if (!board[j]) continue;
        const v = evaluate([...river, board[i], board[j]]);
        if (!best || cmp(v, best.value) > 0) best = { picks: [i, j], value: v };
      }
    }
    return best;
  }

  // Grid shape for a board size and a position's label (A1, B3 ...).
  const shape = (n) => (n === 20 ? { cols: 5, rows: 4 } : n === 12 ? { cols: 4, rows: 3 } : { cols: 4, rows: 4 });
  const label = (i, n) => { const { cols } = shape(n); return `${COLS[i % cols]}${Math.floor(i / cols) + 1}`; };

  const api = { RANKS, SUITS, SUIT_SIGN, CATS, deck, rankName, cardText, red, evaluate, cmp, describe, bestPicks, shape, label };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GlimpseLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
