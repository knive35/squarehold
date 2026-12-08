'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/ninegrid');
  const KEY = 'ngd';
  let room = null;
  let offset = 0;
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
  const SIDE = [
    { name: 'Sun', c: '#f2a516', d: '#b8640a' },
    { name: 'Moon', c: '#5b6ee1', d: '#2a3394' },
  ];
  const MODES = {
    nested: { name: 'Nine boards', text: 'Nine small boards in a big one. Your space sends your rival.' },
    fading: { name: 'Fading', text: 'Keep only 3 marks. Your oldest fades away.' },
    wide: { name: 'Wide', text: 'A bigger board, 4 in a row wins.' },
    classic: { name: 'Classic', text: 'The plain 3 × 3 game.' },
  };
  const defs = `<defs>
    <radialGradient id="sunG" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#fff2b0"/><stop offset=".55" stop-color="#f7b928"/><stop offset="1" stop-color="#d7790c"/></radialGradient>
    <radialGradient id="moonG" cx="35%" cy="35%" r="75%"><stop offset="0" stop-color="#c9d2ff"/><stop offset=".5" stop-color="#6f80ec"/><stop offset="1" stop-color="#2a3394"/></radialGradient>
    <mask id="cres" maskContentUnits="userSpaceOnUse"><rect x="-1" y="-1" width="2" height="2" fill="#000"/><circle r=".32" fill="#fff"/><circle cx=".16" cy="-.1" r=".27" fill="#000"/></mask>
    <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b2446"/><stop offset=".6" stop-color="#2a2150"/><stop offset="1" stop-color="#4a2a4f"/></linearGradient>
    <linearGradient id="tile" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbf6e9"/><stop offset="1" stop-color="#eadfc6"/></linearGradient>
  </defs>`;
  const rays = [...Array(8)].map((_, i) => { const a = (i * Math.PI) / 4; return `M${(0.24 * Math.cos(a)).toFixed(3)},${(0.24 * Math.sin(a)).toFixed(3)} L${(0.36 * Math.cos(a)).toFixed(3)},${(0.36 * Math.sin(a)).toFixed(3)}`; }).join(' ');
  function mark(side, x, y, k = 1, extra = '') {
    const tr = `transform="translate(${x} ${y}) scale(${k})"`;
    if (side === 0) return `<g ${tr} ${extra}><path d="${rays}" stroke="#e08d0e" stroke-width=".07" stroke-linecap="round"/><circle r=".2" fill="url(#sunG)" stroke="#c8700a" stroke-width=".025"/><circle cx="-.06" cy="-.07" r=".05" fill="#fff" opacity=".6"/></g>`;
    return `<g ${tr} ${extra}><circle r=".32" fill="url(#moonG)" mask="url(#cres)"/><circle cx="-.14" cy=".06" r=".03" fill="#e6ebff" opacity=".7"/><circle cx="-.08" cy=".18" r=".02" fill="#e6ebff" opacity=".6"/></g>`;
  }
  // Give every svg its own gradient ids: ids inside a hidden screen stop rendering for everyone else.
  let uid = 0;
  const uniq = (svg, p) => svg.replace(/id="/g, `id="${p}`).replace(/url\(#/g, `url(#${p}`);
  const icon = (side, px = 26) => `<svg viewBox="-.5 -.5 1 1" width="${px}" height="${px}">${uniq(defs + mark(side, 0, 0), `ic${uid++}`)}</svg>`;

  // Geometry: where cell i sits.
  const GAP = 0.32;
  function geo(st) {
    if (st.opts.mode === 'nested') {
      return {
        nested: true, span: 9 + 2 * GAP,
        pos: (i) => { const b = Math.floor(i / 9), c = i % 9; return [(b % 3) * (3 + GAP) + (c % 3), Math.floor(b / 3) * (3 + GAP) + Math.floor(c / 3)]; },
        bpos: (b) => [(b % 3) * (3 + GAP), Math.floor(b / 3) * (3 + GAP)],
      };
    }
    const s = st.size;
    return { nested: false, span: s, pos: (i) => [i % s, Math.floor(i / s)] };
  }
  const stars = (span) => {
    let h = '', a = 7;
    for (let i = 0; i < 26; i++) { a = (a * 9301 + 49297) % 233280; const x = (a / 233280) * (span + 1) - 0.5; a = (a * 9301 + 49297) % 233280; const y = (a / 233280) * (span + 1) - 0.5; h += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${(0.015 + (i % 3) * 0.01).toFixed(3)}" fill="#fff" opacity=".55"/>`; }
    return h;
  };

  // Draws a board for a state (real or preview). canPlay = set of clickable cells.
  function drawBoard(st, canPlay) {
    const G = geo(st), span = G.span, pad = 0.45;
    let h = defs + `<rect x="${-pad}" y="${-pad}" width="${span + 2 * pad}" height="${span + 2 * pad}" rx=".4" fill="url(#sky)"/>` + stars(span);
    const active = st.phase === 'play' ? st.turn : null;
    if (G.nested) {
      const open = new Set(st.legal.map((c) => Math.floor(c / 9)));
      for (let b = 0; b < 9; b++) {
        const [bx, by] = G.bpos(b);
        const glow = active !== null && open.has(b);
        h += `<rect x="${bx - 0.08}" y="${by - 0.08}" width="3.16" height="3.16" rx=".22" fill="url(#tile)" stroke="${glow ? SIDE[active].c : '#00000030'}" stroke-width="${glow ? 0.1 : 0.03}" class="${glow ? 'glowb' : ''}"/>`;
        h += `<path d="M${bx + 1},${by + 0.15} V${by + 2.85} M${bx + 2},${by + 0.15} V${by + 2.85} M${bx + 0.15},${by + 1} H${bx + 2.85} M${bx + 0.15},${by + 2} H${bx + 2.85}" stroke="#b9a984" stroke-width=".035" stroke-linecap="round"/>`;
      }
    } else {
      const s = st.size;
      h += `<rect x="-.08" y="-.08" width="${s + 0.16}" height="${s + 0.16}" rx=".22" fill="url(#tile)"/>`;
      let p = '';
      for (let k = 1; k < s; k++) p += `M${k},.12 V${s - 0.12} M.12,${k} H${s - 0.12} `;
      h += `<path d="${p}" stroke="#b9a984" stroke-width=".035" stroke-linecap="round"/>`;
    }
    // Clickable highlights.
    for (const i of canPlay) { const [x, y] = G.pos(i); h += `<rect class="can" data-cell="${i}" x="${x + 0.06}" y="${y + 0.06}" width=".88" height=".88" rx=".14"/>`; }
    // Marks.
    const fadeSet = new Set((st.fading || []).filter((v, side) => v !== null && st.phase === 'play' && side === st.turn));
    st.cells.forEach((v, i) => {
      if (v === null) return;
      const [x, y] = G.pos(i);
      const dim = G.nested && st.small[Math.floor(i / 9)] !== null;
      const fade = fadeSet.has(i);
      h += mark(v, x + 0.5, y + 0.5, 1, `opacity="${dim ? 0.3 : fade ? 0.4 : 1}" pointer-events="none"`);
      if (fade) h += `<circle cx="${x + 0.5}" cy="${y + 0.5}" r=".4" fill="none" stroke="${SIDE[v].d}" stroke-width=".03" stroke-dasharray=".06 .05" pointer-events="none"/>`;
    });
    if (st.faded !== null && st.faded !== undefined) { const [x, y] = G.pos(st.faded); h += `<circle cx="${x + 0.5}" cy="${y + 0.5}" r=".12" fill="#b9a984" opacity=".6" pointer-events="none"/>`; }
    if (st.lastMove !== null) { const [x, y] = G.pos(st.lastMove); h += `<rect x="${x + 0.08}" y="${y + 0.08}" width=".84" height=".84" rx=".14" fill="none" stroke="#e4572e" stroke-width=".05" pointer-events="none"/>`; }
    const seg = (a, b, col, w) => `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${col}" stroke-width="${w}" stroke-linecap="round" opacity=".75" pointer-events="none"/>`;
    if (G.nested) {
      for (let b = 0; b < 9; b++) {
        const r = st.small[b];
        if (r === null) continue;
        const [bx, by] = G.bpos(b);
        if (st.smallLine[b]) { const ln = st.smallLine[b]; const p0 = G.pos(ln[0]), p1 = G.pos(ln[2]); h += seg([p0[0] + 0.5, p0[1] + 0.5], [p1[0] + 0.5, p1[1] + 0.5], SIDE[r].d, 0.1); }
        if (r === 'd') h += `<text x="${bx + 1.5}" y="${by + 1.62}" class="drawtxt">DRAW</text>`;
        else h += mark(r, bx + 1.5, by + 1.5, 3.4, 'pointer-events="none" class="bigmark"');
      }
      if (st.winLine) { const c = (b) => { const [x, y] = G.bpos(b); return [x + 1.5, y + 1.5]; }; h += seg(c(st.winLine[0]), c(st.winLine[2]), '#e4572e', 0.22); }
    } else if (st.winLine) {
      const a = G.pos(st.winLine[0]), b = G.pos(st.winLine[st.winLine.length - 1]);
      h += seg([a[0] + 0.5, a[1] + 0.5], [b[0] + 0.5, b[1] + 0.5], '#e4572e', 0.14);
    }
    return { svg: h, box: `${-pad} ${-pad} ${span + 2 * pad} ${span + 2 * pad}` };
  }

  // ---------- lobby ----------
  const parseOpt = (v) => (/^\d+$/.test(v) ? Number(v) : v);
  for (const s of document.querySelectorAll('#hostSettings select')) s.onchange = () => socket.emit('settings', { [s.dataset.opt]: parseOpt(s.value) });
  $('modePick').innerHTML = Object.entries(MODES).map(([k, m]) => `<button data-mode="${k}"><b>${m.name}</b><span>${m.text}</span></button>`).join('');
  $('modePick').addEventListener('click', (e) => { const b = e.target.closest('button[data-mode]'); if (b && room && room.isHost) socket.emit('settings', { mode: b.dataset.mode }); });
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');

  // A sample position so the lobby preview shows what each mode looks like.
  function sample(s) {
    const size = s.mode === 'wide' ? s.wideSize : s.mode === 'fading' && s.keep === 4 ? 4 : 3;
    const n = s.mode === 'nested' ? 81 : size * size;
    const cells = Array(n).fill(null);
    let st = { opts: s, size, cells, small: Array(9).fill(null), smallLine: Array(9).fill(null), legal: [], phase: 'play', turn: 0, lastMove: null, faded: null, winLine: null, fading: null };
    if (s.mode === 'nested') {
      [[0, 0], [0, 4], [0, 8]].forEach(([b, c]) => { cells[b * 9 + c] = 0; });
      st.small[0] = 0; st.smallLine[0] = [0, 4, 8];
      [[4, 4, 1], [4, 0, 0], [2, 4, 1], [8, 2, 0], [6, 6, 1]].forEach(([b, c, v]) => { cells[b * 9 + c] = v; });
      st.legal = [...Array(9).keys()].map((c) => 4 * 9 + c).filter((i) => cells[i] === null);
    } else {
      const pts = [[0, 0], [1, size + 1], [0, size - 1], [1, Math.floor(n / 2)]];
      pts.forEach(([v, i]) => { if (i < n) cells[i] = v; });
      if (s.mode === 'fading') st.fading = [0, null];
    }
    return st;
  }

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    const s = room.settings;
    const online = room.people.filter((p) => p.online);
    const solo = s.opponent === 'bot';
    let seat = 0;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => {
      const playing = p.online && seat < (solo ? 1 : 2);
      const side = playing ? seat++ : -1;
      return `<li class="${p.online ? '' : 'off'}">${side >= 0 ? icon(side, 22) : ''}${esc(p.name)}${i === room.me ? ' (you)' : ''}<span class="tag">${p.isHost ? 'Host · ' : ''}${side >= 0 ? SIDE[side].name : 'Watching'}</span></li>`;
    }).join('') + (solo ? `<li>${icon(1, 22)}Bot<span class="tag">Moon</span></li>` : '');
    for (const b of document.querySelectorAll('#modePick button')) { b.classList.toggle('on', b.dataset.mode === s.mode); b.disabled = !room.isHost; }
    for (const sel of document.querySelectorAll('#hostSettings select')) { sel.value = String(s[sel.dataset.opt]); sel.disabled = !room.isHost; }
    for (const l of document.querySelectorAll('#hostSettings label[data-for]')) l.classList.toggle('hidden', l.dataset.for !== s.mode);
    const pv = drawBoard(sample(s), new Set());
    $('preview').setAttribute('viewBox', pv.box);
    $('preview').innerHTML = uniq(pv.svg, 'pv');
    const len = s.bestOf === 1 ? 'a single round' : `best of ${s.bestOf}`;
    const rule = s.mode === 'nested' ? (s.bigWin === 'line' ? 'Win 3 small boards in a line.' : 'Win the most small boards.')
      : s.mode === 'fading' ? `Each side keeps ${s.keep} marks; ${s.keep === 4 ? '4' : '3'} in a row wins.`
        : s.mode === 'wide' ? `${s.wideSize} × ${s.wideSize} board, 4 in a row wins.` : '3 in a row wins.';
    $('castBox').innerHTML = `<b>${MODES[s.mode].name}</b>. ${rule} Match: ${len}${solo ? ', against the bot' : ''}.`;
    const ready = solo ? online.length >= 1 : online.length >= 2;
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = !ready;
    $('startBtn').textContent = ready ? 'Start the match' : 'Waiting for a second player (or pick the bot)';
    $('waitHost').classList.toggle('hidden', room.isHost);
  }

  // ---------- game ----------
  const g = () => room && room.game;
  const myTurn = () => g() && g().phase === 'play' && room.seat >= 0 && g().turn === room.seat;

  function renderGame() {
    const st = g();
    const can = myTurn() ? new Set(st.legal) : new Set();
    const b = drawBoard(st, can);
    $('board').setAttribute('viewBox', b.box);
    $('board').innerHTML = b.svg;
    const P = st.players;
    let txt;
    if (st.phase === 'over') txt = st.winner === null ? 'The match is a draw' : st.winner === room.seat ? 'You win the match!' : `${P[st.winner].name} wins the match`;
    else if (st.phase === 'roundEnd') txt = st.roundWinner === null ? `Round ${st.round} is a draw` : `${P[st.roundWinner].name} takes round ${st.round}`;
    else if (myTurn()) txt = `Your turn (${SIDE[st.turn].name})`;
    else txt = `${P[st.turn].name} (${SIDE[st.turn].name}) is ${P[st.turn].bot ? 'thinking' : 'playing'}`;
    $('banner').textContent = txt;
    $('banner').className = `banner${myTurn() ? ' mine' : ''}`;
    $('banner').style.setProperty('--c', SIDE[st.phase === 'play' ? st.turn : st.roundWinner ?? 0].c);
    let hint = '';
    if (st.phase === 'roundEnd') hint = 'Next round starts in a moment…';
    else if (st.phase === 'play' && st.opts.mode === 'nested') hint = st.next >= 0 && st.legal.every((c) => Math.floor(c / 9) === st.next) ? 'Play in the glowing board. The space you pick sends your rival to that board.' : 'Free move: play in any glowing board.';
    else if (st.phase === 'play' && st.opts.mode === 'fading') hint = 'The dimmed mark with a dashed ring fades when its owner places their next mark.';
    if (room.seat < 0) hint = `You are watching. ${hint}`;
    $('hint').textContent = hint;
    $('score').innerHTML = P.map((p, i) => `<div class="side-row${st.phase === 'play' && st.turn === i ? ' turn' : ''}" style="--c:${SIDE[i].c}">${icon(i, 30)}<div class="who"><b>${esc(p.name)}${i === room.seat ? ' (you)' : ''}</b><span class="muted small">${SIDE[i].name}${i === st.first ? ' · opened' : ''}</span></div><span class="pts">${st.score[i]}</span></div>`).join('');
    $('roundTxt').textContent = `Round ${st.round}${st.opts.bestOf > 1 ? ` · best of ${st.opts.bestOf}` : ''}${st.draws ? ` · ${st.draws} drawn` : ''} · ${MODES[st.opts.mode].name}`;
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<li>${esc(l)}</li>`).join('');
    const over = st.phase === 'over';
    $('overBox').classList.toggle('hidden', !over);
    if (over) {
      $('winner').textContent = txt;
      $('againBtn').classList.toggle('hidden', !room.isHost);
      $('toLobbyBtn').classList.toggle('hidden', !room.isHost);
      $('againWait').classList.toggle('hidden', room.isHost);
    }
  }
  $('board').addEventListener('click', (e) => {
    const r = e.target.closest('.can');
    if (r) socket.emit('move', { cell: Number(r.dataset.cell) });
  });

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
    if (st && st.deadline && st.turnMs) frac = Math.max(0, Math.min(1, (st.deadline - (Date.now() + offset)) / st.turnMs));
    $('timerBar').style.width = `${frac * 100}%`;
    requestAnimationFrame(loop);
  })();
})();
