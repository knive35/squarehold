'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/squarehold');
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

  // Same glyphs as the CSS icons.
  const ICONS = {
    ticket: { d: 'M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4z', color: '#c98a1b' },
    stone: { d: 'M4 15c0-4 3.5-8 8-8s8 3 8 7-3.5 5-8 5-8-1-8-4z', color: '#7d776c' },
    knife: { d: 'M3 21l3-3 1.5 1.5-3 3zM6.5 17.5L18 3c2.5 2.5 1.5 7-3 10.5l-7 5.5z', color: '#b03a2e' },
    gem: { d: 'M6 4h12l4 6-10 11L2 10z', color: '#7d4cc2' },
  };
  for (const k in ICONS) ICONS[k].path = new Path2D(ICONS[k].d);

  let room = null;
  let slot = 0;             // chosen queue slot
  let shape = null;         // oriented cells of the chosen tile
  let mode = 'tile';        // tile | stone | knife | break
  let hover = null;
  let queueKey = '';
  let autoRejoin = false;

  // ---------- rulebook ----------
  const rules = $('rules');
  const openRules = () => { if (rules.showModal) rules.showModal(); else rules.setAttribute('open', ''); };
  $('rulesBtn').onclick = openRules;
  document.querySelectorAll('[data-open-rules]').forEach((b) => (b.onclick = openRules));
  $('closeRules').onclick = () => rules.close();
  rules.addEventListener('click', (e) => { if (e.target === rules) rules.close(); });

  // ---------- session ----------
  const store = {
    get() { try { return JSON.parse(localStorage.getItem('sqh') || 'null'); } catch { return null; } },
    set(v) { try { localStorage.setItem('sqh', JSON.stringify(v)); } catch {} },
    clear() { try { localStorage.removeItem('sqh'); } catch {} },
  };
  try { $('nameInput').value = localStorage.getItem('sqh-name') || ''; } catch {}
  const urlRoom = new URLSearchParams(location.search).get('room');
  if (urlRoom) $('codeInput').value = urlRoom.toUpperCase();

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add('hidden'), 2600);
  }
  function getName() {
    const n = $('nameInput').value.trim();
    try { localStorage.setItem('sqh-name', n); } catch {}
    return n;
  }
  function show(id) {
    for (const s of ['home', 'lobby', 'gameScreen']) $(s).classList.toggle('hidden', s !== id);
  }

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
  socket.on('errorMsg', (msg) => {
    if (autoRejoin) { autoRejoin = false; store.clear(); return; }
    toast(msg);
  });

  // ---------- lobby ----------
  $('copyBtn').onclick = async () => {
    try { await navigator.clipboard.writeText($('shareLink').value); toast('Link copied'); }
    catch { $('shareLink').select(); }
  };
  $('sizeSel').onchange = () => socket.emit('settings', { size: +$('sizeSel').value });
  $('roundsSel').onchange = () => socket.emit('settings', { rounds: +$('roundsSel').value });
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('leaveBtn').onclick = () => {
    socket.emit('leave'); store.clear(); room = null;
    history.replaceState(null, '', location.pathname);
    $('roomTag').classList.add('hidden'); show('home');
  };

  function swatch(color) {
    const s = document.createElement('span');
    s.className = 'swatch'; s.style.background = color; return s;
  }
  const COLORS = ['#e4572e', '#2e86de', '#17a589', '#f1c40f', '#9b59b6', '#ec5f9c'];

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    const ul = $('lobbyPlayers'); ul.innerHTML = '';
    room.players.forEach((p, i) => {
      const li = document.createElement('li');
      li.append(swatch(COLORS[i]));
      const n = document.createElement('span'); n.textContent = p.name + (i === room.me ? ' (you)' : ''); li.append(n);
      const tags = [p.isHost ? 'host' : '', p.online ? '' : 'offline'].filter(Boolean).join(' · ');
      if (tags) { const t = document.createElement('span'); t.className = 'tag'; t.textContent = tags; li.append(t); }
      ul.append(li);
    });
    $('hostSettings').classList.toggle('hidden', !room.isHost);
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = room.players.length < 2;
    $('startBtn').textContent = room.players.length < 2 ? 'Waiting for players…' : 'Start game';
    $('waitHost').classList.toggle('hidden', room.isHost);
    $('sizeSel').value = room.settings.size;
    $('roundsSel').value = room.settings.rounds;
    BotLobby.render(room, socket);
  }

  // ---------- game ----------
  const canvas = $('board');
  const ctx = canvas.getContext('2d');
  let cell = 20;

  const norm = (cells) => {
    const mr = Math.min(...cells.map((c) => c[0])), mc = Math.min(...cells.map((c) => c[1]));
    return cells.map(([r, c]) => [r - mr, c - mc]);
  };
  const myTurn = () => room && room.game && !room.game.finished && room.game.current === room.me;
  const me = () => room.game.players[room.me];
  const specialAt = (r, c) => room.game.specials.find((s) => s[0] === r && s[1] === c);

  function setMode(m) {
    mode = mode === m ? 'tile' : m;
    renderSide(); draw();
  }
  function selectSlot(i) {
    if (!room || !room.game || i >= room.game.queue.length) return;
    if (i > 0 && me().tickets < 1) return toast('You need a swap ticket to take a later tile');
    slot = i; mode = 'tile';
    shape = norm(room.game.queue[i].cells);
    renderSide(); draw();
  }
  $('rotBtn').onclick = () => rotate();
  $('flipBtn').onclick = () => flip();
  $('stoneBtn').onclick = () => { if (myTurn() && me().stones > 0) setMode('stone'); };
  $('knifeBtn').onclick = () => { if (myTurn() && me().knives > 0) setMode('knife'); };
  $('breakBtn').onclick = () => { if (myTurn() && me().tickets > 0) setMode('break'); };
  $('passBtn').onclick = () => { if (myTurn() && confirm('Pass this turn?')) socket.emit('pass'); };
  $('confirmBtn').onclick = () => commit();
  function rotate() { if (shape) { shape = norm(shape.map(([r, c]) => [c, -r])); draw(); } }
  function flip() { if (shape) { shape = norm(shape.map(([r, c]) => [r, -c])); draw(); } }
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || rules.open) return;
    const k = e.key.toLowerCase();
    if (k === 'r') rotate();
    else if (k === 'f') flip();
    else if (k === 'escape') { mode = 'tile'; if (room && room.game) { renderSide(); draw(); } }
    else if (['1', '2', '3', '4', '5'].includes(k) && room && room.game) selectSlot(+k - 1);
  });

  function ghostCells() {
    if (!hover) return null;
    if (mode !== 'tile') return [hover];
    if (!shape) return null;
    // Anchor on the tile cell nearest its centre, so the cursor is always on the tile.
    const h = Math.max(...shape.map((c) => c[0])) / 2, w = Math.max(...shape.map((c) => c[1])) / 2;
    let a = shape[0], best = Infinity;
    for (const c of shape) { const d = (c[0] - h) ** 2 + (c[1] - w) ** 2; if (d < best) { best = d; a = c; } }
    return shape.map(([r, c]) => [r - a[0] + hover[0], c - a[1] + hover[1]]);
  }
  function legal(cells) {
    const g = room.game, own = room.me + 1;
    const inB = (r, c) => r >= 0 && c >= 0 && r < g.size && c < g.size;
    if (mode !== 'tile') {
      const [r, c] = cells[0];
      if (!inB(r, c)) return false;
      const v = g.board[r][c];
      if (mode === 'stone') return v === 0 && !specialAt(r, c);
      if (mode === 'knife') return v > 0 && v !== own;
      if (mode === 'break') return v === -1;
    }
    let touch = false;
    for (const [r, c] of cells) {
      if (!inB(r, c) || g.board[r][c] !== 0 || specialAt(r, c)) return false;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const rr = r + dr, cc = c + dc;
        if (!inB(rr, cc)) continue;
        const v = g.board[rr][cc];
        if (v === own) touch = true; else if (v > 0) return false;
      }
    }
    return touch;
  }
  const MODE_ERR = {
    tile: 'You can\'t place it there',
    stone: 'Stones go on empty squares',
    knife: 'Pick a square of a rival\'s land',
    break: 'Pick a stone to break',
  };
  function commit() {
    if (!myTurn()) return;
    const cells = ghostCells();
    if (!cells || !legal(cells)) return toast(MODE_ERR[mode]);
    if (mode === 'tile') socket.emit('place', { slot, cells });
    else socket.emit(mode === 'break' ? 'breakStone' : mode, { cell: cells[0] });
    mode = 'tile';
    $('confirmBtn').classList.add('hidden');
  }

  function cellAt(e) {
    const rect = canvas.getBoundingClientRect();
    const scale = (room.game.size * cell) / rect.width;
    return [Math.floor(((e.clientY - rect.top) * scale) / cell), Math.floor(((e.clientX - rect.left) * scale) / cell)];
  }
  canvas.addEventListener('pointermove', (e) => {
    if (!room || !room.game || e.pointerType === 'touch') return;
    hover = cellAt(e); draw();
  });
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') { hover = null; draw(); } });
  canvas.addEventListener('pointerdown', (e) => {
    if (!room || !room.game || !myTurn()) return;
    if (e.pointerType === 'touch') {
      hover = cellAt(e);
      $('confirmBtn').textContent = mode === 'tile' ? 'Place here' : mode === 'stone' ? 'Drop stone here' : mode === 'knife' ? 'Cut this square' : 'Break this stone';
      $('confirmBtn').classList.remove('hidden'); draw();
    } else if (e.button === 2) {
      rotate();
    } else {
      hover = cellAt(e); commit();
    }
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function fitCanvas() {
    if (!room || !room.game) return;
    const size = room.game.size;
    const wrap = canvas.parentElement.getBoundingClientRect().width;
    const maxH = window.innerWidth > 860 ? window.innerHeight - 140 : 9999;
    const px = Math.max(200, Math.min(wrap, maxH, 760));
    cell = Math.floor(px / size);
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = canvas.style.height = `${cell * size}px`;
    canvas.width = canvas.height = cell * size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', () => { fitCanvas(); draw(); });

  function drawIcon(type, x, y, s) {
    const ic = ICONS[type];
    ctx.save(); ctx.translate(x, y); ctx.scale(s / 24, s / 24);
    ctx.fillStyle = ic.color; ctx.fill(ic.path); ctx.restore();
  }

  function draw() {
    if (!room || !room.game) return;
    const g = room.game, n = g.size;
    ctx.fillStyle = css('--grid'); ctx.fillRect(0, 0, n * cell, n * cell);
    const gap = cell > 14 ? 1 : 0.5;
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        const v = g.board[r][c];
        ctx.fillStyle = v > 0 ? g.players[v - 1].color : v < 0 ? '#5d584e' : css('--cell');
        ctx.fillRect(c * cell + gap, r * cell + gap, cell - gap * 2, cell - gap * 2);
        if (v === -1) { ICONS.stone.color = '#c9c2b4'; drawIcon('stone', c * cell + cell * 0.1, r * cell + cell * 0.1, cell * 0.8); ICONS.stone.color = '#7d776c'; }
      }
    // special squares
    for (const [r, c, type] of g.specials) {
      ctx.fillStyle = '#fbf1d2';
      ctx.fillRect(c * cell + gap, r * cell + gap, cell - gap * 2, cell - gap * 2);
      ctx.strokeStyle = '#c99a2e'; ctx.lineWidth = 1.5;
      ctx.strokeRect(c * cell + 1.5, r * cell + 1.5, cell - 3, cell - 3);
      drawIcon(type, c * cell + cell * 0.12, r * cell + cell * 0.12, cell * 0.76);
    }
    // largest squares
    for (const s of g.scores) {
      if (!s.at || s.side < 2) continue;
      ctx.strokeStyle = css('--ink'); ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
      ctx.strokeRect(s.at[1] * cell + 1, s.at[0] * cell + 1, s.side * cell - 2, s.side * cell - 2);
      ctx.setLineDash([]);
    }
    if (g.lastMove) {
      ctx.strokeStyle = css('--surface'); ctx.lineWidth = 2;
      for (const [r, c] of g.lastMove.cells) ctx.strokeRect(c * cell + 3, r * cell + 3, cell - 6, cell - 6);
    }
    if (myTurn()) {
      const cells = ghostCells();
      if (cells) {
        const ok = legal(cells);
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = ok ? (mode === 'tile' ? me().color : '#ffffff') : '#d64545';
        for (const [r, c] of cells) if (r >= 0 && c >= 0 && r < n && c < n) ctx.fillRect(c * cell, r * cell, cell, cell);
        ctx.globalAlpha = 1;
        if (ok && mode !== 'tile') {
          const [r, c] = cells[0];
          drawIcon(mode === 'break' ? 'ticket' : mode, c * cell + cell * 0.12, r * cell + cell * 0.12, cell * 0.76);
        }
        ctx.strokeStyle = ok ? '#2f9e55' : '#d64545'; ctx.lineWidth = 2;
        for (const [r, c] of cells) if (r >= 0 && c >= 0 && r < n && c < n) ctx.strokeRect(c * cell + 1, r * cell + 1, cell - 2, cell - 2);
      }
    }
  }

  function pieceIcon(cells, color, box) {
    const cv = document.createElement('canvas');
    const h = Math.max(...cells.map((c) => c[0])) + 1, w = Math.max(...cells.map((c) => c[1])) + 1;
    const grid = 4, s = Math.floor(box / grid), dpr = window.devicePixelRatio || 1;
    const scale = Math.min(1, grid / Math.max(h, w));
    const cs = s * scale;
    cv.width = box * dpr; cv.height = box * dpr; cv.style.width = cv.style.height = `${box}px`;
    const x = cv.getContext('2d'); x.scale(dpr, dpr);
    const ox = (box - w * cs) / 2, oy = (box - h * cs) / 2;
    x.fillStyle = color;
    for (const [r, c] of cells) x.fillRect(ox + c * cs + 1, oy + r * cs + 1, cs - 2, cs - 2);
    return cv;
  }

  function renderSide() {
    const g = room.game;
    const p = me();
    const turn = myTurn();
    $('roundLabel').textContent = g.finished ? 'Final' : `Round ${g.round} of ${g.totalRounds}`;

    const q = $('queue'); q.innerHTML = '';
    g.queue.forEach((t, i) => {
      const b = document.createElement('button');
      const locked = i > 0 && p.tickets < 1;
      b.className = (i === slot && mode === 'tile' ? 'sel ' : '') + (locked ? 'locked' : '');
      b.title = i === 0 ? 'Front of the line (key 1)' : `Costs a swap ticket (key ${i + 1})`;
      b.append(pieceIcon(t.cells, p.color, i === 0 ? 52 : 40));
      const l = document.createElement('span'); l.className = 'lbl';
      l.textContent = i === 0 ? 'Next' : '+ticket';
      b.append(l);
      b.onclick = () => selectSlot(i);
      q.append(b);
    });
    $('queueHint').textContent = !turn ? 'Everyone shares this line; the front tile goes to whoever plays next.'
      : mode === 'stone' ? 'Tap any empty square to drop a stone. Press Esc or Stone again to cancel.'
      : mode === 'knife' ? 'Tap a square of a rival\'s land to cut it.'
      : mode === 'break' ? 'Tap a stone to break it. Costs 1 swap ticket.'
      : slot > 0 ? 'Placing this tile uses a swap ticket.' : 'Place the front tile, or spend a ticket to pick a later one.';

    $('stoneCount').textContent = p.stones; $('knifeCount').textContent = p.knives;
    $('ticketCount').textContent = p.tickets; $('gemCount').textContent = p.gems;
    $('stoneBtn').disabled = !turn || p.stones < 1;
    $('knifeBtn').disabled = !turn || p.knives < 1;
    $('breakBtn').disabled = !turn || p.tickets < 1 || !g.board.some((row) => row.includes(-1));
    $('stoneBtn').classList.toggle('active', mode === 'stone');
    $('knifeBtn').classList.toggle('active', mode === 'knife');
    $('breakBtn').classList.toggle('active', mode === 'break');
    $('passBtn').disabled = !turn;
    $('rotBtn').disabled = $('flipBtn').disabled = !turn || mode !== 'tile';

    const banner = $('turnBanner');
    if (g.finished) { banner.textContent = 'Game over'; banner.style.borderColor = ''; }
    else if (turn) { banner.textContent = mode === 'tile' ? 'Your turn: place your tile' : 'Your turn: using an item (free action)'; banner.style.borderColor = p.color; }
    else { banner.textContent = `${g.players[g.current].name} is thinking…`; banner.style.borderColor = g.players[g.current].color; }

    const ol = $('scores'); ol.innerHTML = '';
    g.scores.forEach((s) => {
      const pl = g.players[s.idx];
      const li = document.createElement('li');
      if (s.idx === g.current) li.className = 'turn';
      li.append(swatch(pl.color));
      const name = document.createElement('div');
      name.textContent = pl.name + (s.idx === room.me ? ' (you)' : '') + (s.idx === g.current ? ' ◀' : '');
      const sub = document.createElement('div'); sub.className = 'sub';
      sub.textContent = `${pl.cells} land · ${pl.tickets} ticket · ${pl.stones} stone · ${pl.knives} knife · ${pl.gems} gem`;
      name.append(sub); li.append(name);
      const right = document.createElement('div'); right.className = 'right';
      const sq = document.createElement('div'); sq.className = 'sq'; sq.textContent = `${s.side}×${s.side}`;
      const pts = document.createElement('div'); pts.className = 'pts'; pts.textContent = `${s.total > 0 ? '+' : ''}${s.total} pts`;
      right.append(sq, pts); li.append(right); ol.append(li);
    });

    const log = $('log'); log.innerHTML = '';
    [...g.log].reverse().forEach((l) => { const li = document.createElement('li'); li.textContent = l; log.append(li); });

    $('endBox').classList.toggle('hidden', !g.finished);
    if (g.finished) {
      const top = g.scores[0];
      const tied = g.scores.filter((s) => s.total === top.total && s.side === top.side && s.cells === top.cells);
      $('winner').textContent = tied.length > 1 ? 'It\'s a tie!' : `${g.players[top.idx].name} wins!`;
      const t = $('finalTable'); t.innerHTML = '';
      const head = t.insertRow();
      for (const h of ['Player', 'Square', 'Sq pts', 'Crown', 'Gems', 'Total']) { const th = document.createElement('th'); th.textContent = h; head.append(th); }
      for (const s of g.scores) {
        const row = t.insertRow();
        for (const v of [g.players[s.idx].name, `${s.side}×${s.side}`, s.squarePts, s.crown, s.gems, s.total]) row.insertCell().textContent = v;
      }
      $('againBtn').classList.toggle('hidden', !room.isHost);
      $('againWait').classList.toggle('hidden', room.isHost);
    }
  }

  setInterval(() => {
    const t = $('timer');
    if (!room || !room.game || room.game.finished || !room.turnEndsAt) { t.textContent = ''; return; }
    const s = Math.max(0, Math.ceil((room.turnEndsAt - Date.now()) / 1000));
    t.textContent = `${s}s`; t.classList.toggle('low', s <= 10);
  }, 250);

  socket.on('room', (r) => {
    const prevGame = room && room.game;
    room = r;
    $('roomTag').textContent = `Room ${r.code}`; $('roomTag').classList.remove('hidden');
    if (!r.game) { show('lobby'); renderLobby(); return; }
    show('gameScreen');
    const g = r.game, p = g.players[r.me];
    const key = `${g.round}:${g.current}:${g.queue.map((o) => o.name).join(',')}`;
    if (!prevGame || key !== queueKey || !shape) {
      queueKey = key; slot = 0; mode = 'tile';
      shape = norm(g.queue[0].cells);
    }
    if (slot > 0 && p.tickets < 1) { slot = 0; shape = norm(g.queue[0].cells); }
    if (!myTurn()) { mode = 'tile'; $('confirmBtn').classList.add('hidden'); }
    if ((mode === 'stone' && p.stones < 1) || (mode === 'knife' && p.knives < 1) || (mode === 'break' && p.tickets < 1)) mode = 'tile';
    fitCanvas(); renderSide(); draw();
  });
})();
