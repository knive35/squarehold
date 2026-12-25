'use strict';
// Undertone's sense of what words mean: about 10,000 English nouns, each with a list of 300
// numbers learned from how people use it and how it relates to other words (data/README.md).
// A signal's strength is its place among all those words, from the closest (99.8%) down to 0.
const fs = require('fs');
const path = require('path');

const file = (n) => fs.readFileSync(path.join(__dirname, 'data', n));
const { dims, ranks, words, alias, everyday, tricky } = JSON.parse(file('words.json'));
const N = words.length;
const raw = file('vectors.bin');
const VEC = new Int8Array(raw.buffer, raw.byteOffset, N * dims);
const lad = file('ladder.bin');
const LADDER = new Int16Array(N * ranks.length);
for (let i = 0; i < LADDER.length; i++) LADDER[i] = lad.readInt16LE(i * 2);
const INDEX = new Map(words.map((w, i) => [w, i]));
const NORM = new Float32Array(N);
for (let i = 0; i < N; i++) {
  let s = 0;
  for (let k = i * dims; k < (i + 1) * dims; k++) s += VEC[k] * VEC[k];
  NORM[i] = Math.sqrt(s);
}

// ---------- strength ----------
// Rank among all words -> per cent, straight lines on a log scale. The 12 closest reach 95%.
const CURVE = [[1, 99.8], [3, 98.4], [6, 96.9], [12, 95], [25, 91], [50, 87], [100, 82], [250, 73], [500, 64], [1000, 53], [2500, 36], [5000, 20], [N, 0.5]];
function between(x, x0, y0, x1, y1) { return x1 === x0 ? y0 : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0); }
function strength(rank) {
  if (rank <= 1) return CURVE[0][1];
  for (let k = 1; k < CURVE.length; k++) {
    const [r1, p1] = CURVE[k], [r0, p0] = CURVE[k - 1];
    if (rank <= r1) return Math.round(between(Math.log(rank), Math.log(r0), p0, Math.log(r1), p1) * 10) / 10;
  }
  return CURVE[CURVE.length - 1][1];
}

function cosine(a, b) {
  let s = 0;
  const x = a * dims, y = b * dims;
  for (let k = 0; k < dims; k++) s += VEC[x + k] * VEC[y + k];
  return s / (NORM[a] * NORM[b]);
}

// Words that would give the hidden word away: teach, teachers or schoolteacher for "teacher".
// Looking alike isn't enough (car and carpet), they have to be close in meaning too.
function sameRoot(a, b, cos = cosine(a, b)) {
  if (a === b) return true;
  if (cos < 0.3) return false;
  const [s, l] = words[a].length <= words[b].length ? [words[a], words[b]] : [words[b], words[a]];
  if (l.includes(s)) return true;
  let k = 0;
  while (k < s.length && s[k] === l[k]) k++;
  return k >= 4 && k >= l.length * 0.6;
}

// Every word measured against one hidden word. `order` runs from the closest, without the word
// itself and its relatives, and `rank` is each word's place in it (0 for those left out).
const cache = new Map();
function row(hidden) {
  let r = cache.get(hidden);
  if (r) { cache.delete(hidden); cache.set(hidden, r); return r; }
  const cos = new Float32Array(N);
  for (let i = 0; i < N; i++) cos[i] = cosine(hidden, i);
  const order = Array.from({ length: N }, (_, i) => i).filter((i) => !sameRoot(hidden, i, cos[i])).sort((a, b) => cos[b] - cos[a]);
  const rank = new Uint16Array(N);
  order.forEach((i, k) => { rank[i] = k + 1; });
  r = { order: Uint16Array.from(order), rank };
  cache.set(hidden, r);
  if (cache.size > 60) cache.delete(cache.keys().next().value);
  return r;
}
// How strongly `clue` points at `hidden`, or null if it shares a root with it.
function measure(hidden, clue) {
  const k = row(hidden).rank[clue];
  return k ? strength(k) : null;
}

// The same, near enough, without sorting every word: read off the stored ladder. For bots.
function estimate(hidden, clue) {
  const c = cosine(hidden, clue) * 10000;
  const at = hidden * ranks.length;
  if (c >= LADDER[at]) return strength(1);
  for (let k = 1; k < ranks.length; k++) {
    if (c >= LADDER[at + k]) return strength(Math.exp(between(c, LADDER[at + k - 1], Math.log(ranks[k - 1]), LADDER[at + k], Math.log(ranks[k]))));
  }
  return 10;
}

// ---------- looking words up ----------
const IRREGULAR = { women: 'woman', men: 'man', people: 'people', leaves: 'leaf', knives: 'knife', wolves: 'wolf', oxen: 'ox', dice: 'die' };
function find(text) {
  const w = String(text || '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 24);
  const tries = [w, alias[w], IRREGULAR[w]];
  if (/ies$/.test(w)) tries.push(`${w.slice(0, -3)}y`);
  if (/men$/.test(w)) tries.push(`${w.slice(0, -3)}man`);
  if (/[^s]s$/.test(w)) tries.push(w.slice(0, -1));
  if (/es$/.test(w)) tries.push(w.slice(0, -2));
  if (/our/.test(w)) tries.push(w.replace('our', 'or'));
  for (const t of tries) if (t && INDEX.has(t)) return INDEX.get(t);
  return -1;
}

// A known word one typing slip away, for "did you mean".
function suggest(text) {
  const w = String(text || '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 24);
  if (w.length < 4) return null;
  for (const x of words) {
    if (Math.abs(x.length - w.length) > 1) continue;
    let a = 0;
    while (a < x.length && a < w.length && x[a] === w[a]) a++;
    let b = 0;
    while (b < x.length - a && b < w.length - a && x[x.length - 1 - b] === w[w.length - 1 - b]) b++;
    const p = x.slice(a, x.length - b), q = w.slice(a, w.length - b);
    if (p.length <= 1 && q.length <= 1) return x;
    if (p.length === 2 && q.length === 2 && p[0] === q[1] && p[1] === q[0]) return x;
  }
  return null;
}

module.exports = { words, N, everyday, tricky, strength, cosine, sameRoot, row, measure, estimate, find, suggest };
