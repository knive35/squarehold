'use strict';
// Night Heist: an original hidden-movement heist game for 3 to 14 players.
// Thieves sneak around a city map collecting loot. Police squads hunt them,
// but some officers are secretly on the thieves' payroll.
const { BOARDS } = require('./maps');

const TEAM_NAMES = ['Red', 'Blue', 'Green'];
const OPTIONS = {
  map: Object.keys(BOARDS),
  rounds: [10, 15, 20],
  thieves: ['auto', 1, 2, 3],
  moles: ['auto', 'none', 1, 2],
  teams: ['auto', 1, 2, 3],
  thiefSpeed: [1, 2, 3],
  policeSpeed: [1, 2, 3],
  sightings: [0, 3, 5],
  confiscate: [true, false],
  phaseSec: [30, 60, 90],
};
const DEFAULTS = { map: 'harbor', rounds: 15, thieves: 'auto', moles: 'auto', teams: 'auto', thiefSpeed: 2, policeSpeed: 2, sightings: 5, confiscate: true, phaseSec: 60 };

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (arr, rand) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };

// How many thieves, moles and squads for n players.
function plan(n, o = {}) {
  let thieves = o.thieves === 'auto' || o.thieves == null ? (n <= 5 ? 1 : n <= 10 ? 2 : 3) : o.thieves;
  thieves = Math.max(1, Math.min(thieves, n - 2));
  const police = n - thieves;
  let teams = o.teams === 'auto' || o.teams == null ? (police <= 3 ? 1 : police <= 7 ? 2 : 3) : o.teams;
  teams = Math.max(1, Math.min(teams, Math.floor(police / 2) || 1));
  let moles = o.moles === 'auto' || o.moles == null ? (n <= 5 ? 0 : n <= 9 ? 1 : 2) : o.moles === 'none' ? 0 : o.moles;
  // Each mole sits in a different squad, and every squad keeps at least one honest officer.
  moles = Math.max(0, Math.min(moles, teams, police - teams));
  if (police < 3) moles = 0;
  const target = 4 + 4 * thieves;
  const loose = 6 + 6 * thieves; // loot tokens scattered on streets, plus 3 in each vault
  return { thieves, police, teams, moles, target, loose };
}

// Distances along streets (not tunnels).
function distances(board, from) {
  const d = board.nodes.map(() => Infinity);
  d[from] = 0;
  const q = [from];
  while (q.length) { const v = q.shift(); for (const w of board.adj[v]) if (d[w] === Infinity) { d[w] = d[v] + 1; q.push(w); } }
  return d;
}

