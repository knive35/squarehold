'use strict';
// Small helpers shared by the bot brains.
const between = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const best = (arr, score) => {
  let top = null, topScore = -Infinity;
  for (const x of arr) { const s = score(x); if (s > topScore) { top = x; topScore = s; } }
  return top;
};
// Private notes a bot keeps during one game.
const notes = () => {
  const games = new WeakMap();
  return (g, id) => {
    if (!games.has(g)) games.set(g, {});
    const byId = games.get(g);
    return byId[id] || (byId[id] = {});
  };
};
module.exports = { between, pick, best, notes };
