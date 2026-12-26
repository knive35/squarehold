'use strict';
// Night Heist bots.
// Thieves weigh loot against how close the squads are. Honest police keep a map of where a thief
// could be, built only from what their own squad has been told. Moles steer their squad wrong.
const { between, pick, best, notes } = require('../_shared/brain');
const { distances } = require('./game');

const note = notes();
const NERVE = { easy: 0.7, normal: 0.45, hard: 0.35 }; // how often a thief ignores the squads
const WANDER = { easy: 0.6, normal: 0.42, hard: 0.3 }; // how often it takes any old street
const SLACK = { easy: 0.6, normal: 0.2, hard: 0.04 }; // how often a bot just wings it

// ---------- thieves ----------
function paths(g, from) {
  const out = [[]];
  let last = [[]];
  for (let k = 0; k < g.opts.thiefSpeed; k++) {
    const next = [];
    for (const path of last) {
      const at = path.length ? path[path.length - 1] : from;
      for (const v of [...g.board.adj[at], ...g.board.tun[at]]) if (!g.squadAt(v) && !path.includes(v) && v !== from) next.push([...path, v]);
    }
    out.push(...next);
    last = next;
  }
  return out;
}
function choosePath(g, seat, level) {
  const me = g.players[seat];
  const all = paths(g, me.at);
  if (Math.random() < WANDER[level]) return pick(all);
  const squads = g.squads.map((s) => distances(g.board, s.at));
  const seen = g.opts.sightings && g.round % g.opts.sightings === 0;
  const bold = Math.random() < NERVE[level];
  const reach = new Map();
  const mates = Object.entries(g.plans).filter(([i]) => Number(i) !== seat).map(([, p]) => p[p.length - 1]);
  return best(all, (path) => {
    const end = path.length ? path[path.length - 1] : me.at;
    let gain = 0, alarm = false;
    for (const v of path) { gain += g.loot[v]; if (g.loot[v] && g.board.nodes[v].vault) alarm = true; }
    if (!reach.has(end)) reach.set(end, distances(g.board, end));
    const d = reach.get(end);
    let near = 0;
    g.loot.forEach((n, v) => { if (n && !path.includes(v)) near += n / (1 + d[v]) ** 1.5; });
    const speed = g.opts.policeSpeed;
    let risk = 0;
    for (const sd of squads) if (sd[end] <= speed) risk += 2.2 + (speed - sd[end]); else if (sd[end] === speed + 1) risk += 0.6;
    if (seen) risk *= 3; else if (alarm) risk *= 1.8;
    if (bold) risk *= 0.15;
    if (g.opts.confiscate) risk *= 1 + me.loot / 6;
    if (g.stolen() + gain >= g.target) return 1000 + gain;
    return gain * 2 + near * 0.8 - risk - (mates.includes(end) ? 1 : 0) - (path.length ? 0 : 0.7) + Math.random() * 0.4;
  });
}

// ---------- police ----------
// Chance of a thief at each corner, kept up to date from public news and the squad's own reports.
function belief(g, seat) {
  const me = note(g, `cop${seat}`), n = g.board.nodes.length;
  if (me.round === g.round) return me.b;
  const st = g.state(seat); // only what this officer may know
  const free = st.players.filter((p) => p.role === 'thief' && !p.caught).length || 1;
  const spread = (b, steps) => {
    let cur = b;
    for (let k = 0; k < steps; k++) {
      const next = Array(n).fill(0);
      cur.forEach((x, v) => {
        if (!x) return;
        const to = [v, ...g.board.adj[v], ...g.board.tun[v]];
        for (const w of to) next[w] += x / to.length;
      });
      cur = next;
    }
    return cur;
  };
  const only = (v) => { const b = Array(n).fill(0); b[v] = 1; return b; };
  const norm = (b) => { const s = b.reduce((a, x) => a + x, 0); return s ? b.map((x) => x / s) : norm(st.board.nodes.map((_, v) => (g.canHide(v) ? 1 : 0))); };
  const mix = (b, clue, w) => b.map((x, v) => x * (1 - w) + clue[v] * w);
  let b = me.b || norm(st.board.nodes.map((_, v) => (g.canHide(v) ? 1 : 0)));
  const speed = st.opts.thiefSpeed;

  for (const r of st.reports.filter((x) => x.round === g.round - 1)) {
    b[r.node] = 0; // the squad is standing there
    if (r.action === 'search' && r.found && r.found.length) {
      const age = g.round - 1 - r.found[r.found.length - 1];
      if (age <= 3) b = mix(norm(b), spread(only(r.node), age * speed), (0.85 ** age) * (free > 1 ? 0.55 : 0.8));
    }
  }
  b = spread(norm(b), speed);
  for (const a of st.alarms.filter((x) => x.round === g.round)) b = mix(b, spread(only(a.node), Math.max(0, speed - 1)), free > 1 ? 0.6 : 0.95);
  const spotted = st.sightings.filter((x) => x.round === g.round && !st.players[x.thief].caught);
  if (spotted.length) { b = Array(n).fill(0); for (const s of spotted) b[s.node] += 1; }
  me.b = norm(b);
  me.round = g.round;
  return me.b;
}
const mates = (g, seat) => g.police().filter((c) => c !== seat && g.players[c].team === g.players[seat].team);

