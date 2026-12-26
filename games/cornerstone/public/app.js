'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/cornerstone');
  const KEY = 'cst';
  let room = null;
  let offset = 0;
  let autoRejoin = false;
  let sel = null;         // { piece, r, f }
  let hover = null;       // [x, y] cell under the pointer
  let ghostAt = null;     // [x, y] where the ghost is pinned (touch)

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
  const { BY_ID, SHAPES, orient } = window.CS_SHAPES;
  const COL = [
    { name: 'Coral', a: '#ff8a70', b: '#e2503a', d: '#9c2f1f' },
    { name: 'Lagoon', a: '#4fd6c8', b: '#159d90', d: '#0b5f57' },
    { name: 'Saffron', a: '#ffd36b', b: '#f0a722', d: '#9a6406' },
    { name: 'Iris', a: '#b49bff', b: '#7a55e6', d: '#45299b' },
  ];
  const defs = (id) => `<defs>
    ${COL.map((c, i) => `<linearGradient id="${id}g${i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.a}"/><stop offset=".55" stop-color="${c.b}"/><stop offset="1" stop-color="${c.d}"/></linearGradient>`).join('')}
    <linearGradient id="${id}slate" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3b4351"/><stop offset="1" stop-color="#2a303b"/></linearGradient>
    <linearGradient id="${id}water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5fb4d9"/><stop offset="1" stop-color="#2b77a6"/></linearGradient>
    <pattern id="${id}moss" width="1" height="1" patternUnits="userSpaceOnUse"><rect width="1" height="1" fill="#2f4a33"/><circle cx=".25" cy=".3" r=".09" fill="#3d6343"/><circle cx=".7" cy=".65" r=".12" fill="#365a3b"/><circle cx=".8" cy=".2" r=".05" fill="#4c7a50"/><path d="M.15,.85 l.05,-.15 l.05,.15 M.5,.45 l.04,-.12 l.04,.12" stroke="#5c9460" stroke-width=".03" fill="none"/></pattern>
  </defs>`;
  // A glossy stone square at (x, y).
  const stone = (x, y, c, id, extra = '') => `<g ${extra}><rect x="${x + 0.04}" y="${y + 0.04}" width=".92" height=".92" rx=".16" fill="url(#${id}g${c})"/><rect x="${x + 0.04}" y="${y + 0.04}" width=".92" height=".92" rx=".16" fill="none" stroke="${COL[c].d}" stroke-width=".05"/><path d="M${x + 0.18},${y + 0.3} Q${x + 0.2},${y + 0.18} ${x + 0.34},${y + 0.16} L${x + 0.6},${y + 0.16}" stroke="#fff" stroke-opacity=".55" stroke-width=".08" stroke-linecap="round" fill="none"/><circle cx="${x + 0.72}" cy="${y + 0.72}" r=".07" fill="${COL[c].d}" opacity=".35"/></g>`;

  // ---------- board shapes (same as the server) ----------
  function makeBoard(kind, size) {
    let n = size;
    if (kind === 'diamond' && n % 2 === 0) n += 1;
    const open = (x, y) => {
      if (kind === 'lake') { const a = Math.floor(n * 0.36), b = n - a; return !(x >= a && x < b && y >= a && y < b && (x - (n - 1) / 2) ** 2 + (y - (n - 1) / 2) ** 2 <= ((b - a) / 2) ** 2); }
      if (kind === 'crossroads') { const a = Math.floor(n * 0.25), b = n - a; return (x >= a && x < b) || (y >= a && y < b); }
      if (kind === 'diamond') { const c = (n - 1) / 2; return Math.abs(x - c) + Math.abs(y - c) <= c + 1; }
      return true;
    };
    const grid = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) grid.push(open(x, y) ? -1 : -2);
    return { n, grid, kind };
  }

  // Draw the garden. `grid`: -2 blocked, -1 empty, else colour.
  function gardenSvg(n, grid, kind, id) {
    let h = defs(id);
    h += `<rect x="-.5" y="-.5" width="${n + 1}" height="${n + 1}" rx=".6" fill="url(#${id}moss)"/>`;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const v = grid[y * n + x];
      if (v === -2) {
        if (kind === 'lake') h += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="url(#${id}water)"/>`;
        continue;
      }
      h += `<rect x="${x + 0.03}" y="${y + 0.03}" width=".94" height=".94" rx=".12" fill="url(#${id}slate)"/><rect x="${x + 0.03}" y="${y + 0.03}" width=".94" height=".94" rx=".12" fill="none" stroke="#1b2028" stroke-width=".04"/>`;
    }
    if (kind === 'lake') {
      const c = n / 2;
      h += `<g fill="none" stroke="#bfe6f7" stroke-opacity=".6" stroke-width=".06"><ellipse cx="${c}" cy="${c}" rx="${n * 0.06}" ry="${n * 0.025}"/><ellipse cx="${c - n * 0.07}" cy="${c + n * 0.06}" rx="${n * 0.04}" ry="${n * 0.015}"/></g>
        <g transform="translate(${c + n * 0.06} ${c - n * 0.05})"><ellipse rx=".55" ry=".4" fill="#3f8f4e"/><path d="M0,0 L.55,-.1" stroke="#2f6d3b" stroke-width=".06"/><circle cx="-.15" cy="-.1" r=".14" fill="#f7a8c4"/></g>`;
    }
    return h;
  }

  // ---------- lobby ----------
  const parseOpt = (v) => (/^\d+$/.test(v) ? Number(v) : v);
  for (const s of document.querySelectorAll('#hostSettings select')) s.onchange = () => socket.emit('settings', { [s.dataset.opt]: parseOpt(s.value) });
  $('boardPick').addEventListener('click', (e) => { const b = e.target.closest('button[data-board]'); if (b && room.isHost) socket.emit('settings', { board: b.dataset.board }); });
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');
  const BOARDS = { meadow: ['Open Meadow', 'A classic open square.'], lake: ['Moon Lake', 'A pond in the middle forces you around the edge.'], crossroads: ['Crossroads', 'A plus-shaped garden with four narrow arms.'], diamond: ['Diamond', 'A turned square. Everyone races for the centre.'] };

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => `
      <li class="${p.online ? '' : 'off'}">${i < 4 ? `<span class="sw" style="background:${COL[i].b}"></span>` : ''}${esc(p.name)}${i === room.me ? ' (you)' : ''}<span class="tag">${p.isHost ? 'Host' : i >= 4 ? 'Watching' : ''}</span></li>`).join('');
    const s = room.settings;
    $('boardPick').innerHTML = Object.entries(BOARDS).map(([k, [name, blurb]]) => {
      const b = makeBoard(k, 14);
      return `<button data-board="${k}" class="${s.board === k ? 'on' : ''}" ${room.isHost ? '' : 'disabled'}><svg viewBox="-.5 -.5 ${b.n + 1} ${b.n + 1}">${gardenSvg(b.n, b.grid, k, `pv${k}`)}</svg><b>${name}</b><span class="small muted">${blurb}</span></button>`;
    }).join('');
    for (const sel of document.querySelectorAll('#hostSettings select')) { sel.value = String(s[sel.dataset.opt]); sel.disabled = !room.isHost; }
    const n = Math.min(4, room.people.filter((p) => p.online).length);
    $('castBox').innerHTML = n < 2 ? 'Need at least 2 players.' : n === 2
      ? (s.twoMode === 'four' ? '2 players: you each play <b>two colours</b> on a 4-colour board.' : '2 players: a <b>duel</b>, one colour each, starting inland facing each other.')
      : `${n} players: one colour each.`;
    const online = room.people.filter((p) => p.online).length;
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = online < 2;
    $('startBtn').textContent = online < 2 ? 'Waiting for a second player' : 'Start game';
    $('waitHost').classList.toggle('hidden', room.isHost);
    BotLobby.render(room, socket);
  }

  // ---------- game ----------
  const g = () => room && room.game;
  const mine = (c) => g() && room.seat >= 0 && g().colours[c].owner === room.seat;
  const myTurn = () => g() && g().phase === 'play' && mine(g().turn);
  // The colour whose stones the tray shows: the one to play if it's mine, else my next one.
  function trayColour() {
    const st = g();
    if (room.seat < 0) return st.turn;
    if (mine(st.turn)) return st.turn;
    const k = st.colours.length;
    for (let s = 1; s <= k; s++) { const c = (st.turn + s) % k; if (mine(c)) return c; }
    return st.turn;
  }
  const at = (st, x, y) => (x < 0 || y < 0 || x >= st.n || y >= st.n ? -2 : st.grid[y * st.n + x]);
  function check(st, c, cells) {
    const col = st.colours[c];
    let corner = false, start = false;
    for (const [x, y] of cells) {
      if (at(st, x, y) !== -1) return 'That spot is taken or off the board';
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (at(st, x + dx, y + dy) === c) return 'Your colour may not touch along a side';
      for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) if (at(st, x + dx, y + dy) === c) corner = true;
      if (x === col.start[0] && y === col.start[1]) start = true;
    }
    if (col.placed === 0) return start ? null : 'Your first stone must cover your starting corner';
    return corner ? null : 'Touch your colour at a corner';
  }
  // Where the selected stone would go with its middle near cell (x, y).
  function ghostCells(x, y) {
    const cells = orient(BY_ID[sel.piece].cells, sel.r, sel.f);
    const w = Math.max(...cells.map((c) => c[0])), h = Math.max(...cells.map((c) => c[1]));
    const ox = x - Math.floor(w / 2), oy = y - Math.floor(h / 2);
    return { ox, oy, cells: cells.map(([dx, dy]) => [ox + dx, oy + dy]) };
  }

  const svg = $('board');
  function renderBoard() {
    const st = g();
    let h = gardenSvg(st.n, st.grid.map((v) => (v === -2 ? -2 : -1)), st.opts.board, 'bd');
    // Start corners.
    st.colours.forEach((col, c) => {
      if (col.placed) return;
      const [x, y] = col.start;
      h += `<rect x="${x + 0.12}" y="${y + 0.12}" width=".76" height=".76" rx=".14" fill="none" stroke="${COL[c].a}" stroke-width=".08" stroke-dasharray=".15 .1"/><circle cx="${x + 0.5}" cy="${y + 0.5}" r=".12" fill="${COL[c].a}"/>`;
    });
    // Stones.
    st.grid.forEach((v, i) => { if (v >= 0) h += stone(i % st.n, Math.floor(i / st.n), v, 'bd'); });
    // Last move outline.
    if (st.lastMove) for (const [x, y] of st.lastMove.cells) h += `<rect x="${x + 0.04}" y="${y + 0.04}" width=".92" height=".92" rx=".16" fill="none" stroke="#fff" stroke-width=".07" opacity=".9"/>`;
    // Corner hints for the colour to play (only on my turn).
    if (myTurn()) for (const [x, y] of st.anchors) h += `<circle cx="${x + 0.5}" cy="${y + 0.5}" r=".1" fill="${COL[st.turn].a}" opacity=".85" pointer-events="none"/>`;
    // Ghost.
    const spot = ghostAt || hover;
    if (sel && spot && myTurn()) {
      const gc = ghostCells(spot[0], spot[1]);
      const bad = check(st, st.turn, gc.cells);
      for (const [x, y] of gc.cells) h += `<rect x="${x + 0.06}" y="${y + 0.06}" width=".88" height=".88" rx=".16" fill="${bad ? '#ff3b3b' : COL[st.turn].a}" opacity="${bad ? 0.45 : 0.75}" stroke="#fff" stroke-width=".05" pointer-events="none"/>`;
    }
    // Invisible hit cells.
    for (let y = 0; y < st.n; y++) for (let x = 0; x < st.n; x++) h += `<rect class="hit" data-x="${x}" data-y="${y}" x="${x}" y="${y}" width="1" height="1" fill="transparent"/>`;
    svg.setAttribute('viewBox', `-.5 -.5 ${st.n + 1} ${st.n + 1}`);
    svg.innerHTML = h;
  }
  const touchy = matchMedia('(pointer: coarse)').matches;
  svg.addEventListener('mousemove', (e) => {
    const r = e.target.closest('.hit');
    if (!r || touchy) return;
    const x = Number(r.dataset.x), y = Number(r.dataset.y);
    if (!hover || hover[0] !== x || hover[1] !== y) { hover = [x, y]; if (sel) renderBoard(); }
  });
  svg.addEventListener('mouseleave', () => { hover = null; if (sel) renderBoard(); });
  svg.addEventListener('click', (e) => {
    const r = e.target.closest('.hit');
    if (!r || !sel || !myTurn()) return;
    const x = Number(r.dataset.x), y = Number(r.dataset.y);
    if (touchy) { ghostAt = [x, y]; renderGame(); return; }
    tryPlace(x, y);
  });
  function tryPlace(x, y) {
    const st = g(), gc = ghostCells(x, y);
    const bad = check(st, st.turn, gc.cells);
    if (bad) return toast(bad);
    socket.emit('place', { piece: sel.piece, r: sel.r, f: sel.f, x: gc.ox, y: gc.oy });
  }
  $('placeBtn').onclick = () => { if (ghostAt) tryPlace(ghostAt[0], ghostAt[1]); };
  const rotate = () => { if (sel) { sel.r = (sel.r + 1) % 4; renderGame(); } };
  const flip = () => { if (sel) { sel.f = !sel.f; renderGame(); } };
  $('rotBtn').onclick = rotate;
  $('flipBtn').onclick = flip;
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'r' || e.key === 'R') rotate();
    else if (e.key === 'f' || e.key === 'F') flip();
    else if (e.key === 'Escape') { sel = null; ghostAt = null; renderGame(); }
  });
  svg.addEventListener('wheel', (e) => { if (sel && myTurn()) { e.preventDefault(); rotate(); } }, { passive: false });

  function pieceSvg(id, c, r = 0, f = false) {
    const cells = orient(BY_ID[id].cells, r, f);
    const w = Math.max(...cells.map((q) => q[0])) + 1, h = Math.max(...cells.map((q) => q[1])) + 1;
    const s = Math.max(w, h, 3);
    return `<svg viewBox="${-(s - w) / 2 - 0.1} ${-(s - h) / 2 - 0.1} ${s + 0.2} ${s + 0.2}">${defs(`t${id}`)}${cells.map(([x, y]) => stone(x, y, c, `t${id}`)).join('')}</svg>`;
  }
  function renderTray() {
    const st = g(), c = trayColour();
    const col = st.colours[c];
    $('trayTitle').textContent = room.seat < 0 ? `${COL[c].name} stones` : mine(c) ? `Your ${COL[c].name} stones` : `${COL[c].name} stones`;
    $('trayInfo').textContent = `${col.left.length} left`;
    const set = st.opts.set === 'quick' ? SHAPES.slice(0, 9) : SHAPES;
    const can = myTurn() && c === st.turn;
    if (sel && (!can || !col.left.includes(sel.piece))) { sel = null; ghostAt = null; }
    $('tray').innerHTML = set.map((s) => {
      const used = !col.left.includes(s.id);
      const on = sel && sel.piece === s.id;
      return `<button data-piece="${s.id}" class="pc${used ? ' used' : ''}${on ? ' on' : ''}" ${used || !can ? 'disabled' : ''} title="${s.cells.length} squares">${pieceSvg(s.id, c, on ? sel.r : 0, on ? sel.f : false)}</button>`;
    }).join('');
  }
  $('tray').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-piece]');
    if (!b || b.disabled) return;
    sel = sel && sel.piece === b.dataset.piece ? null : { piece: b.dataset.piece, r: 0, f: false };
    renderGame();
  });

  function renderPlayers() {
    const st = g();
    $('players').innerHTML = st.players.map((p, i) => {
      const cols = st.colours.map((col, c) => ({ col, c })).filter(({ col }) => col.owner === i);
      return `<li class="${cols.some(({ c }) => c === st.turn) && st.phase === 'play' ? 'turn' : ''}">
        <span class="sws">${cols.map(({ c, col }) => `<span class="sw${col.done ? ' done' : ''}" style="background:linear-gradient(135deg, ${COL[c].a}, ${COL[c].d})" title="${COL[c].name}: ${col.left.length} stones left${col.done ? ', out of moves' : ''}"></span>`).join('')}</span>
        <span>${esc(p.name)}${i === room.seat ? ' (you)' : ''}${st.winners && st.winners.includes(i) ? ' 🏆' : ''}
          <span class="meta">${cols.map(({ c, col }) => `${COL[c].name} ${col.left.length} left${col.done ? ' (out)' : ''}`).join(' · ')}</span></span>
        <span class="pts">${p.score}</span></li>`;
    }).join('');
  }

  function renderGame() {
    const st = g();
    const c = st.turn, who = st.players[st.colours[c].owner]?.name;
    let txt;
    if (st.phase === 'over') txt = st.winners.length > 1 ? `Tie: ${st.winners.map((p) => st.players[p].name).join(' and ')}` : `${st.players[st.winners[0]].name} wins with ${st.players[st.winners[0]].score}`;
    else if (myTurn()) txt = `Your turn: place a ${COL[c].name} stone${st.colours[c].placed ? '' : ' on your starting corner'}`;
    else txt = `${who} is placing ${COL[c].name}`;
    $('banner').textContent = txt;
    $('banner').className = `banner${myTurn() ? ' mine' : ''}`;
    $('banner').style.setProperty('--c', COL[c].b);
    renderBoard();
    renderTray();
    renderPlayers();
    $('placeBtn').classList.toggle('hidden', !(touchy && sel && ghostAt && myTurn()));
    $('rotBtn').disabled = $('flipBtn').disabled = !sel;
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<li>${esc(l)}</li>`).join('');
    $('resignBtn').classList.toggle('hidden', !(room.seat >= 0 && st.phase === 'play' && !st.players[room.seat].resigned));
    const over = st.phase === 'over';
    $('overBox').classList.toggle('hidden', !over);
    if (over) {
      $('winner').textContent = st.winners.includes(room.seat) ? 'You win!' : txt;
      $('againBtn').classList.toggle('hidden', !room.isHost);
      $('toLobbyBtn').classList.toggle('hidden', !room.isHost);
      $('againWait').classList.toggle('hidden', room.isHost);
    }
  }
  $('resignBtn').onclick = () => { if (confirm('Stop playing? Your colours will be out for the rest of this game.')) socket.emit('resign'); };

  socket.on('room', (r) => {
    offset = r.now - Date.now();
    const prevMoves = room && room.game ? room.game.moves : -1;
    room = r;
    $('roomTag').textContent = `Room ${r.code}`;
    $('roomTag').classList.remove('hidden');
    if (!r.game) { show('lobby'); renderLobby(); return; }
    if (r.game.moves !== prevMoves) ghostAt = null;
    show('gameScreen');
    renderGame();
  });

  // Countdown bar.
  (function loop() {
    const st = g();
    let frac = 0;
    if (st && st.phase === 'play' && st.deadline) frac = Math.max(0, Math.min(1, (st.deadline - (Date.now() + offset)) / st.turnMs));
    $('timerBar').style.width = `${frac * 100}%`;
    requestAnimationFrame(loop);
  })();
})();
