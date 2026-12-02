'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io();
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

  let room = null;          // latest room state from server
  let selPiece = 0;         // index into offer
  let shape = null;         // current oriented cells of selected piece
  let wallMode = false;
  let hover = null;         // [r, c]
  let touchAnchor = false;  // touch: ghost pinned, waiting for confirm
  let offerKey = '';
  let autoRejoin = false;

  // ---------- session helpers ----------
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
  }

  // ---------- game ----------
  const canvas = $('board');
  const ctx = canvas.getContext('2d');
  let cell = 20;

  const norm = (cells) => {
    const mr = Math.min(...cells.map((c) => c[0])), mc = Math.min(...cells.map((c) => c[1]));
    return cells.map(([r, c]) => [r - mr, c - mc]);
  };
  const WALL = [[0, 0], [0, 1], [0, 2]];
  const myTurn = () => room && room.game && !room.game.finished && room.game.current === room.me;
  const myPlayer = () => room.game.players[room.me];

  function selectPiece(i) {
    selPiece = i; wallMode = false; touchAnchor = false;
    shape = norm(room.game.offer[i].cells);
    renderSide(); draw();
  }
  $('rotBtn').onclick = () => rotate();
  $('flipBtn').onclick = () => flip();
  $('wallBtn').onclick = () => {
    if (!myTurn() || myPlayer().walls < 1) return;
    wallMode = !wallMode; touchAnchor = false;
    shape = wallMode ? WALL : norm(room.game.offer[selPiece].cells);
    renderSide(); draw();
  };
  $('passBtn').onclick = () => { if (myTurn() && confirm('Pass this turn?')) socket.emit('pass'); };
  $('confirmBtn').onclick = () => commit();
  function rotate() { if (shape) { shape = norm(shape.map(([r, c]) => [c, -r])); draw(); } }
  function flip() { if (shape) { shape = norm(shape.map(([r, c]) => [r, -c])); draw(); } }
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'r' || e.key === 'R') rotate();
    else if (e.key === 'f' || e.key === 'F') flip();
    else if (e.key === 'w' || e.key === 'W') $('wallBtn').click();
    else if (['1', '2', '3'].includes(e.key) && room && room.game) selectPiece(+e.key - 1);
  });

  function ghostCells() {
    if (!hover || !shape) return null;
    const h = Math.max(...shape.map((c) => c[0])), w = Math.max(...shape.map((c) => c[1]));
    const r0 = hover[0] - Math.floor(h / 2), c0 = hover[1] - Math.floor(w / 2);
    return shape.map(([r, c]) => [r + r0, c + c0]);
  }
  function legal(cells) {
    const g = room.game, own = room.me + 1;
    const inB = (r, c) => r >= 0 && c >= 0 && r < g.size && c < g.size;
    let touch = false;
    for (const [r, c] of cells) {
      if (!inB(r, c) || g.board[r][c] !== 0) return false;
      if (wallMode) continue;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const rr = r + dr, cc = c + dc;
        if (!inB(rr, cc)) continue;
        const v = g.board[rr][cc];
        if (v === own) touch = true; else if (v > 0) return false;
      }
    }
    return wallMode || touch;
  }
  function commit() {
    if (!myTurn()) return;
    const cells = ghostCells();
    if (!cells || !legal(cells)) return toast(wallMode ? 'Walls go on empty cells' : 'You can\'t place it there');
    if (wallMode) { socket.emit('wall', { cells }); wallMode = false; shape = norm(room.game.offer[selPiece].cells); }
    else socket.emit('place', { piece: room.game.offer[selPiece].name, cells });
    touchAnchor = false; $('confirmBtn').classList.add('hidden');
  }

  function cellAt(e) {
    const rect = canvas.getBoundingClientRect();
    const scale = (room.game.size * cell) / rect.width;
    const c = Math.floor(((e.clientX - rect.left) * scale) / cell);
    const r = Math.floor(((e.clientY - rect.top) * scale) / cell);
    return [r, c];
  }
  canvas.addEventListener('pointermove', (e) => {
    if (!room || !room.game || e.pointerType === 'touch') return;
    hover = cellAt(e); draw();
  });
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') { hover = null; draw(); } });
  canvas.addEventListener('pointerdown', (e) => {
    if (!room || !room.game || !myTurn()) return;
    if (e.pointerType === 'touch') {
      hover = cellAt(e); touchAnchor = true;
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

  function draw() {
    if (!room || !room.game) return;
    const g = room.game, n = g.size;
    ctx.fillStyle = css('--grid'); ctx.fillRect(0, 0, n * cell, n * cell);
    const gap = cell > 14 ? 1 : 0.5;
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        const v = g.board[r][c];
        ctx.fillStyle = v > 0 ? g.players[v - 1].color : v < 0 ? css('--ink') : css('--cell');
        ctx.fillRect(c * cell + gap, r * cell + gap, cell - gap * 2, cell - gap * 2);
      }
    // beacons
    ctx.fillStyle = '#c99a2e';
    for (const k of g.stars) {
      const [r, c] = k.split(',').map(Number);
      const x = c * cell + cell / 2, y = r * cell + cell / 2, s = cell * 0.32;
      ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y); ctx.closePath(); ctx.fill();
    }
    // largest squares
    for (const s of g.scores) {
      if (!s.at || s.side < 2) continue;
      ctx.strokeStyle = css('--ink'); ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
      ctx.strokeRect(s.at[1] * cell + 1, s.at[0] * cell + 1, s.side * cell - 2, s.side * cell - 2);
      ctx.setLineDash([]);
    }
    // last move
    if (g.lastMove) {
      ctx.strokeStyle = css('--surface'); ctx.lineWidth = 2;
      for (const [r, c] of g.lastMove.cells) ctx.strokeRect(c * cell + 3, r * cell + 3, cell - 6, cell - 6);
    }
    // ghost
    if (myTurn()) {
      const cells = ghostCells();
      if (cells) {
        const ok = legal(cells);
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = ok ? (wallMode ? css('--ink') : myPlayer().color) : '#d64545';
        for (const [r, c] of cells) if (r >= 0 && c >= 0 && r < n && c < n) ctx.fillRect(c * cell, r * cell, cell, cell);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = ok ? '#2f9e55' : '#d64545'; ctx.lineWidth = 2;
        for (const [r, c] of cells) if (r >= 0 && c >= 0 && r < n && c < n) ctx.strokeRect(c * cell + 1, r * cell + 1, cell - 2, cell - 2);
      }
    }
  }

  function pieceIcon(cells, color) {
    const cv = document.createElement('canvas');
    const h = Math.max(...cells.map((c) => c[0])) + 1, w = Math.max(...cells.map((c) => c[1])) + 1;
    const s = 14, dpr = window.devicePixelRatio || 1;
    cv.width = 5 * s * dpr; cv.height = 5 * s * dpr; cv.style.width = cv.style.height = `${5 * s}px`;
    const x = cv.getContext('2d'); x.scale(dpr, dpr);
    const ox = ((5 - w) * s) / 2, oy = ((5 - h) * s) / 2;
    x.fillStyle = color;
    for (const [r, c] of cells) x.fillRect(ox + c * s + 1, oy + r * s + 1, s - 2, s - 2);
    return cv;
  }

  function renderSide() {
    const g = room.game;
    $('roundLabel').textContent = g.finished ? 'Final' : `Round ${g.round} of ${g.totalRounds}`;
    const turn = myTurn();
    const color = g.players[room.me].color;
    const off = $('offer'); off.innerHTML = '';
    g.offer.forEach((p, i) => {
      const b = document.createElement('button');
      b.className = i === selPiece && !wallMode ? 'sel' : '';
      b.title = `${p.cells.length} cells (key ${i + 1})`;
      b.append(pieceIcon(p.cells, color));
      b.onclick = () => selectPiece(i);
      off.append(b);
    });
    const walls = g.players[room.me].walls;
    $('wallCount').textContent = `×${walls}`;
    $('wallBtn').disabled = !turn || walls < 1;
    $('wallBtn').classList.toggle('active', wallMode);
    $('passBtn').disabled = !turn;
    $('rotBtn').disabled = $('flipBtn').disabled = !turn;

    const banner = $('turnBanner');
    if (g.finished) { banner.textContent = 'Game over'; banner.style.borderColor = ''; }
    else if (turn) { banner.textContent = wallMode ? 'Your turn: place your wall (free action)' : 'Your turn: place a piece'; banner.style.borderColor = color; }
    else { banner.textContent = `${g.players[g.current].name} is thinking…`; banner.style.borderColor = g.players[g.current].color; }

    const ol = $('scores'); ol.innerHTML = '';
    g.scores.forEach((s) => {
      const p = g.players[s.idx];
      const li = document.createElement('li');
      if (s.idx === g.current) li.className = 'turn';
      li.append(swatch(p.color));
      const name = document.createElement('div');
      name.textContent = p.name + (s.idx === room.me ? ' (you)' : '') + (s.idx === g.current ? ' ◀' : '');
      const sub = document.createElement('div'); sub.className = 'sub';
      sub.textContent = `${p.cells} cells · ${p.walls} wall${p.walls === 1 ? '' : 's'}`;
      name.append(sub); li.append(name);
      const sq = document.createElement('span'); sq.className = 'sq'; sq.textContent = `${s.side}×${s.side}`;
      li.append(sq); ol.append(li);
    });

    const log = $('log'); log.innerHTML = '';
    [...g.log].reverse().forEach((l) => { const li = document.createElement('li'); li.textContent = l; log.append(li); });

    $('endBox').classList.toggle('hidden', !g.finished);
    if (g.finished) {
      const top = g.scores[0];
      const tied = g.scores.filter((s) => s.side === top.side && s.cells === top.cells);
      $('winner').textContent = tied.length > 1 ? 'It\'s a tie!' : `${g.players[top.idx].name} wins with a ${top.side}×${top.side} square`;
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
    const key = `${r.game.round}:${r.game.offer.map((o) => o.name).join(',')}`;
    if (!prevGame || key !== offerKey || !shape) {
      offerKey = key; selPiece = Math.min(selPiece, r.game.offer.length - 1);
      wallMode = false; shape = norm(r.game.offer[selPiece].cells);
    }
    if (!myTurn()) { wallMode = false; touchAnchor = false; $('confirmBtn').classList.add('hidden'); }
    if (wallMode && r.game.players[r.me].walls < 1) { wallMode = false; shape = norm(r.game.offer[selPiece].cells); }
    fitCanvas(); renderSide(); draw();
  });
})();
