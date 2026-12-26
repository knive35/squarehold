'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/hexrecall');
  const KEY = 'hxr';
  const LABELS = 'ABCDEFGHIJKLMNOPQRS'.split('');

  // Same cell order as the server: rows r = -2..2, q ascending.
  const CELLS = [];
  for (let r = -2; r <= 2; r++) for (let q = -2; q <= 2; q++) if (Math.abs(q + r) <= 2) CELLS.push({ q, r });
  const S = 10;
  const pos = CELLS.map(({ q, r }) => ({ x: S * Math.sqrt(3) * (q + r / 2), y: 1.5 * S * r }));
  const hexPoints = ({ x, y }) => Array.from({ length: 6 }, (_, k) => {
    const a = Math.PI / 180 * (60 * k - 90);
    return `${(x + (S - 0.5) * Math.cos(a)).toFixed(2)},${(y + (S - 0.5) * Math.sin(a)).toFixed(2)}`;
  }).join(' ');

  let room = null;
  let offset = 0;      // server clock minus local clock
  let picked = [];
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

  // ---------- lobby ----------
  const sendSettings = () => socket.emit('settings', { rounds: Number($('roundsSel').value), memorizeSec: Number($('memSel').value) });
  $('roundsSel').onchange = sendSettings;
  $('memSel').onchange = sendSettings;
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => `
      <li class="${p.online ? '' : 'off'}">${esc(p.name)}${i === room.me ? ' (you)' : ''}
      <span class="tag">${p.isHost ? 'Host' : ''}</span></li>`).join('');
    $('hostSettings').classList.toggle('hidden', !room.isHost);
    $('settingsInfo').classList.toggle('hidden', room.isHost);
    $('settingsInfo').textContent = `${room.settings.rounds} rounds · ${room.settings.memorizeSec} seconds to memorize`;
    $('roundsSel').value = String(room.settings.rounds);
    $('memSel').value = String(room.settings.memorizeSec);
    const online = room.people.filter((p) => p.online).length;
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = online < 2;
    $('startBtn').textContent = online < 2 ? 'Waiting for more players' : 'Start game';
    $('waitHost').classList.toggle('hidden', room.isHost);
    BotLobby.render(room, socket);
  }

  // ---------- game ----------
  const g = () => room && room.game;
  const iHaveBuzzer = () => g() && g().buzz && g().buzz.idx === room.seat;

  function renderBoard() {
    const st = g();
    const showNums = !!st.nums;
    const pickable = iHaveBuzzer();
    // Layers: cells, then found/missed lines, then labels on top so lines never hide them.
    let cellsHtml = '', textHtml = '', linesHtml = '';
    CELLS.forEach((_, i) => {
      const p = pos[i];
      const cls = ['hex', showNums ? 'num' : '', pickable ? 'pickable' : '', picked.includes(i) ? 'picked' : ''].join(' ');
      cellsHtml += `<g class="${cls}" data-i="${i}"><polygon points="${hexPoints(p)}"/></g>`;
      textHtml += `<g class="${cls}">` + (showNums
        ? `<text class="lbl" x="${p.x}" y="${p.y - 5.4}">${LABELS[i]}</text><text class="big" x="${p.x}" y="${p.y + 0.8}">${st.nums[i]}</text>`
        : `<text class="big" x="${p.x}" y="${p.y}">${LABELS[i]}</text>`) + '</g>';
    });
    const line = (cells, cls) => {
      const pts = cells.map((c) => pos[c]).sort((a, b) => a.y - b.y || a.x - b.x);
      return `<line class="${cls}" x1="${pts[0].x}" y1="${pts[0].y}" x2="${pts[2].x}" y2="${pts[2].y}"/>`;
    };
    for (const f of st.found) linesHtml += line(f.cells, 'foundline');
    for (const m of st.missed) linesHtml += line(m, 'missline');
    const html = cellsHtml + linesHtml + `<g style="pointer-events:none">${textHtml}</g>`;
    $('board').setAttribute('viewBox', '-45 -42 90 84');
    $('board').innerHTML = html;
  }

  function renderGame() {
    const st = g();
    $('roundLabel').textContent = `Round ${st.round} of ${st.rounds}`;
    const phases = { memorize: 'Memorize the numbers', recall: 'Find the lines', reveal: 'Round over', over: 'Game over' };
    $('phaseLabel').textContent = phases[st.phase] || '';
    $('target').textContent = st.target ?? '?';

    $('scores').innerHTML = st.scores.map((s, i) => `
      <li class="${st.buzz && st.buzz.idx === i ? 'buzzing' : ''}">${esc(s.name)}${i === room.seat ? ' (you)' : ''}<span class="pts">${s.score}</span></li>`).join('');
    $('answersLeft').textContent = st.phase === 'memorize' ? '' : `${st.found.length} of ${st.totalAnswers} lines found`;
    $('feed').innerHTML = st.feed.slice().reverse().map((f) => `
      <li><span class="${f.ok ? 'ok' : 'no'}">${f.ok ? '+1' : '−1'}</span><span>${esc(f.name)}: ${f.letters ? esc(f.letters) : ''} ${f.ok ? 'correct' : `(${esc(f.result)})`}</span></li>`).join('') || '<li class="muted">No calls yet</li>';

    const playing = room.seat >= 0;
    const buzz = $('buzzBtn');
    buzz.classList.toggle('hidden', !playing || st.finished);
    buzz.classList.toggle('mine', !!iHaveBuzzer());
    buzz.disabled = st.phase !== 'recall' || (!!st.buzz && !iHaveBuzzer());
    buzz.textContent = iHaveBuzzer() ? `Pick 3 cells (${picked.length}/3)` : st.buzz ? `${st.buzz.name} has the buzzer` : 'Buzz';
    const hints = {
      memorize: 'Remember where each number is. They will turn into letters.',
      recall: iHaveBuzzer() ? 'Tap three cells in a straight line. Tap a cell again to unpick it.' : playing ? 'Press Buzz or the space bar when you spot a line.' : 'You are watching this game.',
      reveal: 'Green lines were found, dashed lines were missed.',
    };
    $('hint').textContent = hints[st.phase] || '';

    $('overBox').classList.toggle('hidden', !st.finished);
    if (st.finished) {
      const top = Math.max(...st.scores.map((s) => s.score));
      const winners = st.scores.filter((s) => s.score === top).map((s) => s.name);
      $('winner').textContent = winners.length > 1 ? `Tie: ${winners.join(' and ')} (${top})` : `${winners[0]} wins with ${top}!`;
      $('againBtn').classList.toggle('hidden', !room.isHost);
      $('toLobbyBtn').classList.toggle('hidden', !room.isHost);
      $('againWait').classList.toggle('hidden', room.isHost);
    }
    renderBoard();
  }

  socket.on('room', (r) => {
    offset = r.now - Date.now();
    const prevBuzz = room && room.game && room.game.buzz;
    room = r;
    $('roomTag').textContent = `Room ${r.code}`;
    $('roomTag').classList.remove('hidden');
    if (!r.game) { show('lobby'); renderLobby(); return; }
    if (!iHaveBuzzer() || !prevBuzz) picked = [];
    show('gameScreen');
    renderGame();
  });

  $('board').addEventListener('click', (e) => {
    const cell = e.target.closest('.hex');
    if (!cell || !iHaveBuzzer()) return;
    const i = Number(cell.dataset.i);
    picked = picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i];
    if (picked.length === 3) { socket.emit('declare', { cells: picked }); }
    renderGame();
  });
  const pressBuzz = () => { if (g() && g().phase === 'recall' && !g().buzz && room.seat >= 0) socket.emit('buzz'); };
  $('buzzBtn').onclick = pressBuzz;
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || /INPUT|SELECT|TEXTAREA|BUTTON/.test(e.target.tagName) || !g()) return;
    e.preventDefault(); pressBuzz();
  });

  // Countdown bar for the current deadline.
  (function loop() {
    const st = g();
    let frac = 0;
    if (st && !st.finished) {
      const now = Date.now() + offset;
      const end = st.buzz ? st.buzz.endsAt : st.endsAt;
      const total = st.buzz ? 10000 : st.phase === 'memorize' ? room.settings.memorizeSec * 1000 : st.phase === 'recall' ? 60000 : 6000;
      if (end) frac = Math.max(0, Math.min(1, (end - now) / total));
    }
    $('timerBar').style.width = `${frac * 100}%`;
    requestAnimationFrame(loop);
  })();
})();
