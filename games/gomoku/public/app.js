'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/gomoku');
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const KEY = 'gmk';

  let room = null;
  let hover = null;      // [r, c] under the mouse
  let pending = null;    // [r, c] tapped once on touch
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
  const sendSettings = () => socket.emit('settings', {
    size: Number($('sizeSel').value), blind: $('blindSel').value === '1', exactFive: $('exactSel').value === '1',
  });
  for (const id of ['sizeSel', 'blindSel', 'exactSel']) $(id).onchange = sendSettings;
  $('startBtn').onclick = () => socket.emit('start');
  $('rematchBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');
  $('resignBtn').onclick = () => { if (confirmResign()) socket.emit('resign'); };
  function confirmResign() {
    const b = $('resignBtn');
    if (b.dataset.armed) { delete b.dataset.armed; b.textContent = 'Resign'; return true; }
    b.dataset.armed = '1'; b.textContent = 'Tap again to resign';
    setTimeout(() => { delete b.dataset.armed; b.textContent = 'Resign'; }, 3000);
    return false;
  }

  function settingsText(s) {
    return `${s.size} × ${s.size} · ${s.blind ? 'Blind' : 'Classic'} · ${s.exactFive ? 'Exactly five' : 'Five or more'}`;
  }

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => `
      <li class="${p.online ? '' : 'off'}"><span class="dot n"></span>${esc(p.name)}${i === room.me ? ' (you)' : ''}
      <span class="tag">${p.isHost ? 'Host · ' : ''}${i < 2 ? 'Player' : 'Watching'}</span></li>`).join('');
    $('hostSettings').classList.toggle('hidden', !room.isHost);
    $('settingsInfo').classList.toggle('hidden', room.isHost);
    $('settingsInfo').textContent = settingsText(room.settings);
    $('sizeSel').value = String(room.settings.size);
    $('blindSel').value = room.settings.blind ? '1' : '0';
    $('exactSel').value = room.settings.exactFive ? '1' : '0';
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = room.people.length < 2;
    $('startBtn').textContent = room.people.length < 2 ? 'Waiting for a second player' : 'Start game';
    $('waitHost').classList.toggle('hidden', room.isHost);
    BotLobby.render(room, socket);
  }

  // ---------- game ----------
  const myColor = () => (room && room.colors ? room.colors.indexOf(room.me) : -1); // 0 black, 1 white, -1 watching
  const myTurn = () => room && room.game && !room.game.finished && myColor() === room.game.turn;

  function renderGame() {
    const g = room.game;
    const names = room.colors.map((i) => room.people[i]);
    $('modeLabel').textContent = settingsText(room.settings);
    $('seats').innerHTML = [0, 1].map((col) => {
      const seat = room.colors[col];
      const p = room.people[seat];
      return `<li class="${!g.finished && g.turn === col ? 'turn' : ''} ${p && p.online ? '' : 'off'}">
        <span class="dot ${col ? 'w' : 'b'}"></span>${esc(p ? p.name : '?')}${seat === room.me ? ' (you)' : ''}
        <span class="wins" title="Wins">${room.wins[seat] ?? 0}</span></li>`;
    }).join('');
    $('blindNote').classList.toggle('hidden', !g.blind || g.finished);
    $('moveCount').textContent = `${g.moveCount} stone${g.moveCount === 1 ? '' : 's'} played`;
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
      if (g.winner === null) banner.textContent = 'Draw. The board is full.';
      else {
        const w = names[g.winner];
        const who = room.colors[g.winner] === room.me ? 'You win' : `${w ? w.name : '?'} wins`;
        banner.textContent = `${who}${g.reason === 'resign' ? ' by resignation' : ' with five in a row'}!`;
      }
    } else if (myTurn()) {
      banner.textContent = `Your turn${g.blind ? '' : ` (${g.turn ? 'white' : 'black'})`}`;
    } else {
      const p = names[g.turn];
      banner.textContent = `${p ? p.name : '?'}'s turn`;
    }
    draw();
  }

  socket.on('room', (r) => {
    const prevMoves = room && room.game ? room.game.moveCount : -1;
    room = r;
    $('roomTag').textContent = `Room ${r.code}`;
    $('roomTag').classList.remove('hidden');
    if (!r.game) { show('lobby'); renderLobby(); return; }
    if (r.game.moveCount !== prevMoves) pending = null;
    show('gameScreen');
    renderGame();
  });

  // ---------- board ----------
  const canvas = $('board');
  const ctx = canvas.getContext('2d');
  let geo = null;

  function layout() {
    const size = room.game.size;
    const px = canvas.clientWidth || 600;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(px * dpr)) { canvas.width = Math.round(px * dpr); canvas.height = Math.round(px * dpr); }
    const pad = px / (size + 1);
    geo = { size, px, pad, step: (px - 2 * pad) / (size - 1), dpr };
  }
  const pt = (i) => geo.pad + i * geo.step;

  function stone(r, c, color, alpha = 1) {
    const x = pt(c), y = pt(r), rad = geo.step * 0.44;
    ctx.globalAlpha = alpha;
    const fill = color === 0 ? css('--black') : color === 1 ? css('--white') : css('--blind');
    const grad = ctx.createRadialGradient(x - rad * 0.35, y - rad * 0.35, rad * 0.1, x, y, rad);
    grad.addColorStop(0, color === 0 ? '#5a5a5a' : color === 1 ? '#ffffff' : '#b9bfbd');
    grad.addColorStop(1, fill);
    ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fillStyle = grad; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = '#0005'; ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function draw() {
    if (!room || !room.game) return;
    layout();
    const g = room.game;
    const { size, px, dpr } = geo;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = css('--board'); ctx.fillRect(0, 0, px, px);
    ctx.strokeStyle = css('--board-line'); ctx.lineWidth = 1;
    for (let i = 0; i < size; i++) {
      ctx.beginPath(); ctx.moveTo(pt(0), pt(i)); ctx.lineTo(pt(size - 1), pt(i)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pt(i), pt(0)); ctx.lineTo(pt(i), pt(size - 1)); ctx.stroke();
    }
    // Star points.
    const stars = size === 19 ? [3, 9, 15] : [3, 7, 11];
    ctx.fillStyle = css('--board-line');
    for (const r of stars) for (const c of stars) { ctx.beginPath(); ctx.arc(pt(c), pt(r), Math.max(2, geo.step * 0.09), 0, Math.PI * 2); ctx.fill(); }

    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (g.board[r][c] !== -1) stone(r, c, g.board[r][c]);

    if (g.lastMove) {
      const [r, c] = g.lastMove;
      ctx.beginPath(); ctx.arc(pt(c), pt(r), geo.step * 0.14, 0, Math.PI * 2);
      ctx.fillStyle = css('--win'); ctx.fill();
    }
    if (g.winLine) {
      const a = g.winLine[0], b = g.winLine[g.winLine.length - 1];
      ctx.strokeStyle = css('--win'); ctx.lineWidth = Math.max(3, geo.step * 0.16); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(pt(a[1]), pt(a[0])); ctx.lineTo(pt(b[1]), pt(b[0])); ctx.stroke();
    }
    const ghost = pending || hover;
    if (myTurn() && ghost && g.board[ghost[0]][ghost[1]] === -1) {
      stone(ghost[0], ghost[1], g.blind ? 2 : g.turn, pending ? 0.75 : 0.45);
    }
  }

  function pointAt(e) {
    if (!geo) return null;
    const rect = canvas.getBoundingClientRect();
    const scale = geo.px / rect.width;
    const x = (e.clientX - rect.left) * scale, y = (e.clientY - rect.top) * scale;
    const c = Math.round((x - geo.pad) / geo.step), r = Math.round((y - geo.pad) / geo.step);
    return r >= 0 && c >= 0 && r < geo.size && c < geo.size ? [r, c] : null;
  }

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const p = pointAt(e);
    if (String(p) !== String(hover)) { hover = p; draw(); }
  });
  canvas.addEventListener('pointerleave', () => { hover = null; draw(); });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') $('touchHint').classList.remove('hidden');
  });
  canvas.addEventListener('click', (e) => {
    if (!myTurn()) return;
    const p = pointAt(e);
    if (!p || room.game.board[p[0]][p[1]] !== -1) return;
    const touch = e.pointerType ? e.pointerType !== 'mouse' : matchMedia('(pointer: coarse)').matches;
    if (touch && String(pending) !== String(p)) { pending = p; draw(); return; }
    pending = null;
    socket.emit('place', { r: p[0], c: p[1] });
  });
  window.addEventListener('resize', draw);
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', draw);
})();
