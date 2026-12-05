const assert = require('assert');
const { HangmanDuel } = require('../game');
const { isWord } = require('../words');
const ok = (e) => assert.strictEqual(e, null);

// Real dictionary.
assert.ok(isWord('apple') && isWord('House') && !isWord('qwert') && !isWord('xyzzy'));

const dict = new Set(['apple', 'mango', 'lemon', 'melon']);
const P = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
let g = new HangmanDuel(P, { length: 5, lives: 3, isWord: (w) => dict.has(w) });

// Choosing words: letters only, right length, real word.
assert.match(g.setWord('a', 'ap ple'), /letters/);
assert.match(g.setWord('a', 'pear'), /5 letters/);
assert.match(g.setWord('a', 'qwert'), /dictionary/);
assert.match(g.guess('a', 'e'), /Not guessing/);
ok(g.setWord('a', 'APPLE'));
ok(g.clearWord('a')); ok(g.setWord('a', 'apple'));
assert.strictEqual(g.phase, 'choose');
// Opponent never sees your word.
assert.strictEqual(g.state(1).players[0].myWord, null);
assert.strictEqual(g.state(0).players[0].myWord, 'apple');
ok(g.setWord('b', 'lemon'));
assert.strictEqual(g.phase, 'play');
assert.match(g.setWord('a', 'mango'), /locked/);

// Turns alternate; hits reveal letters; repeats rejected.
assert.match(g.guess('b', 'e'), /turn/);
ok(g.guess('a', 'e')); // lemon has e
assert.deepStrictEqual(g.state(0).players[0].pattern, [null, 'e', null, null, null]);
assert.strictEqual(g.state(0).players[1].pattern.every((x) => x === null), true);
ok(g.guess('b', 'p')); // apple has p (twice)
assert.deepStrictEqual(g.state(1).players[1].pattern, [null, 'p', 'p', null, null]);
assert.match(g.guess('a', 'e'), /already/);
assert.match(g.guess('a', '1'), /letter/);
ok(g.guess('a', 'z')); assert.strictEqual(g.players[0].misses, 1);
// Wrong whole-word guess costs a life; right one wins.
ok(g.guess('b', 'mango')); assert.strictEqual(g.players[1].misses, 1);
assert.match(g.guess('a', 'lem'), /5 letters/);
ok(g.guess('a', 'lemon'));
assert.ok(g.finished); assert.strictEqual(g.winner, 0); assert.strictEqual(g.reason, 'solved');
assert.strictEqual(g.state(1).players[0].myWord, 'apple'); // revealed at the end

// Running out of lives loses.
g = new HangmanDuel(P, { length: 5, lives: 2, first: 1, isWord: (w) => dict.has(w) });
ok(g.setWord('a', 'melon')); ok(g.setWord('b', 'mango'));
assert.match(g.guess('a', 'x'), /turn/);
ok(g.guess('b', 'z')); ok(g.guess('a', 'm'));
ok(g.guess('b', 'q'));
assert.ok(g.finished); assert.strictEqual(g.winner, 0); assert.strictEqual(g.reason, 'hanged');

// Solving letter by letter.
g = new HangmanDuel(P, { length: 5, lives: 6, isWord: (w) => dict.has(w) });
ok(g.setWord('a', 'melon')); ok(g.setWord('b', 'mango'));
for (const [a, b] of [['m', 'x'], ['a', 'y'], ['n', 'w'], ['g', 'v']]) { ok(g.guess('a', a)); ok(g.guess('b', b)); }
ok(g.guess('a', 'o'));
assert.strictEqual(g.winner, 0);

console.log('all hangman tests passed');
