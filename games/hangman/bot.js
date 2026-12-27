'use strict';
// Hangman bot. It hides an everyday word and guesses the letter found in most of the dictionary
// words that still fit what it has been shown. It never looks at the rival's word.
const { between, pick, best } = require('../_shared/brain');
const { WORDS, isWord } = require('./words');
const everyday = require('../undertone/data/words.json').words.filter((w) => /^[a-z]{4,10}$/.test(w) && isWord(w));

const byLength = new Map();
function ofLength(n) {
  if (!byLength.has(n)) byLength.set(n, [...WORDS].filter((w) => w.length === n && /^[a-z]+$/.test(w)));
  return byLength.get(n);
}
const COMMON = 'etaoinshrdlucmfwypvbgkjqxz';

function fitting(view, words) {
  const wrong = new Set(view.wrong), seen = new Set(view.guessed), tried = new Set(view.wordGuesses);
  return words.filter((w) => {
    if (tried.has(w)) return false;
    for (let i = 0; i < w.length; i++) {
      const ch = w[i], shown = view.pattern[i];
      if (shown ? shown !== ch : wrong.has(ch) || seen.has(ch)) return false;
    }
    return true;
  });
}

function choose(view, length, level) {
  const left = COMMON.split('').filter((ch) => !view.guessed.includes(ch));
  if (level === 'easy' && Math.random() < 0.55) return pick(left.slice(0, 8));
  // People mostly hide everyday words, so trust those while any fit.
  let words = fitting(view, everyday.filter((w) => w.length === length));
  if (level !== 'hard' || !words.length) words = fitting(view, ofLength(length));
  if (!words.length) return left[0];
  if (words.length <= (level === 'hard' ? 2 : 1)) return pick(words);
  const hits = {};
  for (const w of words) for (const ch of new Set(w)) hits[ch] = (hits[ch] || 0) + 1;
  return best(left, (ch) => hits[ch] || 0);
}

module.exports = {
  pending(g, id) {
    const i = g.idx(id);
    if (g.phase === 'choose') return g.players[i].word ? null : { key: 'choose', delay: between(800, 2000) };
    if (g.phase !== 'play' || g.turn !== i) return null;
    return { key: `guess${g.players[i].guessed.length}:${g.players[i].wordGuesses.length}`, delay: between(1200, 2600) };
  },
  act(g, id, level) {
    if (g.phase === 'choose') return g.setWord(id, pick(everyday.filter((w) => w.length === g.length)));
    const i = g.idx(id);
    return g.guess(id, choose(g.state(i).players[i], g.length, level));
  },
  choose,
};
