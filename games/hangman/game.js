'use strict';
// Hangman Duel: both players pick a secret word of the same length, then take
// turns guessing letters of each other's word.

class HangmanDuel {
  // isWord: dictionary check, injected so tests can use a tiny list.
  constructor(players, { length = 5, lives = 6, first = 0, isWord }) {
    if (players.length !== 2) throw new Error('Hangman Duel needs exactly 2 players');
    this.players = players.map((p) => ({ id: p.id, name: p.name, word: null, guessed: [], misses: 0, wordGuesses: [] }));
    this.length = length;
    this.lives = lives;
    this.isWord = isWord;
    this.phase = 'choose';
    this.turn = first;
    this.winner = null;
    this.reason = null;
    this.log = [];
  }

  idx(id) { return this.players.findIndex((p) => p.id === id); }
  get finished() { return this.phase === 'over'; }
  say(s) { this.log.push(s); this.log = this.log.slice(-12); }

  setWord(id, raw) {
    if (this.phase !== 'choose') return 'Words are already locked in';
    const i = this.idx(id);
    if (i < 0) return 'You are not playing';
    const w = String(raw || '').trim().toLowerCase();
    if (!/^[a-z]+$/.test(w)) return 'Use letters A to Z only';
    if (w.length !== this.length) return `The word must have ${this.length} letters`;
    if (!this.isWord(w)) return `"${w.toUpperCase()}" isn't in the English dictionary`;
    this.players[i].word = w;
    if (this.players.every((p) => p.word)) { this.phase = 'play'; this.say('Both words are locked in. Start guessing!'); }
    return null;
  }

  clearWord(id) {
    if (this.phase !== 'choose') return 'Words are already locked in';
    const i = this.idx(id);
    if (i < 0) return 'You are not playing';
    this.players[i].word = null;
    return null;
  }

  // Player i guesses a letter (or a whole word) of the opponent's word.
  guess(id, raw) {
    if (this.phase !== 'play') return 'Not guessing yet';
    const i = this.idx(id);
    if (i !== this.turn) return 'Not your turn';
    const me = this.players[i], target = this.players[1 - i].word;
    const g = String(raw || '').trim().toLowerCase();
    if (!/^[a-z]+$/.test(g)) return 'Guess a letter A to Z';
    if (g.length === 1) {
      if (me.guessed.includes(g)) return `You already tried ${g.toUpperCase()}`;
      me.guessed.push(g);
      const hits = [...target].filter((ch) => ch === g).length;
      if (hits) this.say(`${me.name} guessed ${g.toUpperCase()}: ${hits} in the word`);
      else { me.misses++; this.say(`${me.name} guessed ${g.toUpperCase()}: not there`); }
    } else {
      if (g.length !== this.length) return `Word guesses must have ${this.length} letters`;
      if (me.wordGuesses.includes(g)) return 'You already tried that word';
      me.wordGuesses.push(g);
      if (g === target) {
        for (const ch of g) if (!me.guessed.includes(ch)) me.guessed.push(ch);
        this.say(`${me.name} guessed the word ${g.toUpperCase()}!`);
      } else { me.misses++; this.say(`${me.name} guessed ${g.toUpperCase()}: wrong word`); }
    }
    if (this.solved(i)) return this.end(i, 'solved');
    if (me.misses >= this.lives) return this.end(1 - i, 'hanged');
    this.turn = 1 - i;
    return null;
  }

  solved(i) { const t = this.players[1 - i].word; return [...t].every((ch) => this.players[i].guessed.includes(ch)); }

  end(winner, reason) { this.phase = 'over'; this.winner = winner; this.reason = reason; this.turn = -1; return null; }

  resign(id) {
    if (this.phase === 'over') return 'The game is over';
    const i = this.idx(id);
    if (i < 0) return 'You are not playing';
    this.end(1 - i, 'resign');
    return null;
  }

  // viewer: seat index or -1. Each board shows a player's progress on the opponent's word.
  state(viewer) {
    const over = this.phase === 'over';
    return {
      phase: this.phase,
      length: this.length,
      lives: this.lives,
      turn: this.turn,
      winner: this.winner,
      reason: this.reason,
      log: this.log,
      players: this.players.map((p, i) => {
        const target = this.players[1 - i].word;
        return {
          name: p.name,
          ready: !!p.word,
          myWord: i === viewer || over ? p.word : null,
          // Progress of player i on the opponent's word.
          pattern: target ? [...target].map((ch) => (p.guessed.includes(ch) || over ? ch : null)) : Array(this.length).fill(null),
          guessed: p.guessed,
          wrong: target ? p.guessed.filter((ch) => !target.includes(ch)) : [],
          wordGuesses: p.wordGuesses,
          misses: p.misses,
        };
      }),
    };
  }
}

module.exports = { HangmanDuel };
