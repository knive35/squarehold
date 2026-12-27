'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/fivefold');
  const KEY = 'ffd';
  let room = null;
  let offset = 0;
  let autoRejoin = false;
  let sel = null;         // selected card in hand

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



  // ---------- art ----------
  const SUIT = { S: '♠', H: '♥', D: '♦', C: '♣' };
  const RED = { H: true, D: true };
  const TEAM = [
    { name: 'Ember', a: '#ff9a6b', b: '#e4572e', d: '#8f2a0f', icon: 'M0,-.2 C.1,-.08 .14,0 .1,.08 C.07,.14 -.07,.14 -.1,.08 C-.13,0 -.06,-.04 -.03,-.1 C-.02,-.04 .02,-.02 .03,-.05 C.04,-.1 .02,-.15 0,-.2 Z' },
    { name: 'Tide', a: '#7fb8ff', b: '#2d7dd2', d: '#123f73', icon: 'M-.17,.03 Q-.11,-.07 -.04,.03 T.09,.03 T.2,.03 M-.17,.11 Q-.11,.01 -.04,.11 T.09,.11 T.2,.11' },
    { name: 'Grove', a: '#8be3a9', b: '#3bb273', d: '#17603a', icon: 'M0,.17 C-.16,.06 -.14,-.12 0,-.18 C.14,-.12 .16,.06 0,.17 Z M0,.17 L0,-.12' },
  ];
  const isWild = (c) => c === 'JD' || c === 'JC';
  const isCut = (c) => c === 'JS' || c === 'JH';
  const rank = (c) => c.slice(0, -1), suit = (c) => c.slice(-1);
  const defs = `<defs>
    ${TEAM.map((t, i) => `<radialGradient id="chip${i}" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="${t.a}"/><stop offset=".6" stop-color="${t.b}"/><stop offset="1" stop-color="${t.d}"/></radialGradient>`).join('')}
    <linearGradient id="card" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffdf6"/><stop offset="1" stop-color="#efe6d2"/></linearGradient>
    <radialGradient id="felt" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#1f6b4f"/><stop offset="1" stop-color="#0f3f2e"/></radialGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#c8961e"/></linearGradient>
  </defs>`;
  function chip(t, locked) {
    const T = TEAM[t];
    return `<circle r=".33" fill="#0005" cy=".04"/><circle r=".33" fill="url(#chip${t})" stroke="${locked ? 'url(#gold)' : '#fff'}" stroke-width="${locked ? 0.08 : 0.04}"/>
      <circle r=".24" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width=".025" stroke-dasharray=".05 .04"/>
      <path d="${T.icon}" fill="${t === 1 ? 'none' : '#fff'}" stroke="#fff" stroke-width="${t === 1 ? 0.04 : 0.02}" stroke-linecap="round" opacity=".9"/>`;
  }
  // A board space with its card face.
  function space(card, i) {
    const x = i % 10, y = Math.floor(i / 10);
    let h = `<g transform="translate(${x} ${y})">`;
    if (!card) {
      h += `<rect x=".05" y=".05" width=".9" height=".9" rx=".1" fill="url(#gold)"/><path transform="translate(.5 .45) scale(.9)" d="M0,-.26 L.07,-.08 L.26,-.08 L.11,.04 L.16,.23 L0,.12 L-.16,.23 L-.11,.04 L-.26,-.08 L-.07,-.08 Z" fill="#fff8e1" stroke="#a87a12" stroke-width=".02"/><text x=".5" y=".83" class="free">FREE</text>`;
    } else {
      const col = RED[suit(card)] ? '#c8312b' : '#1d2430';
      h += `<rect x=".05" y=".05" width=".9" height=".9" rx=".1" fill="url(#card)" stroke="#c9bb98" stroke-width=".02"/>
        <text x=".14" y=".3" class="rk" fill="${col}">${rank(card)}</text>
        <text x=".6" y=".72" class="st" fill="${col}">${SUIT[suit(card)]}</text>`;
    }
    return `${h}</g>`;
  }
  function cardFace(c) {
    if (isWild(c)) return `<div class="cf jack wild"><span class="corner">J${SUIT[suit(c)]}</span><b>✦</b><span class="tag">WILD</span><small>place anywhere</small></div>`;
    if (isCut(c)) return `<div class="cf jack cut"><span class="corner">J${SUIT[suit(c)]}</span><b>✂</b><span class="tag">CUT</span><small>remove a chip</small></div>`;
    return `<div class="cf ${RED[suit(c)] ? 'red' : ''}"><span class="corner">${rank(c)}${SUIT[suit(c)]}</span><b>${SUIT[suit(c)]}</b><span class="big">${rank(c)}</span></div>`;
  }

  // ---------- lobby ----------
  const parseOpt = (v) => (/^\d+$/.test(v) ? Number(v) : v);
  for (const s of document.querySelectorAll('#hostSettings select')) s.onchange = () => socket.emit('settings', { [s.dataset.opt]: parseOpt(s.value) });
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');
  const teamCount = (n, pick) => (pick === 2 || pick === 3 ? Math.min(pick, n) : n === 3 || n === 9 ? 3 : 2);
  const handSize = (n) => (n <= 2 ? 7 : n <= 4 ? 6 : n <= 6 ? 5 : n <= 9 ? 4 : 3);

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    const s = room.settings;
    const online = room.people.filter((p) => p.online);
    const n = Math.min(12, online.length);
    const tc = teamCount(n, s.teams);
    let seat = 0;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => {
      const playing = p.online && seat < 12;
      const t = playing ? seat++ % tc : -1;
      return `<li class="${p.online ? '' : 'off'}">${t >= 0 ? `<span class="tok" style="background:${TEAM[t].b}"></span>` : ''}${esc(p.name)}${i === room.me ? ' (you)' : ''}<span class="tag">${p.isHost ? 'Host · ' : ''}${t >= 0 ? TEAM[t].name : 'Watching'}</span></li>`;
    }).join('');
    for (const sel2 of document.querySelectorAll('#hostSettings select')) { sel2.value = String(s[sel2.dataset.opt]); sel2.disabled = !room.isHost; }
    const need = s.lines === 'auto' ? (tc === 3 ? 1 : 2) : s.lines;
    $('castBox').innerHTML = n < 2 ? 'Need at least 2 players.'
      : `${n} players in <b>${tc} teams</b> (${TEAM.slice(0, tc).map((t) => t.name).join(', ')}), ${handSize(n)} cards each. First team to <b>${need} line${need > 1 ? 's' : ''} of ${s.lineLen}</b> wins.${n % tc ? ' Teams are uneven.' : ''}`;
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = online.length < 2;
    $('startBtn').textContent = online.length < 2 ? 'Waiting for a second player' : 'Deal the cards';
    $('waitHost').classList.toggle('hidden', room.isHost);
    BotLobby.render(room, socket);
  }

  // ---------- game ----------
  const g = () => room && room.game;
  const myTurn = () => g() && g().phase === 'play' && room.seat >= 0 && g().turn === room.seat;
  const myTeam = () => (room.seat >= 0 ? g().players[room.seat].team : -1);
  function targets(card) {
    const st = g(), team = myTeam();
    if (isWild(card)) return st.board.map((c, i) => (c && st.chips[i] === null ? i : -1)).filter((i) => i >= 0);
    if (isCut(card)) return st.chips.map((t, i) => (t !== null && t !== team && !st.locked[i] ? i : -1)).filter((i) => i >= 0);
    return st.board.map((c, i) => (c === card && st.chips[i] === null ? i : -1)).filter((i) => i >= 0);
  }

  function renderBoard() {
    const st = g();
    const can = sel && myTurn() ? new Set(targets(sel)) : new Set();
    let h = defs + `<rect x="-.35" y="-.35" width="10.7" height="10.7" rx=".35" fill="#6b4423"/><rect x="-.2" y="-.2" width="10.4" height="10.4" rx=".25" fill="url(#felt)"/>`;
    st.board.forEach((c, i) => { h += space(c, i); });
    // Completed lines.
    st.lines.forEach((ls, t) => ls.forEach((ln) => {
      const a = ln[0], b = ln[ln.length - 1];
      h += `<line x1="${(a % 10) + 0.5}" y1="${Math.floor(a / 10) + 0.5}" x2="${(b % 10) + 0.5}" y2="${Math.floor(b / 10) + 0.5}" stroke="${TEAM[t].b}" stroke-width=".22" stroke-linecap="round" opacity=".55"/>`;
    }));
    st.chips.forEach((t, i) => {
      if (t === null) return;
      h += `<g transform="translate(${(i % 10) + 0.5} ${Math.floor(i / 10) + 0.5})" pointer-events="none">${chip(t, st.locked[i])}</g>`;
    });
    const lm = st.lastMove;
    if (lm) h += `<rect x="${(lm.cell % 10) + 0.03}" y="${Math.floor(lm.cell / 10) + 0.03}" width=".94" height=".94" rx=".12" fill="none" stroke="#fff" stroke-width=".06" stroke-dasharray="${lm.removed !== undefined ? '.1 .08' : 'none'}"/>`;
    for (const i of can) h += `<rect class="can${isCut(sel) ? ' cut' : ''}" data-cell="${i}" x="${(i % 10) + 0.05}" y="${Math.floor(i / 10) + 0.05}" width=".9" height=".9" rx=".1"/>`;
    $('board').setAttribute('viewBox', '-.4 -.4 10.8 10.8');
    $('board').innerHTML = h;
  }
  $('board').addEventListener('click', (e) => {
    const r = e.target.closest('.can');
    if (!r || !sel) return;
    socket.emit('play', { card: sel, cell: Number(r.dataset.cell) });
  });

  function renderHand() {
    const st = g();
    $('handBox').classList.toggle('hidden', !st.hand);
    if (!st.hand) return;
    if (sel && !st.hand.includes(sel)) sel = null;
    $('hand').innerHTML = st.hand.map((c, k) => `<button class="hc${sel === c ? ' on' : ''}${st.dead.includes(c) ? ' dead' : ''}" data-card="${c}" data-k="${k}">${cardFace(c)}${st.dead.includes(c) ? '<span class="deadtag">dead</span>' : ''}</button>`).join('');
    const dead = sel && st.dead.includes(sel);
    $('tradeBtn').classList.toggle('hidden', !(dead && myTurn() && !st.traded));
    let hint = '';
    if (!myTurn()) hint = 'Wait for your turn. You can pick a card to see where it fits.';
    else if (!sel) hint = 'Pick a card, then a glowing space.';
    else if (dead) hint = 'Both spaces for this card are taken. Swap it for a new card.';
    else if (isWild(sel)) hint = 'Wild: place a chip on any open space.';
    else if (isCut(sel)) hint = 'Cut: remove an opposing chip that isn\'t in a finished line.';
    else hint = 'Tap a glowing space to place your chip.';
    $('handHint').textContent = hint;
  }
  $('hand').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-card]');
    if (!b) return;
    sel = sel === b.dataset.card ? null : b.dataset.card;
    renderBoard(); renderHand();
  });
  $('tradeBtn').onclick = () => { if (sel) socket.emit('trade', { card: sel }); };

  function renderTeams() {
    const st = g();
    $('teams').innerHTML = st.teamNames.map((name, t) => `
      <div class="team" style="--c:${TEAM[t].b}">
        <div class="row between"><b><span class="tok" style="background:${TEAM[t].b}"></span>${name}</b><span class="lines">${'●'.repeat(st.lines[t].length)}${'○'.repeat(Math.max(0, st.need - st.lines[t].length))}</span></div>
        <ul>${st.players.map((p, i) => (p.team === t ? `<li class="${st.turn === i && st.phase === 'play' ? 'turn' : ''}">${esc(p.name)}${i === room.seat ? ' (you)' : ''}<span class="muted small">${p.cards} cards</span></li>` : '')).join('')}</ul>
      </div>`).join('');
  }

  function renderGame() {
    const st = g();
    const who = st.players[st.turn];
    let txt;
    if (st.phase === 'over') txt = st.winner < 0 ? 'A draw' : `Team ${st.teamNames[st.winner]} wins!`;
    else if (myTurn()) txt = 'Your turn: play a card';
    else txt = `${who.name} (${st.teamNames[who.team]}) is playing`;
    $('banner').textContent = txt;
    $('banner').className = `banner${myTurn() ? ' mine' : ''}`;
    $('banner').style.setProperty('--c', TEAM[st.phase === 'over' && st.winner >= 0 ? st.winner : who.team].b);
    renderBoard();
    renderHand();
    renderTeams();
    $('deckTxt').textContent = `${st.deckLeft} cards in the deck`;
    $('discard').innerHTML = st.discardTop ? cardFace(st.discardTop) : '';
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<li>${esc(l)}</li>`).join('');
    const over = st.phase === 'over';
    $('overBox').classList.toggle('hidden', !over);
    if (over) {
      $('winner').textContent = st.winner >= 0 && st.winner === myTeam() ? 'Your team wins!' : txt;
      $('againBtn').classList.toggle('hidden', !room.isHost);
      $('toLobbyBtn').classList.toggle('hidden', !room.isHost);
      $('againWait').classList.toggle('hidden', room.isHost);
    }
  }

  socket.on('room', (r) => {
    offset = r.now - Date.now();
    room = r;
    $('roomTag').textContent = `Room ${r.code}`;
    $('roomTag').classList.remove('hidden');
    if (!r.game) { show('lobby'); renderLobby(); return; }
    show('gameScreen');
    renderGame();
  });

  (function loop() {
    const st = g();
    let frac = 0;
    if (st && st.phase === 'play' && st.deadline) frac = Math.max(0, Math.min(1, (st.deadline - (Date.now() + offset)) / st.turnMs));
    $('timerBar').style.width = `${frac * 100}%`;
    requestAnimationFrame(loop);
  })();
})();
