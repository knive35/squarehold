'use strict';
// Hexrecall bot. Each round it "remembers" only some of the answers, depending on skill, and
// needs time to find them, so a quick person can beat it to the buzzer.
const { between, pick, notes } = require('../_shared/brain');
const { LINES, lineKey } = require('./game');

const LEVEL = {
  easy: { recall: 0.35, wait: [14000, 30000], slip: 0.2 },
  normal: { recall: 0.6, wait: [8000, 20000], slip: 0.08 },
  hard: { recall: 0.85, wait: [4500, 12000], slip: 0.02 },
};
const note = notes();

function known(g, id, level) {
  const n = note(g, id);
  if (n.round !== g.round) { n.round = g.round; n.keys = g.answers.filter(() => Math.random() < LEVEL[level].recall); }
  return n.keys.filter((k) => !g.found.some((f) => f.key === k));
}

module.exports = {
  pending(g, id, level) {
    if (g.phase !== 'recall') return null;
    if (g.buzz) return g.buzz.id === id ? { key: `say${g.round}:${g.buzz.endsAt}`, delay: between(1500, 3500) } : null;
    if (!known(g, id, level).length) return null;
    return { key: `buzz${g.round}:${g.feed.length}:${g.endsAt}`, delay: between(...LEVEL[level].wait) };
  },
  act(g, id, level, now) {
    if (!g.buzz) return g.pressBuzzer(id, now);
    const keys = known(g, id, level);
    const wrong = !keys.length || Math.random() < LEVEL[level].slip;
    const cells = wrong ? pick(LINES.filter((l) => !g.found.some((f) => f.key === lineKey(l)))) : pick(keys).split('-').map(Number);
    return g.declare(id, cells, now);
  },
};
