'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/morris');
  const KEY = 'mrs';

  let room = null;
  let selected = null;   // piece picked to move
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
  $('flySel').onchange = () => socket.emit('settings', { flying: $('flySel').value === '1' });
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

  const settingsText = (s) => (s.flying ? 'Flying at three pieces' : 'No flying');

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => `
      <li class="${p.online ? '' : 'off'}"><span class="dot n"></span>${esc(p.name)}${i === room.me ? ' (you)' : ''}
      <span class="tag">${p.isHost ? 'Host · ' : ''}${i < 2 ? 'Player' : 'Watching'}</span></li>`).join('');
    $('hostSettings').classList.toggle('hidden', !room.isHost);
    $('settingsInfo').classList.toggle('hidden', room.isHost);
    $('settingsInfo').textContent = settingsText(room.settings);
    $('flySel').value = room.settings.flying ? '1' : '0';
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = room.people.length < 2;
    $('startBtn').textContent = room.people.length < 2 ? 'Waiting for a second player' : 'Start game';
    $('waitHost').classList.toggle('hidden', room.isHost);
    BotLobby.render(room, socket);
  }

  // ---------- board geometry (same numbering as the server) ----------
  const COORDS = [
    [0, 0], [3, 0], [6, 0], [1, 1], [3, 1], [5, 1], [2, 2], [3, 2], [4, 2],
    [0, 3], [1, 3], [2, 3], [4, 3], [5, 3], [6, 3], [2, 4], [3, 4], [4, 4],
    [1, 5], [3, 5], [5, 5], [0, 6], [3, 6], [6, 6],
  ];
  const MILLS = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], [9, 10, 11], [12, 13, 14], [15, 16, 17], [18, 19, 20], [21, 22, 23],
    [0, 9, 21], [3, 10, 18], [6, 11, 15], [1, 4, 7], [16, 19, 22], [8, 12, 17], [5, 13, 20], [2, 14, 23],
  ];
  const COLOR = ['Light', 'Dark'];

  // ---------- game ----------
  const myColor = () => (room && room.colors ? room.colors.indexOf(room.me) : -1);
  const myTurn = () => room && room.game && !room.game.finished && myColor() === room.game.turn;

  function prompt(g) {
    const p = g.turn;
    if (g.mustRemove) return 'Mill! Tap one of your opponent\'s pieces to remove it.';
    if (g.toPlace[p] > 0) return `Place a piece (${g.toPlace[p]} left in hand)`;
    if (g.flying[p]) return 'Three pieces left: move a piece to any empty point';
    return selected === null ? 'Tap one of your pieces to move it' : 'Tap a highlighted point to move there';
  }

  function renderGame() {
    const g = room.game;
    $('seats').innerHTML = [0, 1].map((col) => {
      const seat = room.colors[col];
      const p = room.people[seat];
      const hand = Array.from({ length: g.toPlace[col] }, () => `<i class="dot p${col}"></i>`).join('');
      return `<li class="${!g.finished && g.turn === col ? 'turn' : ''} ${p && p.online ? '' : 'off'}">
        <span class="dot p${col}"></span>
        <span>${esc(p ? p.name : '?')}${seat === room.me ? ' (you)' : ''}
          <span class="stats">${COLOR[col]} · ${g.onBoard[col]} on board · took ${g.captured[col]}</span>
          ${hand ? `<span class="hand">${hand}</span>` : ''}</span>
        <span class="wins" title="Wins">${room.wins[seat] ?? 0}</span></li>`;
    }).join('');
    const moving = g.toPlace[0] === 0 && g.toPlace[1] === 0;
    $('quiet').textContent = moving && !g.finished ? `${50 - g.quiet} moves without a capture until a draw` : settingsText(room.settings);
    const watching = room.people.filter((_, i) => i >= 2);
    $('watchers').classList.toggle('hidden', !watching.length);
    $('watchers').textContent = watching.length ? `Watching: ${watching.map((p) => p.name).join(', ')}` : '';
    $('resignBtn').classList.toggle('hidden', g.finished || myColor() < 0);
    $('rematchBtn').classList.toggle('hidden', !g.finished || !room.isHost);
    $('toLobbyBtn').classList.toggle('hidden', !g.finished || !room.isHost);
    $('rematchWait').classList.toggle('hidden', !g.finished || room.isHost);

    const banner = $('banner');
    banner.classList.toggle('mine', !!myTurn());
    if (g.finished) {
      if (g.winner === null) banner.textContent = 'Draw: 50 moves without a capture.';
      else {
        const w = room.people[room.colors[g.winner]];
        const who = room.colors[g.winner] === room.me ? 'You win' : `${w ? w.name : '?'} wins`;
        const why = { pieces: 'the other side is down to two pieces', blocked: 'the other side has no legal move', resign: 'by resignation' }[g.reason];
        banner.textContent = `${who}${g.reason === 'resign' ? ` ${why}` : `: ${why}`}!`;
      }
    } else if (myTurn()) {
      banner.textContent = prompt(g);
    } else {
      const p = room.people[room.colors[g.turn]];
      banner.textContent = `${p ? p.name : '?'} (${COLOR[g.turn].toLowerCase()}) ${g.mustRemove ? 'made a mill and is removing a piece' : 'is thinking'}…`;
    }
    draw();
  }

  socket.on('room', (r) => {
    room = r;
    $('roomTag').textContent = `Room ${r.code}`;
    $('roomTag').classList.remove('hidden');
    if (!r.game) { show('lobby'); renderLobby(); return; }
    if (!myTurn() || r.game.mustRemove || r.game.board[selected] !== myColor()) selected = null;
    show('gameScreen');
    renderGame();
  });

  function draw() {
    const g = room.game;
    const mine = myTurn();
    const targets = new Set();
    if (mine && !g.mustRemove) {
      for (const [from, to] of g.moves) if (from === null || from === selected) targets.add(to);
    }
    let h = '';
    for (const m of MILLS) {
      const [a, , c] = m.map((i) => COORDS[i]);
      h += `<line class="ln" x1="${a[0]}" y1="${a[1]}" x2="${c[0]}" y2="${c[1]}"/>`;
    }
    for (const m of g.mills) {
      const [a, , c] = m.map((i) => COORDS[i]);
      h += `<line class="mill" x1="${a[0]}" y1="${a[1]}" x2="${c[0]}" y2="${c[1]}"/>`;
    }
    COORDS.forEach(([x, y], i) => {
      const v = g.board[i];
      if (v === -1) {
        h += `<circle class="pt" cx="${x}" cy="${y}" r=".12"/>`;
        if (targets.has(i)) h += `<circle class="target" cx="${x}" cy="${y}" r=".2"/>`;
      } else {
        h += `<circle class="pc p${v}" cx="${x}" cy="${y}" r=".36"/>`;
        if (i === selected) h += `<circle class="ring sel" cx="${x}" cy="${y}" r=".46"/>`;
        else if (mine && g.mustRemove && g.removable.includes(i)) h += `<circle class="ring take" cx="${x}" cy="${y}" r=".46"/>`;
        else if (g.last && g.last.to === i) h += `<circle class="ring last" cx="${x}" cy="${y}" r=".44"/>`;
      }
      h += `<circle class="hit" data-i="${i}" cx="${x}" cy="${y}" r=".5"/>`;
    });
    if (g.last && g.last.removed != null && g.board[g.last.removed] === -1) {
      const [x, y] = COORDS[g.last.removed];
      h += `<g stroke="#e0453a" stroke-width=".06" opacity=".7"><line x1="${x - .18}" y1="${y - .18}" x2="${x + .18}" y2="${y + .18}"/><line x1="${x + .18}" y1="${y - .18}" x2="${x - .18}" y2="${y + .18}"/></g>`;
    }
    $('board').innerHTML = h;
  }

  $('board').addEventListener('click', (e) => {
    const t = e.target.closest('.hit');
    if (!t || !myTurn()) return;
    const i = Number(t.dataset.i);
    const g = room.game;
    const me = myColor();
    if (g.mustRemove) {
      if (g.removable.includes(i)) socket.emit('remove', { i });
      else if (g.board[i] === 1 - me) toast('That piece is in a mill. Pick one that isn\'t.');
      return;
    }
    if (g.toPlace[me] > 0) {
      if (g.board[i] === -1) socket.emit('play', { from: null, to: i });
      return;
    }
    if (g.board[i] === me) { selected = selected === i ? null : i; renderGame(); return; }
    if (g.board[i] === -1 && selected !== null) {
      if (g.moves.some(([f, to]) => f === selected && to === i)) socket.emit('play', { from: selected, to: i });
      else toast('Pieces slide to a neighbouring empty point');
    }
  });
})();
