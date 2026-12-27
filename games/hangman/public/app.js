'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/hangman');
  const KEY = 'hgm';

  let room = null;
  let autoRejoin = false;

  // ---------- rules ----------
  const rules = $('rules');
  $('rulesBtn').onclick = () => (rules.showModal ? rules.showModal() : rules.setAttribute('open', ''));
  $('closeRules').onclick = () => rules.close();
  rules.addEventListener('click', (e) => { if (e.target === rules) rules.close(); });

  // ---------- session ----------
  const store = {
    get() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } },
    set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} },
    clear() { try { localStorage.removeItem(KEY); } catch {} },
  };
  try { $('nameInput').value = localStorage.getItem('hub-name') || localStorage.getItem('sqh-name') || ''; } catch {}
  const urlRoom = new URLSearchParams(location.search).get('room');
  if (urlRoom) $('codeInput').value = urlRoom.toUpperCase();

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add('hidden'), 2600);
  }
  function getName() {
    const n = $('nameInput').value.trim();
    try { localStorage.setItem('hub-name', n); } catch {}
    return n;
  }
  const show = (id) => { for (const s of ['home', 'lobby', 'gameScreen']) $(s).classList.toggle('hidden', s !== id); };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- home ----------
  $('createBtn').onclick = () => {
    if (!getName()) return toast('Enter your name first');
    socket.emit('create', { name: getName() });
  };
  $('joinBtn').onclick = () => {
    const code = $('codeInput').value.trim().toUpperCase();
    if (!getName()) return toast('Enter your name first');
    if (code.length !== 4) return toast('Room codes are 4 letters');
    const s = store.get();
    socket.emit('join', { code, name: getName(), token: s && s.code === code ? s.token : undefined });
  };
  $('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('joinBtn').click(); });

  socket.on('connect', () => {
    const s = store.get();
    if (s && (!urlRoom || urlRoom.toUpperCase() === s.code)) {
      autoRejoin = true;
      socket.emit('join', { code: s.code, token: s.token, name: getName() });
    }
  });
  socket.on('joined', ({ code, token }) => {
    autoRejoin = false;
    store.set({ code, token });
    history.replaceState(null, '', `?room=${code}`);
  });
  socket.on('errorMsg', (m) => {
    if (autoRejoin) { autoRejoin = false; store.clear(); return; }
    toast(m);
  });

  function leave() {
    socket.emit('leave');
    store.clear(); room = null;
    history.replaceState(null, '', location.pathname);
    $('roomTag').classList.add('hidden');
    show('home');
  }
  $('leaveBtn').onclick = leave;
  $('leaveBtn2').onclick = leave;
  $('copyBtn').onclick = () => {
    $('shareLink').select();
    navigator.clipboard?.writeText($('shareLink').value).then(() => toast('Link copied'), () => {});
  };

  // ---------- lobby ----------
  const sendSettings = () => socket.emit('settings', { length: Number($('lenSel').value), lives: Number($('livesSel').value) });
  $('lenSel').onchange = sendSettings;
  $('livesSel').onchange = sendSettings;
  $('startBtn').onclick = () => socket.emit('start');
  $('rematchBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');
  $('resignBtn').onclick = () => {
    const b = $('resignBtn');
    if (!b.dataset.armed) {
      b.dataset.armed = '1'; b.textContent = 'Tap again to resign';
      return setTimeout(() => { delete b.dataset.armed; b.textContent = 'Resign'; }, 3000);
    }
    delete b.dataset.armed; b.textContent = 'Resign';
    socket.emit('resign');
  };
  const settingsText = (s) => `${s.length}-letter words · ${s.lives} lives`;

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => `
      <li class="${p.online ? '' : 'off'}">${esc(p.name)}${i === room.me ? ' (you)' : ''}
      <span class="tag">${p.isHost ? 'Host · ' : ''}${i < 2 ? 'Player' : 'Watching'}</span></li>`).join('');
    $('hostSettings').classList.toggle('hidden', !room.isHost);
    $('settingsInfo').classList.toggle('hidden', room.isHost);
    $('settingsInfo').textContent = settingsText(room.settings);
    $('lenSel').value = String(room.settings.length);
    $('livesSel').value = String(room.settings.lives);
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = room.people.length < 2;
    $('startBtn').textContent = room.people.length < 2 ? 'Waiting for a second player' : 'Start game';
    $('waitHost').classList.toggle('hidden', room.isHost);
    BotLobby.render(room, socket);
  }

  // ---------- drawing ----------
  const PARTS = [
    '<circle class="part" cx="80" cy="38" r="11"/>',
    '<line class="part" x1="80" y1="49" x2="80" y2="88"/>',
    '<line class="part" x1="80" y1="60" x2="64" y2="76"/>',
    '<line class="part" x1="80" y1="60" x2="96" y2="76"/>',
    '<line class="part" x1="80" y1="88" x2="66" y2="112"/>',
    '<line class="part" x1="80" y1="88" x2="94" y2="112"/>',
  ];
  function gallows(misses, lives) {
    const shown = Math.min(6, Math.ceil((misses * 6) / lives));
    const dead = misses >= lives;
    return `<line class="frame" x1="10" y1="132" x2="70" y2="132"/><line class="frame" x1="30" y1="132" x2="30" y2="8"/>
      <line class="frame" x1="30" y1="8" x2="80" y2="8"/><line class="frame" x1="80" y1="8" x2="80" y2="27"/>`
      + PARTS.slice(0, shown).join('').replaceAll('class="part"', `class="part${dead ? ' dead' : ''}"`);
  }

  // ---------- game ----------
  const g = () => room && room.game;
  const myTurn = () => g() && g().phase === 'play' && g().turn === room.seat;

  function pattern(p, over) {
    return p.pattern.map((ch, k) => `<span class="${ch ? (over && !p.guessed.includes(ch) ? 'rev' : 'found') : ''}">${ch ? ch : ''}</span>`).join('');
  }

  function fillBoard(which, i) {
    const st = g();
    const p = st.players[i];
    const opp = st.players[1 - i];
    const over = st.phase === 'over';
    const id = which === 'mine' ? 'Mine' : 'Theirs';
    const youGuess = i === room.seat;
    $(`${which === 'mine' ? 'mine' : 'theirs'}Title`).textContent = youGuess
      ? `You are guessing ${opp.name}'s word`
      : room.seat >= 0 ? `${p.name} is guessing your word${opp.myWord ? ` (${opp.myWord.toUpperCase()})` : ''}` : `${p.name} is guessing ${opp.name}'s word`;
    $(`gal${id}`).innerHTML = gallows(p.misses, st.lives);
    $(`pat${id}`).innerHTML = pattern(p, over);
    const wrong = p.wrong.map((c) => c.toUpperCase()).concat(p.wordGuesses.filter((w) => !over || w !== opp.myWord).map((w) => w.toUpperCase()));
    $(`wrong${id}`).textContent = wrong.length ? `Misses: ${wrong.join(', ')}` : 'No misses yet';
    $(`lives${id}`).textContent = `${'♥'.repeat(Math.max(0, st.lives - p.misses))}${'♡'.repeat(Math.min(st.lives, p.misses))}`;
    $(`board${id}`).classList.toggle('turn', st.phase === 'play' && st.turn === i);
  }

  function renderGame() {
    const st = g();
    const seat = room.seat;
    const playing = seat >= 0;
    const name = (i) => st.players[i].name;

    // Banner.
    const banner = $('banner');
    banner.classList.toggle('mine', !!myTurn());
    if (st.phase === 'choose') banner.textContent = `Pick a secret ${st.length}-letter word`;
    else if (st.phase === 'play') banner.textContent = myTurn() ? 'Your turn: guess a letter' : `${name(st.turn)}'s turn`;
    else {
      const w = st.winner;
      const who = w === seat ? 'You win' : `${name(w)} wins`;
      const why = { solved: `by solving ${name(1 - w)}'s word`, hanged: `: ${name(1 - w)} ran out of lives`, resign: 'by resignation' }[st.reason];
      banner.textContent = `${who} ${why}!`.replace(' :', ':');
    }

    // Choosing words.
    $('chooseBox').classList.toggle('hidden', st.phase !== 'choose');
    if (st.phase === 'choose') {
      const me = playing ? st.players[seat] : null;
      const opp = playing ? st.players[1 - seat] : null;
      $('chooseHint').textContent = `It must be a real English word with exactly ${st.length} letters. Your opponent will try to guess it.`;
      const locked = me && me.myWord;
      $('wordInput').closest('.row').classList.toggle('hidden', !playing || !!locked);
      $('wordInput').maxLength = st.length;
      $('wordCount').classList.toggle('hidden', !playing || !!locked);
      $('lockedBox').classList.toggle('hidden', !locked);
      if (locked) $('lockedWord').textContent = me.myWord;
      $('oppReady').textContent = playing
        ? (opp.ready ? `${opp.name} has picked a word.` : `${opp.name} is picking a word…`)
        : `${st.players.filter((p) => p.ready).length} of 2 players have picked a word.`;
      $('chooseTitle').textContent = playing ? 'Pick your secret word' : 'Players are picking their words';
      updateCount();
    }

    // Boards.
    $('boards').classList.toggle('hidden', st.phase === 'choose');
    if (st.phase !== 'choose') {
      const mine = playing ? seat : 0;
      fillBoard('mine', mine);
      fillBoard('theirs', 1 - mine);
    }

    // Keyboard.
    const showKeys = st.phase === 'play' && playing;
    $('guessBox').classList.toggle('hidden', !showKeys);
    if (showKeys) {
      const me = st.players[seat];
      const target = st.players[seat].pattern;
      $('keys').innerHTML = 'abcdefghijklmnopqrstuvwxyz'.split('').map((ch) => {
        const tried = me.guessed.includes(ch);
        const cls = tried ? (target.includes(ch) ? 'hit' : 'miss') : '';
        return `<button data-k="${ch}" class="${cls}" ${tried || !myTurn() ? 'disabled' : ''}>${ch}</button>`;
      }).join('');
      $('wordGuess').disabled = !myTurn(); $('wordGuessBtn').disabled = !myTurn();
      $('wordGuess').maxLength = st.length;
    }

    const over = st.phase === 'over';
    $('resignBtn').classList.toggle('hidden', over || !playing);
    $('rematchBtn').classList.toggle('hidden', !over || !room.isHost);
    $('toLobbyBtn').classList.toggle('hidden', !over || !room.isHost);
    $('rematchWait').classList.toggle('hidden', !over || room.isHost);
    $('score').textContent = `${settingsText(room.settings)} · Wins: ${name(0)} ${room.wins[0]}, ${name(1)} ${room.wins[1]}`;
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<li>${esc(l)}</li>`).join('');
    const watching = room.people.filter((_, i) => i >= 2);
    $('watchers').classList.toggle('hidden', !watching.length);
    $('watchers').textContent = `Watching: ${watching.map((p) => p.name).join(', ')}`;
  }

  socket.on('room', (r) => {
    const wasPhase = room && room.game ? room.game.phase : null;
    room = r;
    $('roomTag').textContent = `Room ${r.code}`;
    $('roomTag').classList.remove('hidden');
    if (!r.game) { show('lobby'); renderLobby(); return; }
    if (wasPhase !== 'choose' && r.game.phase === 'choose') $('wordInput').value = '';
    show('gameScreen');
    renderGame();
  });

  // ---------- actions ----------
  function updateCount() {
    const st = g();
    if (!st) return;
    const v = $('wordInput').value.replace(/[^a-z]/gi, '');
    if (v !== $('wordInput').value) $('wordInput').value = v;
    $('wordCount').textContent = `${v.length} of ${st.length} letters`;
    $('lockBtn').disabled = v.length !== st.length;
  }
  $('wordInput').addEventListener('input', updateCount);
  $('wordInput').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !$('lockBtn').disabled) $('lockBtn').click(); });
  $('lockBtn').onclick = () => socket.emit('setWord', { word: $('wordInput').value });
  $('changeWordBtn').onclick = () => socket.emit('clearWord');
  $('keys').addEventListener('click', (e) => {
    const k = e.target.closest('button[data-k]');
    if (k && !k.disabled) socket.emit('guess', { guess: k.dataset.k });
  });
  $('wordGuessBtn').onclick = () => {
    const v = $('wordGuess').value.trim();
    if (!v) return;
    socket.emit('guess', { guess: v });
    $('wordGuess').value = '';
  };
  $('wordGuess').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.stopPropagation(); $('wordGuessBtn').click(); } });
  document.addEventListener('keydown', (e) => {
    if (!myTurn() || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[a-z]$/i.test(e.key)) {
      const me = g().players[room.seat];
      if (!me.guessed.includes(e.key.toLowerCase())) socket.emit('guess', { guess: e.key.toLowerCase() });
    }
  });
})();