class NightHeist {
  constructor(players, opts = {}) {
    if (players.length < 3 || players.length > 14) throw new Error('Night Heist needs 3 to 14 players');
    const o = { ...DEFAULTS };
    for (const k of Object.keys(OPTIONS)) if (OPTIONS[k].includes(opts[k])) o[k] = opts[k];
    this.opts = o;
    this.rand = mulberry32(opts.seed ?? Math.floor(Math.random() * 2 ** 31));
    this.board = BOARDS[o.map];
    this.setup = plan(players.length, o);
    const { thieves, teams, moles } = this.setup;
    this.target = this.setup.target;
    this.station = this.board.nodes.find((n) => n.station).id;
    this.stationDist = distances(this.board, this.station);

    // Roles, dealt at random.
    const order = shuffle(players.map((_, i) => i), this.rand);
    this.players = players.map((p) => ({ id: p.id, name: p.name, role: 'police', team: null, mole: false, at: null, caught: false, loot: 0 }));
    order.slice(0, thieves).forEach((i) => { this.players[i].role = 'thief'; });
    const cops = order.slice(thieves);
    cops.forEach((i, k) => { this.players[i].team = k % teams; });
    for (let t = 0; t < moles; t++) this.players[cops.find((i) => this.players[i].team === t)].mole = true;
    this.squads = [...Array(teams)].map(() => ({ at: this.station }));

    // Loot: vaults hold 3; loose tokens go on streets away from the station.
    this.loot = this.board.nodes.map((n) => (n.vault ? 3 : 0));
    const spots = this.board.nodes.filter((n) => !n.vault && this.stationDist[n.id] >= 2).map((n) => n.id);
    for (let k = 0; k < this.setup.loose; k++) this.loot[spots[Math.floor(this.rand() * spots.length)]]++;
    this.totalLoot = this.loot.reduce((a, b) => a + b, 0);

    this.trail = this.board.nodes.map(() => []); // rounds a thief stood on each corner
    this.round = 0;
    this.phase = 'hide';
    this.phaseMs = o.phaseSec * 1000;
    this.plans = {};
    this.votes = {};
    this.unmask = {};
    this.reports = [];   // police actions: { round, team, node, action, found, caught }
    this.sightings = []; // { round, node, thief }
    this.alarms = [];    // { round, node }
    this.chats = { all: [], den: [], t0: [], t1: [], t2: [] };
    this.log = [];
    this.side = null;
    this.unmasked = [];
    this.deadline = null;
    this.say(`${thieves} thie${thieves > 1 ? 'ves' : 'f'}, ${teams} squad${teams > 1 ? 's' : ''}${moles ? `, ${moles} hidden mole${moles > 1 ? 's' : ''}` : ''}. Steal ${this.target} loot in ${o.rounds} rounds.`);
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  get finished() { return this.phase === 'over'; }
  say(s) { this.log.push(s); this.log = this.log.slice(-30); }
  touch(now) { this.deadline = now + (this.phase === 'hide' ? Math.max(30000, this.phaseMs / 2) : this.phaseMs); }
  crew(i) { const p = this.players[i]; return !!p && (p.role === 'thief' || p.mole); }
  activeThieves() { return this.players.map((p, i) => i).filter((i) => this.players[i].role === 'thief' && !this.players[i].caught); }
  police() { return this.players.map((p, i) => i).filter((i) => this.players[i].role === 'police'); }
  stolen() { return this.players.reduce((s, p) => s + (p.role === 'thief' ? p.loot : 0), 0); }
  squadAt(v) { return this.squads.some((s) => s.at === v); }
  linked(a, b) { return this.board.adj[a].includes(b) || this.board.tun[a].includes(b); }
  canHide(v) { return Number.isInteger(v) && v >= 0 && v < this.board.nodes.length && this.stationDist[v] >= 3; }

  // ---------- hide ----------
  hide(id, v, now) {
    if (this.phase !== 'hide') return 'Hideouts are already chosen';
    const i = this.idx(id);
    if (i < 0 || this.players[i].role !== 'thief') return 'Only thieves pick a hideout';
    if (!this.canHide(v)) return 'Hide at least 3 streets away from the station';
    this.players[i].at = v;
    if (this.activeThieves().every((t) => this.players[t].at !== null)) this.startRound(now);
    return null;
  }

  startRound(now) {
    if (this.round === 0) for (const t of this.activeThieves()) this.trail[this.players[t].at].push(0);
    this.round++;
    this.phase = 'thieves';
    this.plans = {};
    this.touch(now);
  }

  // ---------- thieves ----------
  move(id, path, now) {
    if (this.phase !== 'thieves') return 'It is not the thieves\' turn';
    const i = this.idx(id);
    const p = this.players[i];
    if (!p || p.role !== 'thief' || p.caught) return 'Only free thieves move now';
    if (!Array.isArray(path) || path.length > this.opts.thiefSpeed) return `Move up to ${this.opts.thiefSpeed} steps`;
    let at = p.at;
    for (const v of path) {
      if (!Number.isInteger(v) || !this.linked(at, v)) return 'Each step must follow a street or tunnel';
      if (this.squadAt(v)) return 'A police squad blocks that corner';
      at = v;
    }
    this.plans[i] = path.slice();
    if (this.activeThieves().every((t) => this.plans[t])) this.resolveThieves(now);
    return null;
  }
  unplan(id) {
    if (this.phase !== 'thieves') return 'Too late to change';
    delete this.plans[this.idx(id)];
    return null;
  }

  resolveThieves(now) {
    for (const t of this.activeThieves()) {
      const p = this.players[t];
      const path = this.plans[t] || [];
      for (const v of path) {
        p.at = v;
        if (this.loot[v]) {
          const vault = this.board.nodes[v].vault;
          p.loot += this.loot[v];
          if (vault) { this.alarms.push({ round: this.round, node: v }); this.say(`ALARM! The vault at ${this.board.nodes[v].label} was cracked`); }
          this.loot[v] = 0;
        }
      }
      if (!this.trail[p.at].includes(this.round)) this.trail[p.at].push(this.round);
      for (const v of path) if (!this.trail[v].includes(this.round)) this.trail[v].push(this.round);
    }
    if (this.opts.sightings && this.round % this.opts.sightings === 0) {
      for (const t of this.activeThieves()) this.sightings.push({ round: this.round, node: this.players[t].at, thief: t });
      this.say(`Witnesses spotted the thieves (round ${this.round})`);
    }
    if (this.stolen() >= this.target) return this.end('thieves', now, `The thieves got away with ${this.stolen()} loot!`);
    this.phase = 'police';
    this.votes = {};
    this.touch(now);
    return null;
  }

  // ---------- police ----------
  reachable(team) {
    const d = distances(this.board, this.squads[team].at);
    return d.map((x, v) => (x <= this.opts.policeSpeed ? v : -1)).filter((v) => v >= 0);
  }
  vote(id, to, action, now) {
    if (this.phase !== 'police') return 'It is not the police turn';
    const i = this.idx(id);
    const p = this.players[i];
    if (!p || p.role !== 'police') return 'Only police vote on squad moves';
    if (!['search', 'arrest'].includes(action)) return 'Pick search or arrest';
    if (!this.reachable(p.team).includes(to)) return `Your squad moves up to ${this.opts.policeSpeed} streets`;
    this.votes[i] = { to, action };
    if (this.police().every((c) => this.votes[c])) this.resolvePolice(now);
    return null;
  }

  // The squad's choice: the most popular (corner, action) vote; ties broken at random.
  decide(team) {
    const tally = new Map();
    for (const c of this.police()) {
      if (this.players[c].team !== team || !this.votes[c]) continue;
      const k = `${this.votes[c].to}:${this.votes[c].action}`;
      tally.set(k, (tally.get(k) || 0) + 1);
    }
    if (!tally.size) return { to: this.squads[team].at, action: 'search' };
    const top = Math.max(...tally.values());
    const best = [...tally.keys()].filter((k) => tally.get(k) === top);
    const [to, action] = best[Math.floor(this.rand() * best.length)].split(':');
    return { to: Number(to), action };
  }

  resolvePolice(now) {
    const moves = this.squads.map((_, t) => this.decide(t));
    moves.forEach((m, t) => { this.squads[t].at = m.to; });
    moves.forEach((m, t) => {
      const lab = this.board.nodes[m.to].label;
      const rep = { round: this.round, team: t, node: m.to, action: m.action, found: null, caught: [] };
      if (m.action === 'arrest') {
        for (const th of this.activeThieves()) {
          if (this.players[th].at !== m.to) continue;
          const p = this.players[th];
          p.caught = true;
          rep.caught.push(th);
          if (this.opts.confiscate) p.loot = 0;
        }
        this.say(rep.caught.length ? `${TEAM_NAMES[t]} squad ARRESTED ${rep.caught.map((x) => this.players[x].name).join(' and ')} at ${lab}!` : `${TEAM_NAMES[t]} squad raided ${lab}: nobody there`);
      } else {
        rep.found = this.trail[m.to].slice().sort((a, b) => a - b);
        this.say(`${TEAM_NAMES[t]} squad searched ${lab}`);
      }
      this.reports.push(rep);
    });
    if (!this.activeThieves().length) return this.end('police', now, 'Every thief is behind bars!');
    if (this.round >= this.opts.rounds) return this.end('police', now, `Dawn breaks: the thieves only got ${this.stolen()} of ${this.target} loot.`);
    this.startRound(now);
    return null;
  }

  // ---------- ending ----------
  end(side, now, msg) {
    this.side = side;
    this.say(msg);
    if (this.setup.moles > 0) {
      this.phase = 'unmask';
      this.unmask = {};
      this.touch(now);
    } else this.finish();
    return null;
  }
  accuse(id, target, now) {
    if (this.phase !== 'unmask') return 'Not voting on moles right now';
    const i = this.idx(id);
    const p = this.players[i];
    if (!p || p.role !== 'police') return 'Only police vote';
    if (target !== -1 && !(this.players[target] && this.players[target].role === 'police' && this.players[target].team === p.team && target !== i)) return 'Pick someone from your own squad';
    this.unmask[i] = target;
    if (this.police().every((c) => this.unmask[c] !== undefined)) this.finish(now);
    return null;
  }
  finish() {
    // A squad unmasks a mole when more than half the squad names them.
    for (let t = 0; t < this.squads.length; t++) {
      const members = this.police().filter((c) => this.players[c].team === t);
      const counts = {};
      for (const c of members) { const v = this.unmask[c]; if (v !== undefined && v >= 0) counts[v] = (counts[v] || 0) + 1; }
      for (const [v, n] of Object.entries(counts)) if (n * 2 > members.length && this.players[v].mole) this.unmasked.push(Number(v));
    }
    for (const v of this.unmasked) this.say(`${TEAM_NAMES[this.players[v].team]} squad unmasked the mole ${this.players[v].name}`);
    this.phase = 'over';
    this.deadline = null;
  }
  won(i) {
    const p = this.players[i];
    if (this.phase !== 'over') return false;
    if (p.role === 'thief') return this.side === 'thieves';
    if (p.mole) return this.side === 'thieves' && !this.unmasked.includes(i);
    return this.side === 'police';
  }

  // ---------- chat ----------
  channels(i) {
    const p = this.players[i];
    if (!p) return ['all'];
    const out = ['all'];
    if (p.role === 'police') out.push(`t${p.team}`);
    if (this.crew(i)) out.push('den');
    return out;
  }
  chat(id, channel, text) {
    const i = this.idx(id);
    if (i < 0) return 'Only players can chat';
    if (!this.channels(i).includes(channel)) return 'You can\'t use that channel';
    const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!t) return null;
    this.chats[channel].push({ from: i, text: t, round: this.round });
    this.chats[channel] = this.chats[channel].slice(-60);
    return null;
  }

