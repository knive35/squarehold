const assert = require('assert');
const { Hexrecall, CELLS, LINES, makeRound, mulberry32 } = require('../game');

assert.strictEqual(CELLS.length, 19);
assert.strictEqual(LINES.length, 27);

// Rounds always have 2-5 answers that really sum to the target.
const rand = mulberry32(42);
for (let i = 0; i < 300; i++) {
  const { nums, target, answers } = makeRound(rand);
  assert.ok(answers.length >= 2 && answers.length <= 5);
  for (const k of answers) assert.strictEqual(k.split('-').reduce((s, c) => s + nums[c], 0), target);
}

const P = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
let t = 0;
const g = new Hexrecall(P, { rounds: 2, memorizeSec: 5, seed: 7 });
g.start(t);
assert.strictEqual(g.phase, 'memorize');
assert.ok(g.state().nums && g.state().target === null);
assert.strictEqual(g.pressBuzzer('a', t), 'Not now');
t += 5000; g.tick(t);
assert.strictEqual(g.phase, 'recall');
assert.strictEqual(g.state().nums, null);
assert.ok(g.state().target > 0);

// Correct, duplicate, not-a-line, buzzer lock, timeout.
const ans = g.answers.map((k) => k.split('-').map(Number));
assert.strictEqual(g.pressBuzzer('a', t), null);
assert.match(g.pressBuzzer('b', t), /has the buzzer/);
assert.match(g.declare('b', ans[0], t), /buzzer/);
g.declare('a', ans[0], t);
assert.strictEqual(g.player('a').score, 1);
g.pressBuzzer('b', t); g.declare('b', ans[0].slice().reverse(), t);
assert.strictEqual(g.player('b').score, -1); assert.strictEqual(g.feed.at(-1).result, 'already found');
g.pressBuzzer('b', t); g.declare('b', [0, 1, 18], t);
assert.strictEqual(g.feed.at(-1).result, 'not a line');
g.pressBuzzer('a', t); t += 10000; g.tick(t);
assert.strictEqual(g.player('a').score, 0); assert.strictEqual(g.feed.at(-1).result, 'timeout');

// Finding all answers ends the round.
for (const a of ans.slice(1)) { g.pressBuzzer('a', t); g.declare('a', a, t); }
assert.strictEqual(g.phase, 'reveal');
assert.ok(g.state().nums);
t += 6000; g.tick(t);
assert.strictEqual(g.round, 2); assert.strictEqual(g.phase, 'memorize');

// Idle timeout reveals missed answers, then the game ends.
t += 5000; g.tick(t); t += 60000; g.tick(t);
assert.strictEqual(g.phase, 'reveal'); assert.strictEqual(g.state().missed.length, g.answers.length);
t += 6000; g.tick(t);
assert.ok(g.finished);
console.log('all hexrecall tests passed');
