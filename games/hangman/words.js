'use strict';
// English dictionary from the MIT-licensed an-array-of-english-words package (~275k words).
const WORDS = new Set(require('an-array-of-english-words'));
const isWord = (w) => WORDS.has(String(w).toLowerCase());
module.exports = { WORDS, isWord };