  // ---------- timeouts ----------
  tick(now) {
    if (this.deadline === null || now < this.deadline || this.phase === 'over') return false;
    if (this.phase === 'hide') {
      for (const t of this.activeThieves()) {
        if (this.players[t].at !== null) continue;
        const spots = this.board.nodes.map((n) => n.id).filter((v) => this.canHide(v));
        this.players[t].at = spots[Math.floor(this.rand() * spots.length)];
      }
      this.startRound(now);
    } else if (this.phase === 'thieves') this.resolveThieves(now);
    else if (this.phase === 'police') this.resolvePolice(now);
    else if (this.phase === 'unmask') this.finish(now);
    return true;
  }

  // ---------- what each player sees ----------
  state(viewer) {
    const over = this.phase === 'over';
    const me = this.players[viewer];
    const crew = this.crew(viewer) || over;
    const myTeam = me && me.role === 'police' ? me.team : null;
    const seesReport = (r) => crew || r.team === myTeam;
    const chans = over ? Object.keys(this.chats).filter((k) => k === 'all' || k === 'den' || Number(k.slice(1)) < this.squads.length) : this.channels(viewer);
    return {
      phase: this.phase,
      round: this.round,
      rounds: this.opts.rounds,
      deadline: this.deadline,
      phaseMs: this.phase === 'hide' ? Math.max(30000, this.phaseMs / 2) : this.phaseMs,
      opts: this.opts,
      setup: this.setup,
      target: this.target,
      totalLoot: this.totalLoot,
      stolen: this.stolen(),
      board: { key: this.board.key, name: this.board.name, theme: this.board.theme, nodes: this.board.nodes, links: this.board.links, width: this.board.width, height: this.board.height },
      station: this.station,
      teamNames: TEAM_NAMES.slice(0, this.squads.length),
      squads: this.squads,
      you: me ? { seat: viewer, role: me.role, team: me.team, mole: me.mole, crew: this.crew(viewer) } : null,
      players: this.players.map((p, i) => ({
        name: p.name,
        role: p.role,
        team: p.team,
        mole: crew ? p.mole : undefined,
        caught: p.caught,
        loot: p.role === 'thief' ? p.loot : undefined,
        at: p.role === 'thief' && (crew || p.caught) ? p.at : null,
        hidden: p.role === 'thief' && this.phase === 'hide' ? p.at !== null : undefined,
        ready: this.phase === 'thieves' ? !!this.plans[i] : this.phase === 'police' ? !!this.votes[i] : this.phase === 'unmask' ? this.unmask[i] !== undefined : false,
        won: over ? this.won(i) : undefined,
        unmasked: this.unmasked.includes(i),
      })),
      loot: crew ? this.loot : null,
      plans: crew && this.phase === 'thieves' ? this.plans : {},
      votes: myTeam !== null && this.phase === 'police'
        ? Object.fromEntries(Object.entries(this.votes).filter(([c]) => this.players[c].team === myTeam))
        : {},
      reachable: myTeam !== null && this.phase === 'police' ? this.reachable(myTeam) : [],
      myVote: this.phase === 'unmask' ? this.unmask[viewer] : undefined,
      reports: this.reports.map((r) => ({ ...r, found: seesReport(r) ? r.found : undefined, hidden: !seesReport(r) && r.action === 'search' })),
      sightings: this.sightings,
      alarms: this.alarms,
      chats: Object.fromEntries(chans.map((k) => [k, this.chats[k]])),
      side: this.side,
      log: this.log,
    };
  }
}

module.exports = { NightHeist, OPTIONS, DEFAULTS, TEAM_NAMES, plan, distances, mulberry32 };
