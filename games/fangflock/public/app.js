'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/fangflock');
  const KEY = 'fangflock';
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
  const A = window.FangArt;
  const F = window.FANGFLOCK;
  $('heroArt').innerHTML = A.scene();
  $('logo').innerHTML = A.emblem(28);
  const SIDES = ['Goats', 'Tigers'];
  const sideIcon = (side, px = 24) => A.mini(side === F.TIGERS ? 'tiger' : 'goat', px);

  // ---------- board drawing ----------
  // Screen geometry per board: pixels per unit across and down, and the margin.
  function geo(B) {
    const sx = B.id === 'hill' ? 90 : 560 / B.w;
    const sy = B.id === 'hill' ? 132 : sx;
    const M = B.id === 'hill' ? 56 : 80;
    const tok = B.id === 'hill' ? 76 : Math.min(76, sx * 0.74);
    const W = B.w * sx + 2 * M, H = B.h * sy + 2 * M;
    const at = (i) => [M + B.pts[i][0] * sx, M + B.pts[i][1] * sy];
    return { sx, sy, M, tok, W, H, at };
  }

  // st: { board, cells, last }. ui: { sel, targets: [{to, over}], place, danger, stuck, preview }.
  function boardSvg(st, ui = {}) {
    const B = F.BOARDS[st.board];
    const G = geo(B);
    const p = A.nextId();
    const { at, tok } = G;
    let lines = '';
    for (const line of B.lines) lines += `M${line.map((i) => at(i).join(' ')).join(' L')} `;
    // Ground: a packed-earth slab with a few pebbles.
    let pebbles = '';
    for (let k = 0; k < 40; k++) {
      const h = (n) => { let x = ((k * 7 + n) * 2654435761) >>> 0; x = (x ^ (x >>> 13)) >>> 0; return (x % 1000) / 1000; };
      pebbles += `<ellipse cx="${(h(1) * G.W).toFixed(1)}" cy="${(h(2) * G.H).toFixed(1)}" rx="${2 + h(3) * 5}" ry="${1.5 + h(4) * 3}" fill="${h(5) > 0.5 ? '#5a4128' : '#9b7a51'}" opacity=".5"/>`;
    }
    let pts = '';
    const startSet = new Set(B.tigers);
    for (let i = 0; i < B.n; i++) {
      const [x, y] = at(i);
      pts += `<circle cx="${x}" cy="${y}" r="${tok * 0.17}" fill="#2a1b0e" stroke="#c9a171" stroke-opacity=".35" stroke-width="2"/>`;
      if (startSet.has(i)) pts += `<circle cx="${x}" cy="${y}" r="${tok * 0.56}" fill="none" stroke="#e0a25a" stroke-opacity=".35" stroke-width="2.5" stroke-dasharray="4 6"/>`;
    }
    // Last move: a trail, and a mark where a goat was taken.
    let trail = '';
    const L = st.last;
    if (L && !ui.preview) {
      const [tx, ty] = at(L.to);
      if (L.from >= 0) {
        const [fx, fy] = at(L.from);
        trail += `<line x1="${fx}" y1="${fy}" x2="${tx}" y2="${ty}" stroke="${L.side === F.TIGERS ? '#ff9a3c' : '#fff3d6'}" stroke-width="7" stroke-linecap="round" stroke-dasharray="2 12" opacity=".9"/>`;
        trail += `<circle cx="${fx}" cy="${fy}" r="${tok * 0.32}" fill="none" stroke="${L.side === F.TIGERS ? '#ff9a3c' : '#fff3d6'}" stroke-width="3" stroke-dasharray="3 5" opacity=".8"/>`;
      } else trail += `<circle cx="${tx}" cy="${ty}" r="${tok * 0.62}" fill="none" stroke="#fff3d6" stroke-width="3" stroke-dasharray="4 5" opacity=".8"/>`;
      if (L.over >= 0) {
        const [ox, oy] = at(L.over);
        const r = tok * 0.28;
        trail += `<g opacity=".9"><circle cx="${ox}" cy="${oy}" r="${tok * 0.44}" fill="#e0543c33" stroke="#e0543c" stroke-width="3"/><path d="M${ox - r} ${oy - r} L${ox + r} ${oy + r} M${ox + r} ${oy - r} L${ox - r} ${oy + r}" stroke="#ff8a70" stroke-width="5" stroke-linecap="round"/></g>`;
      }
    }
    // Pieces.
    let men = '';
    const danger = new Set(ui.danger || []);
    const stuck = new Set(ui.stuck || []);
    const movable = new Set(ui.movable || []);
    st.cells.forEach((v, i) => {
      if (!v) return;
      const [x, y] = at(i);
      if (ui.sel === i) men += `<circle cx="${x}" cy="${y}" r="${tok * 0.62}" fill="#fff3d6" opacity=".2" stroke="#fff3d6" stroke-width="3"/>`;
      else if (movable.has(i)) men += `<circle class="pulse" cx="${x}" cy="${y}" r="${tok * 0.6}" fill="none" stroke="#fff3d6" stroke-width="2.5"/>`;
      if (v === F.GOAT && danger.has(i)) men += `<circle class="danger" cx="${x}" cy="${y}" r="${tok * 0.6}" fill="#e0543c44" stroke="#ff6a4d" stroke-width="3"/>`;
      men += v === F.TIGER ? A.tiger(p, x, y, tok) : A.goat(p, x, y, tok * 0.9);
      if (v === F.TIGER && stuck.has(i)) {
        const lx = x + tok * 0.34, ly = y - tok * 0.36;
        men += `<g transform="translate(${lx} ${ly})"><circle r="13" fill="#2a1b0e" stroke="#fff3d6" stroke-width="2"/><rect x="-6" y="-2" width="12" height="9" rx="2" fill="#fff3d6"/><path d="M-4 -2 v-3 a4 4 0 0 1 8 0 v3" stroke="#fff3d6" stroke-width="2" fill="none"/></g>`;
      }
    });
    // Targets for the selected piece, or every empty point while goats are being placed.
    let dots = '';
    for (const t of ui.targets || []) {
      const [x, y] = at(t.to);
      if (t.over >= 0) {
        const [ox, oy] = at(t.over);
        dots += `<line class="dot" x1="${ox}" y1="${oy}" x2="${x}" y2="${y}" stroke="#ff6a4d" stroke-width="4" stroke-dasharray="6 6"/>`;
        dots += `<circle class="dot" cx="${x}" cy="${y}" r="${tok * 0.3}" fill="#ff6a4d" opacity=".85" stroke="#fff3d6" stroke-width="2.5"/>`;
      } else dots += `<circle class="dot" cx="${x}" cy="${y}" r="${tok * 0.2}" fill="#fff3d6" opacity=".85"/>`;
    }
    if (ui.place) for (let i = 0; i < B.n; i++) if (!st.cells[i]) { const [x, y] = at(i); dots += `<circle class="dot" cx="${x}" cy="${y}" r="${tok * 0.14}" fill="#fff3d6" opacity=".6"/>`; }
    // Labels on square boards.
    let coords = '';
    if (!ui.preview && B.id !== 'hill') {
      const N = B.w + 1;
      for (let i = 0; i < N; i++) {
        const [x] = at(i), [, y] = at(i * N);
        coords += `<text x="${x}" y="${G.M * 0.3}" text-anchor="middle" font-size="15" fill="#e8d2b0" opacity=".6" font-family="Space Grotesk, sans-serif">${String.fromCharCode(65 + i)}</text>`;
        coords += `<text x="${G.M * 0.24}" y="${y + 5}" text-anchor="middle" font-size="15" fill="#e8d2b0" opacity=".6" font-family="Space Grotesk, sans-serif">${i + 1}</text>`;
      }
    }
    let hits = '';
    if (!ui.preview) for (let i = 0; i < B.n; i++) { const [x, y] = at(i); hits += `<circle class="hit" data-pt="${i}" cx="${x}" cy="${y}" r="${tok * 0.55}" fill="transparent"/>`; }
    const slab = `<rect x="8" y="8" width="${G.W - 16}" height="${G.H - 16}" rx="22" fill="url(#${p}earth)" stroke="#2b1a0d" stroke-width="5"/>`
      + (B.id === 'hill' ? `<path d="M${at(0).join(' ')} L${at(16).join(' ')} L${at(13).join(' ')} Z" fill="#b08a5c" opacity=".35"/>` : '');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${G.W} ${G.H}">${A.defs(p)}
      ${slab}${pebbles}
      <path d="${lines}" stroke="#2d1d0f" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>
      <path d="${lines}" stroke="#d9b483" stroke-width="2" fill="none" stroke-linecap="round" opacity=".45" transform="translate(0 -3)"/>
      ${pts}${coords}${trail}${men}${dots}${hits}</svg>`;
  }

  // ---------- lobby ----------
  const PRESETS = {
    classic: { board: 'square', win: 'auto', games: 2, turnSec: 60, hints: true },
    blitz: { board: 'square', win: 4, games: 2, turnSec: 15, hints: false },
    hill: { board: 'hill', win: 'auto', games: 2, turnSec: 30, hints: true },
    long: { board: 'wide', win: 'auto', games: 4, turnSec: 0, hints: true },
  };
  const parseOpt = (v) => (/^\d+$/.test(v) ? Number(v) : v === 'true' ? true : v === 'false' ? false : v);
  for (const s of document.querySelectorAll('#hostSettings select')) s.onchange = () => socket.emit('settings', { [s.dataset.opt]: parseOpt(s.value) });
  for (const b of document.querySelectorAll('#presets button')) b.onclick = () => socket.emit('settings', PRESETS[b.dataset.preset]);
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');
  const BOT = { easy: 'Cub', normal: 'Ranger', hard: 'Old Stripe' };

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    const s = room.settings;
    const online = room.people.filter((p) => p.online);
    const vsBot = s.opponent !== 'human';
    const seats = vsBot ? 1 : 2;
    const host = room.people.find((p) => p.isHost && p.online);
    const order = [host, ...online.filter((p) => p !== host)].filter(Boolean);
    const playing = new Set(order.slice(0, seats));
    $('lobbyPeople').innerHTML = room.people.map((p, i) => `<li class="${p.online ? '' : 'off'}">${esc(p.name)}${i === room.me ? ' (you)' : ''}<span class="tag">${p.isHost ? 'Host · ' : ''}${playing.has(p) ? 'Playing' : 'Watching'}</span></li>`).join('')
      + (vsBot ? `<li>${sideIcon(F.TIGERS, 24)}${BOT[s.opponent]}<span class="tag">Bot · ${s.opponent}</span></li>` : '');
    for (const sel of document.querySelectorAll('#hostSettings select')) { sel.value = String(s[sel.dataset.opt]); sel.disabled = !room.isHost; }
    for (const b of document.querySelectorAll('#presets button')) {
      const pr = PRESETS[b.dataset.preset];
      b.classList.toggle('on', Object.keys(pr).every((x) => pr[x] === s[x]));
      b.disabled = !room.isHost;
    }
    const B = F.BOARDS[s.board];
    const S = F.initial(s.board);
    $('preview').innerHTML = boardSvg({ board: s.board, cells: S.cells }, { preview: true });
    const win = s.win === 'auto' ? B.win : s.win;
    const ready = vsBot || order.length >= 2;
    const first = s.first === 'random' ? 'A coin toss decides who starts as the tigers' : s.first === 'host' ? 'The host starts as the tigers' : 'The opponent starts as the tigers';
    $('setupBox').innerHTML = `<b>${B.name}</b>: ${B.tigers.length} tigers against <b>${B.goats} goats</b>. Tigers win at <b>${win} taken</b>. ${s.games === 1 ? 'One game.' : `${s.games} games, swapping sides.`} ${first}. ${s.turnSec ? `${s.turnSec} seconds a move.` : 'No time limit.'}${vsBot ? ` You play the <b>${s.opponent}</b> bot.` : ''}`;
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = !ready;
    $('startBtn').textContent = ready ? 'Start' : 'Waiting for an opponent (or pick a bot)';
    $('waitHost').classList.toggle('hidden', room.isHost);
  }

  // ---------- game ----------
  const g = () => room && room.game;
  const serverNow = () => Date.now() + offset;
  const nm = (i) => (i === g().me ? 'You' : g().players[i].name);
  const secsLeft = (t) => (t == null ? null : Math.max(0, Math.ceil((t - serverNow()) / 1000)));
  const clock = (t) => (t ? `<span class="clock" data-end="${t}">${secsLeft(t)}</span>` : '');
  const sideOf = (st, seat) => (seat === st.tigerSeat ? F.TIGERS : F.GOATS);
  const toS = (st) => ({ b: st.board, cells: st.cells, toPlace: st.toPlace, captured: st.captured, side: st.side, win: st.win });
  let ui = { key: '', sel: null };

  const myTurn = (st) => st.phase === 'play' && st.me >= 0 && st.turn === st.me;

  function banner(st) {
    if (st.phase === 'over') return { cls: 'go', html: 'Match over' };
    if (st.phase === 'break') {
      const h = st.history[st.history.length - 1];
      const res = h.winner == null ? 'a draw' : `${esc(nm(h.winner))} ${h.winner === st.me ? 'win' : 'wins'} as the ${SIDES[sideOf(st, h.winner)].toLowerCase()}`;
      return { cls: '', html: `Game ${st.gameNo} is ${res}. Sides swap: game ${st.gameNo + 1} starts in ${clock(st.actAt)}` };
    }
    const who = st.players[st.turn];
    if (myTurn(st)) {
      const danger = st.side === F.GOATS && st.danger.length;
      const what = st.side === F.TIGERS ? 'move a tiger, or jump a goat to take it'
        : st.toPlace > 0 ? `place a goat (${st.toPlace} in the pen)` : 'move a goat one step';
      return { cls: danger ? 'bad' : 'go', html: `Your turn: ${what} ${clock(st.actAt)}` };
    }
    return { cls: '', html: `${esc(who.name)} is moving the ${SIDES[st.side].toLowerCase()}… ${clock(st.actAt)}` };
  }

  function renderBoard(st) {
    const S = toS(st);
    const key = `${st.gameNo}:${st.moveNo}:${st.phase}`;
    if (key !== ui.key) ui = { key, sel: null };
    const mine = myTurn(st);
    const view = { danger: st.danger, stuck: st.stuck };
    let hint = '';
    let buttons = '';
    const list = mine ? F.moves(S) : [];
    if (mine && st.side === F.GOATS && st.toPlace > 0) {
      view.place = true;
      hint = st.danger.length ? 'A goat is in danger (red). Shield it: fill the point behind it.' : 'Tap any empty point to place a goat.';
    } else if (mine) {
      const from = [...new Set(list.map((m) => m.from))];
      if (from.length === 1 && ui.sel == null) ui.sel = from[0];
      view.movable = from;
      if (ui.sel != null) {
        view.sel = ui.sel;
        view.targets = list.filter((m) => m.from === ui.sel);
        hint = st.side === F.TIGERS ? (view.targets.some((t) => t.over >= 0) ? 'Red marks a jump that takes a goat.' : 'Tap a marked point to move.') : 'Tap a marked point to move the goat.';
        if (from.length > 1) buttons += '<button id="cancelBtn">Pick another</button>';
      } else hint = st.side === F.TIGERS ? `Tap a tiger.${list.some((m) => m.over >= 0) ? ' A jump is open!' : ''}` : 'Tap a goat that can move.';
    } else if (st.phase === 'over') hint = 'Match over.';
    else if (st.me < 0) hint = 'You are watching this match.';
    else if (st.phase === 'break') hint = 'Next game coming up.';
    else hint = `You play the ${SIDES[sideOf(st, st.me)].toLowerCase()} this game.`;
    $('board').innerHTML = boardSvg(st, view);
    const legend = st.hints ? '<div class="legend"><span><i style="background:#ff6a4d"></i>Goat in danger</span><span><i style="background:#fff3d6"></i>Last move</span></div>' : '';
    $('actionBar').innerHTML = `<span class="hint">${hint}</span>${buttons}${!mine ? legend : ''}`;
    const cb = $('cancelBtn');
    if (cb) cb.onclick = () => { ui.sel = null; renderBoard(st); };
  }

  $('board').addEventListener('click', (e) => {
    const st = g();
    if (!st || !myTurn(st)) return;
    const hit = e.target.closest('[data-pt]');
    if (!hit) return;
    const pt = Number(hit.dataset.pt);
    const S = toS(st);
    const list = F.moves(S);
    if (st.side === F.GOATS && st.toPlace > 0) {
      if (st.cells[pt]) return toast('Pick an empty point');
      socket.emit('move', { from: -1, to: pt });
      return;
    }
    const mineKind = st.side === F.TIGERS ? F.TIGER : F.GOAT;
    if (st.cells[pt] === mineKind) {
      if (!list.some((m) => m.from === pt)) return toast(st.side === F.TIGERS ? 'That tiger is hemmed in' : 'That goat has nowhere to go');
      ui.sel = pt; renderBoard(st); return;
    }
    if (ui.sel == null) return toast(st.side === F.TIGERS ? 'Tap one of your tigers first' : 'Tap one of your goats first');
    const m = list.find((x) => x.from === ui.sel && x.to === pt);
    if (!m) return toast(st.side === F.TIGERS ? 'Tigers step along a line, or jump one goat to the empty point beyond' : 'Goats step one point along a line');
    socket.emit('move', { from: ui.sel, to: pt });
  });

  $('resignBtn').onclick = () => {
    const b = $('resignBtn');
    if (b.dataset.sure) { socket.emit('resign'); delete b.dataset.sure; b.textContent = 'Resign this game'; return; }
    b.dataset.sure = '1'; b.textContent = 'Tap again to resign';
    setTimeout(() => { delete b.dataset.sure; b.textContent = 'Resign this game'; }, 3000);
  };

  function renderSide(st) {
    const head = '<tr><th></th><th>This game</th><th>Points</th><th>Taken as tigers</th></tr>';
    const rows = st.players.map((p, i) => {
      const side = st.phase === 'over' ? null : sideOf(st, i);
      const win = st.winners && st.winners.length === 1 && st.winners[0] === i;
      return `<tr class="${st.turn === i ? 'turn' : ''}${win ? ' win' : ''}${p.online ? '' : ' off'}"><td class="nm">${esc(nm(i))}${p.bot ? ` <span class="muted small">bot</span>` : ''}</td><td>${side == null ? '–' : sideIcon(side, 26)}</td><td class="big">${p.points}</td><td>${p.tigerTakes}</td></tr>`;
    }).join('');
    const chips = [...Array(st.games)].map((_, k) => {
      const h = st.history[k];
      const t = h ? (h.winner == null ? 'Draw' : `${esc(nm(h.winner))} (${SIDES[h.winner === h.tigerSeat ? 1 : 0].toLowerCase()})`) : k + 1 === st.gameNo && st.phase === 'play' ? 'Playing' : '–';
      return `<span class="${k + 1 === st.gameNo && st.phase === 'play' ? 'cur' : ''}">G${k + 1}: ${t}</span>`;
    }).join('');
    $('scores').innerHTML = `<table class="ptab">${head}${rows}</table><div class="games">${chips}</div>`;
    $('matchInfo').textContent = `${F.BOARDS[st.board].name} · game ${st.gameNo} of ${st.games}`;
    // Herd: goats still in the pen, and how many the tigers have taken.
    const B = F.BOARDS[st.board];
    const total = B.goats;
    const onBoard = st.cells.filter((v) => v === F.GOAT).length;
    let pen;
    if (total <= 20) pen = `<div class="pen">${[...Array(total)].map((_, k) => `<span class="${k < st.toPlace ? '' : 'gone'}">${A.mini('goat', 20)}</span>`).join('')}</div>`;
    else pen = `<div class="meter"><b style="width:${(100 * st.toPlace) / total}%"></b></div>`;
    const takes = [...Array(st.win)].map((_, k) => `<i class="${k < st.captured ? 'on' : ''}">${k < st.captured ? '✕' : k + 1}</i>`).join('');
    const quiet = st.toPlace === 0 ? `<div><div class="lbl">Moves without a capture: ${st.quiet} of ${st.quietLimit} (then a draw)</div><div class="meter"><b style="width:${(100 * st.quiet) / st.quietLimit}%"></b></div></div>` : '';
    $('herd').innerHTML = `<div class="herd"><div><div class="lbl">In the pen: ${st.toPlace} · on the board: ${onBoard}</div>${pen}</div><div><div class="lbl">Taken by the tigers (${st.win} wins)</div><div class="takes">${takes}</div></div>${quiet}</div>`;
  }

  const WHY = {
    captures: (st) => `The tigers took ${st.history[st.history.length - 1].captured} goats.`,
    trapped: () => 'Every tiger was hemmed in.',
    stuck: () => 'The goats had no move left.',
    repeat: () => 'The same position came up three times.',
    quiet: (st) => `${st.quietLimit} moves without a capture.`,
    resign: () => 'Resigned.',
  };

  function renderGame() {
    const st = g();
    const b = banner(st);
    $('banner').className = `banner ${b.cls}`;
    $('banner').innerHTML = b.html;
    renderBoard(st);
    renderSide(st);
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<div class="l"><span class="h">G${l.g}</span>${esc(l.text)}</div>`).join('');
    const over = st.phase === 'over';
    $('overBox').classList.toggle('hidden', !over);
    $('resignBtn').classList.toggle('hidden', !(st.phase === 'play' && st.me >= 0));
    if (over) {
      const w = st.winners || [];
      const [a, c] = st.players;
      $('winner').textContent = w.length === 1 ? (w[0] === st.me ? 'You win the match!' : `${st.players[w[0]].name} wins the match`) : w.length === 0 ? 'A draw' : 'The match is shared';
      const lastWhy = WHY[st.lastWhy] ? WHY[st.lastWhy](st) : '';
      $('overWhy').textContent = st.games === 1 ? lastWhy : `${a.points} to ${c.points}${st.tiebreak ? `, decided on goats taken as the tigers (${a.tigerTakes} to ${c.tigerTakes})` : ''}. Last game: ${lastWhy}`;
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

  setInterval(() => { for (const c of document.querySelectorAll('.clock[data-end]')) c.textContent = secsLeft(Number(c.dataset.end)); }, 250);
})();