function chooseVote(g, seat, level) {
  const me = g.players[seat], spots = g.reachable(me.team);
  const b = belief(g, seat);
  // Remember who votes for hopeless corners: that is how moles give themselves away.
  const top = Math.max(...spots.map((v) => b[v]));
  const doubt = note(g, `doubt${seat}`);
  for (const c of mates(g, seat)) if (g.votes[c]) doubt[c] = (doubt[c] || 0) + (top - b[g.votes[c].to]) / (top || 1);

  if (me.mole) {
    // Look busy, somewhere no thief is.
    const thieves = g.activeThieves().map((t) => g.players[t].at);
    const safe = spots.filter((v) => !thieves.includes(v));
    // A careful mole picks somewhere that looks sensible to the rest of the squad.
    const to = safe.length ? best(safe, (v) => b[v] / (top || 1) + Math.random() * SLACK[level] * 4) : pick(spots);
    return { to, action: Math.random() < 0.3 ? 'arrest' : 'search' };
  }
  // Mostly follow a person in the squad who has already voted.
  const lead = mates(g, seat).filter((c) => g.votes[c] && !note(g, `cop${c}`).bot);
  if (lead.length && Math.random() < 0.6) return { ...g.votes[pick(lead)] };
  if (Math.random() < SLACK[level]) return { to: pick(spots), action: 'search' };
  const likely = best(spots, (v) => b[v]);
  if (b[likely] >= 0.08) return { to: likely, action: 'arrest' };
  // Nothing close: get nearer to where the thieves probably are and look for tracks.
  const to = best(spots, (v) => {
    const d = distances(g.board, v);
    return b.reduce((s, x, w) => s + x / (1 + d[w]) ** 2, 0);
  });
  return { to, action: 'search' };
}

module.exports = {
  pending(g, id) {
    const i = g.idx(id), p = g.players[i];
    if (g.phase === 'hide') return p.role === 'thief' && p.at === null ? { key: 'hide', delay: between(2000, 4500) } : null;
    if (g.phase === 'thieves') return p.role === 'thief' && !p.caught && !g.plans[i] ? { key: `move${g.round}`, delay: between(2500, 6000) } : null;
    if (p.role !== 'police') return null;
    note(g, `cop${i}`).bot = true;
    if (g.phase === 'police') {
      if (g.votes[i]) return null;
      // Give people in the squad a chance to lead before voting.
      const people = mates(g, i).filter((c) => !note(g, `cop${c}`).bot && !g.players[c].bot);
      const wait = people.length && !people.some((c) => g.votes[c]);
      return { key: `vote${g.round}:${wait}`, delay: wait ? g.phaseMs * 0.4 + between(0, 2000) : between(1500, 4000) };
    }
    if (g.phase === 'unmask') return g.unmask[i] === undefined ? { key: 'unmask', delay: between(2000, 5000) } : null;
    return null;
  },
  act(g, id, level, now) {
    const i = g.idx(id);
    if (g.phase === 'hide') {
      const spots = g.board.nodes.map((n) => n.id).filter((v) => g.canHide(v));
      return g.hide(id, level === 'easy' ? pick(spots) : best(spots, (v) => {
        const d = distances(g.board, v);
        return g.loot.reduce((s, n, w) => s + n / (1 + d[w]), 0) + Math.min(g.stationDist[v], 5) * 0.5 + Math.random() * 2;
      }), now);
    }
    if (g.phase === 'thieves') return g.move(id, choosePath(g, i, level), now);
    if (g.phase === 'police') { const { to, action } = chooseVote(g, i, level); return g.vote(id, to, action, now); }
    const squad = mates(g, i), doubt = note(g, `doubt${i}`);
    if (!squad.length) return g.accuse(id, -1, now);
    if (g.players[i].mole) return g.accuse(id, pick(squad), now);
    return g.accuse(id, level === 'easy' ? pick(squad) : best(squad, (c) => (doubt[c] || 0) + Math.random() * 0.1), now);
  },
};
