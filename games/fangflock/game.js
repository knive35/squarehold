'use strict';
// Fang & Flock match: two players, one herds the goats and one hunts as the tigers.
// A match is 1, 2 or 4 games and the sides swap every game. Win = 1 point, draw = half.
const L = require('./public/logic');

const OPTIONS = {
  board: ['square', 'hill', 'wide'],
  win: ['auto', 3, 4, 5, 6, 7, 8, 10],
  games: [1, 2, 4],
  first: ['random', 'host', 'guest'],
  opponent: ['human', 'easy', 'normal', 'hard'],
  turnSec: [15, 30, 60, 0],
  hints: [true, false],
};
const DEFAULTS = { board: 'square', win: 'auto', games: 2, first: 'random', opponent: 'human', turnSec: 60, hints: true };
const QUIET_LIMIT = 100;   // moves in a row with no capture once every goat is placed: draw
const REPEAT_LIMIT = 3;    // the same position this many times: draw
const BREAK_MS = 7000;     // pause between games of a match
const BOT_NAMES = { easy: 'Cub', normal: 'Ranger', hard: 'Old Stripe' };
const SIDE = ['Goats', 'Tigers'];

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class FangFlock {
  // humans: 1 or 2 { id, name }; humans[0] is the host's seat when present.
  constructor(humans, opts = {}) {
    const o = { ...DEFAULTS, ...opts };
    this.o = o;
    this.rand = mulberry32(o.seed ?? Math.floor(Math.random() * 2 ** 31));
    this.turnMs = o.turnSec * 1000;
    this.botMs = o.botMs ?? [600, 1300];
    this.breakMs = o.breakMs ?? BREAK_MS;
    const mk = (p, lvl) => ({ id: p.id, name: p.name, bot: lvl || null, online: true, points: 0, tigerTakes: 0 });
    this.players = humans.slice(0, 2).map((p) => mk(p));
    if (o.opponent !== 'human' || this.players.length < 2) {
      const lvl = o.opponent === 'human' ? 'normal' : o.opponent;
      this.players = [this.players[0], mk({ id: 'bot', name: BOT_NAMES[lvl] }, lvl)];
    }
    const B = L.BOARDS[o.board];
    this.win = o.win === 'auto' ? B.win : o.win;
    // Seat that plays the tigers in game 1.
    this.firstTiger = o.first === 'host' ? 0 : o.first === 'guest' ? 1 : Math.floor(this.rand() * 2);
    this.gameNo = 0;
    this.history = [];   // finished games: { tigerSeat, winner: seat | null, why, captured, moves }
    this.phase = 'idle';
    this.log = [];
    this.finished = false;
    this.winners = null;
    this.actAt = null;
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  say(text) { this.log.push({ g: this.gameNo, text }); if (this.log.length > 200) this.log.shift(); }
  label(i) { return L.BOARDS[this.o.board].label(i); }
  get tigerSeat() { return (this.firstTiger + this.gameNo - 1) % 2; }
  seatOf(side) { return side === L.TIGERS ? this.tigerSeat : 1 - this.tigerSeat; }
  sideOf(seat) { return seat === this.tigerSeat ? L.TIGERS : L.GOATS; }
  get turn() { return this.phase === 'play' ? this.seatOf(this.S.side) : -1; }
  botDelay() { return this.botMs[0] + Math.floor(this.rand() * (this.botMs[1] - this.botMs[0])); }
  dueFor(p, now) { return p.bot ? now + this.botDelay() : !p.online ? now + 1500 : this.turnMs ? now + this.turnMs : null; }

  start(now) { this.newGame(now); }

  newGame(now) {
    this.gameNo++;
    this.S = L.initial(this.o.board, { win: this.win });
    this.seen = new Map([[L.key(this.S), 1]]);
    this.quiet = 0;
    this.moveNo = 0;
    this.last = null;
    this.phase = 'play';
    const t = this.players[this.tigerSeat].name, g = this.players[1 - this.tigerSeat].name;
    this.say(`Game ${this.gameNo} of ${this.o.games}: ${g} herds the goats, ${t} hunts as the tigers.`);
    this.actAt = this.dueFor(this.players[this.turn], now);
  }

  move(id, from, to, now) {
    const s = this.idx(id);
    if (s < 0) return 'You are watching';
    if (this.phase !== 'play') return 'Not the time to move';
    if (s !== this.turn) return 'Not your turn';
    from = Number(from); to = Number(to);
    if (!Number.isInteger(from) || !Number.isInteger(to)) return 'Bad move';
    const m = L.findMove(this.S, from, to);
    if (!m) return this.S.side === L.GOATS && this.S.toPlace > 0 ? 'Place a goat on an empty point' : 'Pieces move one step along a line (tigers can jump a goat)';
    this.play(m, now);
    return null;
  }

  play(m, now) {
    const seat = this.turn, side = this.S.side, who = this.players[seat].name;
    this.S = L.apply(this.S, m);
    this.moveNo++;
    this.last = { side, from: m.from, to: m.to, over: m.over };
    if (m.from < 0) this.say(`${who} places a goat on ${this.label(m.to)} (${this.S.toPlace} left).`);
    else if (m.over >= 0) this.say(`${who} jumps ${this.label(m.from)} to ${this.label(m.to)} and takes the goat on ${this.label(m.over)} (${this.S.captured} of ${this.S.win}).`);
    else if (side === L.TIGERS) this.say(`${who} moves a tiger ${this.label(m.from)} to ${this.label(m.to)}.`);
    else this.say(`${who} moves a goat ${this.label(m.from)} to ${this.label(m.to)}.`);
    if (m.over >= 0) this.players[seat].tigerTakes++;
    this.quiet = m.over >= 0 || this.S.toPlace > 0 ? 0 : this.quiet + 1;
    const r = L.result(this.S);
    if (r) return this.endGame(this.seatOf(r.winner), r.why, now);
    const k = L.key(this.S);
    const c = (this.seen.get(k) || 0) + 1;
    this.seen.set(k, c);
    if (c >= REPEAT_LIMIT) return this.endGame(null, 'repeat', now);
    if (this.quiet >= QUIET_LIMIT) return this.endGame(null, 'quiet', now);
    this.actAt = this.dueFor(this.players[this.turn], now);
  }

  resign(id, now) {
    const s = this.idx(id);
    if (s < 0) return 'You are watching';
    if (this.phase !== 'play') return 'No game to resign';
    this.say(`${this.players[s].name} resigns the game.`);
    this.endGame(1 - s, 'resign', now);
    return null;
  }

  endGame(winner, why, now) {
    this.history.push({ tigerSeat: this.tigerSeat, winner, why, captured: this.S.captured, moves: this.moveNo });
    if (winner == null) { this.players.forEach((p) => { p.points += 0.5; }); }
    else this.players[winner].points += 1;
    const text = {
      captures: `The tigers take ${this.S.captured} goats.`,
      trapped: 'Every tiger is hemmed in.',
      stuck: 'The goats have no move left.',
      repeat: 'The same position came up three times.',
      quiet: `${QUIET_LIMIT} moves without a capture.`,
      resign: 'Resigned.',
    }[why];
    this.say(winner == null ? `Game ${this.gameNo} is a draw. ${text}` : `${this.players[winner].name} wins game ${this.gameNo} as the ${SIDE[this.sideOf(winner)].toLowerCase()}. ${text}`);
    this.lastWhy = why;
    if (this.gameNo >= this.o.games) return this.finish();
    this.phase = 'break';
    this.actAt = now + this.breakMs;
  }

  finish() {
    this.phase = 'over';
    this.finished = true;
    this.actAt = null;
    const [a, b] = this.players;
    // Tie on points: more goats taken as the tigers wins; then it's shared.
    if (a.points !== b.points) this.winners = [a.points > b.points ? 0 : 1];
    else if (this.o.games > 1 && a.tigerTakes !== b.tigerTakes) { this.winners = [a.tigerTakes > b.tigerTakes ? 0 : 1]; this.tiebreak = true; }
    else this.winners = this.o.games === 1 && this.history[0].winner == null ? [] : [0, 1];
    if (this.winners.length === 1) this.say(`${this.players[this.winners[0]].name} wins the match${this.tiebreak ? ' on goats taken' : ''}.`);
    else this.say('The match is shared.');
  }

  setOnline(id, online, now) {
    const s = this.idx(id);
    if (s < 0) return;
    this.players[s].online = online;
    if (this.phase === 'play' && s === this.turn) this.actAt = this.dueFor(this.players[s], now);
  }

  get deadline() { return this.finished ? null : this.actAt; }

  tick(now) {
    for (let guard = 0; guard < 400 && !this.finished; guard++) {
      const t = this.deadline;
      if (t == null || t > now) return;
      if (this.phase === 'break') { this.newGame(t); continue; }
      const p = this.players[this.turn];
      // Bots, and anyone whose time ran out, are played by the bot (a timed-out human gets the easy one).
      const lvl = p.bot || 'easy';
      const m = L.botMove(this.S, lvl, this.rand, new Set(this.seen.keys()));
      if (!p.bot) this.say(`${p.name} ran out of time, so a move was made for them.`);
      this.play(m, t);
    }
  }

  state(viewerId) {
    const me = this.idx(viewerId);
    const S = this.S;
    const th = S ? L.threats(S) : { danger: [], stuck: [] };
    return {
      phase: this.phase,
      board: this.o.board,
      cells: S ? S.cells : null,
      toPlace: S ? S.toPlace : 0,
      captured: S ? S.captured : 0,
      win: this.win,
      side: S ? S.side : 0,
      turn: this.turn,
      tigerSeat: this.tigerSeat,
      me,
      players: this.players.map((p) => ({ name: p.name, bot: p.bot, online: p.bot ? true : p.online, points: p.points, tigerTakes: p.tigerTakes })),
      gameNo: this.gameNo,
      games: this.o.games,
      history: this.history,
      moveNo: this.moveNo,
      quiet: this.quiet,
      quietLimit: QUIET_LIMIT,
      last: this.last,
      danger: this.o.hints ? th.danger : [],
      stuck: this.o.hints ? th.stuck : [],
      hints: this.o.hints,
      actAt: this.actAt,
      lastWhy: this.lastWhy || null,
      log: this.log,
      winners: this.winners,
      tiebreak: !!this.tiebreak,
      options: this.o,
    };
  }
}

module.exports = { FangFlock, OPTIONS, DEFAULTS, QUIET_LIMIT, REPEAT_LIMIT };
