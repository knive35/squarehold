'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/drystone');
  const KEY = 'dry';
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
  const A = window.DrystoneArt;
  const D = window.DRYSTONE;
  const PC = A.COLORS;
  $('heroArt').innerHTML = A.scene();
  $('logo').innerHTML = A.emblem(26);
  const pawn = (seat, px = 26) => { const p = A.nextId(); return `<svg class="mini" viewBox="0 0 40 40" width="${px}" height="${px}">${A.defs(p)}${A.shepherd(p, seat, 20, 22, 36)}</svg>`; };

  // ---------- lobby ----------
  const PRESETS = {
    classic: { board: 'auto', pieces: 'auto', opening: 'spots', breaks: 'auto', turnSec: 60 },
    quick: { board: 6, pieces: 2, opening: 'draft', breaks: 'auto', turnSec: 30 },
    draft: { board: 7, pieces: 'auto', opening: 'draft', breaks: 'auto', turnSec: 60 },
    grand: { board: 9, pieces: 4, opening: 'spots', breaks: 'on', turnSec: 90 },
  };
  const parseOpt = (v) => (/^\d+$/.test(v) ? Number(v) : v === 'true' ? true : v === 'false' ? false : v);
  for (const s of document.querySelectorAll('#hostSettings select')) s.onchange = () => socket.emit('settings', { [s.dataset.opt]: parseOpt(s.value) });
  for (const b of document.querySelectorAll('#presets button')) b.onclick = () => socket.emit('settings', PRESETS[b.dataset.preset]);
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');
  const BOTS = ['Bramble', 'Old Tam', 'Heather', 'Fenwick'];
  // Same as the server's resolve().
  function resolve(o, n) {
    const N = o.board === 'auto' ? (n >= 4 ? 9 : 7) : o.board;
    const pieces = o.pieces === 'auto' ? (n === 2 ? 4 : n === 3 ? 2 : 3) : o.pieces;
    const breakOn = o.breaks === 'auto' ? n >= 3 : o.breaks === 'on';
    const fixed = o.opening === 'spots' ? Math.floor(pieces / 2) : 0;
    return { N, pieces, breakOn, fixed };
  }

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    const s = room.settings;
    const online = room.people.filter((p) => p.online);
    const humans = Math.min(4, online.length);
    const bots = Math.min(s.bots, 4 - humans);
    const k = humans + bots;
    let seat = 0;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => {
      const playing = p.online && seat < 4;
      const my = playing ? seat++ : -1;
      return `<li class="${p.online ? '' : 'off'}">${my >= 0 ? pawn(my, 28) : ''}${esc(p.name)}${i === room.me ? ' (you)' : ''}<span class="tag">${p.isHost ? 'Host · ' : ''}${my >= 0 ? 'Playing' : 'Watching'}</span></li>`;
    }).join('') + [...Array(bots)].map((_, b) => `<li>${pawn(humans + b, 28)}${BOTS[b]}<span class="tag">Bot</span></li>`).join('');
    for (const sel of document.querySelectorAll('#hostSettings select')) { sel.value = String(s[sel.dataset.opt]); sel.disabled = !room.isHost; }
    for (const b of document.querySelectorAll('#presets button')) {
      const p = PRESETS[b.dataset.preset];
      b.classList.toggle('on', Object.keys(p).every((x) => p[x] === s[x]));
      b.disabled = !room.isHost;
    }
    const r = resolve(s, Math.max(2, k));
    // Preview: an empty field of the chosen size with the set starting spots.
    const spots = r.fixed ? D.startSpots(r.N, Math.max(2, k), r.fixed) : [];
    const pieces = spots.flatMap((list, seat) => list.map((cell) => ({ owner: seat, cell })));
    $('preview').innerHTML = boardSvg({ N: r.N, walls: [], pieces }, { preview: true });
    $('setupBox').innerHTML = k < 2 ? 'Need 2 players: invite a friend or add a bot.'
      : `<b>${k} players</b> on a <b>${r.N}×${r.N}</b> field with <b>${r.pieces} shepherds</b> each${r.fixed ? ` (${r.fixed} on set spots, ${r.pieces - r.fixed} placed in snake order)` : ', all placed in snake order'}. ${r.breakOn ? 'Everyone gets <b>one wall break</b>.' : 'No wall breaks.'} ${s.turnSec ? `${s.turnSec} seconds a turn.` : 'No time limit.'}`;
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = k < 2;
    $('startBtn').textContent = k < 2 ? 'Waiting for a second player (or add a bot)' : 'Start';
    $('waitHost').classList.toggle('hidden', room.isHost);
  }

  // ---------- board ----------
  const CS = 64, M = 26;
  const toS = (st) => ({
    N: st.N,
    walls: new Map((st.walls || []).map(([a, b, s]) => [D.ekey(a, b), s])),
    pieces: st.pieces.map((p) => ({ ...p })),
    breakOn: !!st.breakOn,
    breaksUsed: (st.breaksUsed || []).slice(),
  });
  const cx = (N, c) => M + (c % N) * CS + CS / 2;
  const cy = (N, c) => M + Math.floor(c / N) * CS + CS / 2;
  // The line between two neighbouring cells.
  function edgeLine(N, a, b) {
    if (a > b) [a, b] = [b, a];
    const r = Math.floor(a / N), c = a % N;
    if (b === a + 1) return [M + (c + 1) * CS, M + r * CS, M + (c + 1) * CS, M + (r + 1) * CS];
    return [M + c * CS, M + (r + 1) * CS, M + (c + 1) * CS, M + (r + 1) * CS];
  }
  const hash = (n) => { let x = (n * 2654435761) >>> 0; x ^= x >>> 15; return (x % 1000) / 1000; };

  // Draw the field. ui: { preview, sel, to, brk, brkMode, reach, slots, place, active, last }.
  function boardSvg(st, ui = {}) {
    const S = st.walls instanceof Map ? st : toS(st);
    const { N } = S;
    const W = N * CS + 2 * M;
    const p = A.nextId();
    const reg = D.regions(S);
    let g = '';
    // Grass, with a little variation per square.
    for (let c = 0; c < N * N; c++) {
      const x = M + (c % N) * CS, y = M + Math.floor(c / N) * CS;
      const h = hash(c + 7);
      g += `<rect x="${x}" y="${y}" width="${CS}" height="${CS}" fill="hsl(${96 + h * 8} ${38 + h * 6}% ${39 + h * 3}%)"/>`;
      if (h > 0.62) g += `<path d="M${x + 14 + h * 30} ${y + 44} l2 -7 l2 7 M${x + 36 - h * 10} ${y + 22} l2 -6 l2 6" stroke="#2f5a22" stroke-width="1.4" fill="none" opacity=".6"/>`;
    }
    for (let i = 1; i < N; i++) g += `<path d="M${M + i * CS} ${M}v${N * CS}M${M} ${M + i * CS}h${N * CS}" stroke="#2b4a20" stroke-width="1" stroke-dasharray="3 5" opacity=".55"/>`;
    // Pastures and fallow ground.
    let labels = '';
    for (const r of reg.list) {
      if (r.owner === -2 || (r.owner === -1 && r.cells.length === N * N)) continue;
      const fill = r.owner >= 0 ? `url(#${p}hatch${r.owner})` : `url(#${p}fallow)`;
      for (const c of r.cells) g += `<rect x="${M + (c % N) * CS}" y="${M + Math.floor(c / N) * CS}" width="${CS}" height="${CS}" fill="${fill}"/>`;
      const c0 = r.cells[0];
      const lx = M + (c0 % N) * CS + 6, ly = M + Math.floor(c0 / N) * CS + 6;
      const txt = r.owner >= 0 ? String(r.cells.length) : '0';
      labels += `<g><rect x="${lx}" y="${ly}" width="${10 + txt.length * 8}" height="18" rx="9" fill="${r.owner >= 0 ? PC[r.owner] : '#6b4f2a'}" stroke="#0006"/><text x="${lx + 5 + txt.length * 4}" y="${ly + 13}" text-anchor="middle" font-size="12" font-weight="700" fill="#fff" font-family="Space Grotesk, sans-serif">${txt}</text></g>`;
    }
    // Last move: path walked, wall broken.
    const last = ui.last;
    if (last && last.path && last.path.length > 1) {
      g += `<polyline points="${last.path.map((c) => `${cx(N, c)},${cy(N, c)}`).join(' ')}" fill="none" stroke="${PC[last.seat]}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="2 9" opacity=".9"/>`;
    }
    if (last && last.place != null) g += `<circle cx="${cx(N, last.place)}" cy="${cy(N, last.place)}" r="27" fill="none" stroke="${PC[last.seat]}" stroke-width="3" stroke-dasharray="4 4"/>`;
    // Coordinates.
    let coords = '';
    if (!ui.preview) {
      for (let i = 0; i < N; i++) {
        coords += `<text x="${M + i * CS + CS / 2}" y="${M - 9}" text-anchor="middle" font-size="12" fill="#cfd8bf" opacity=".75" font-family="Space Grotesk, sans-serif">${String.fromCharCode(65 + i)}</text>`;
        coords += `<text x="${M - 13}" y="${M + i * CS + CS / 2 + 4}" text-anchor="middle" font-size="12" fill="#cfd8bf" opacity=".75" font-family="Space Grotesk, sans-serif">${i + 1}</text>`;
      }
    }
    // Walls: the rim, then built walls.
    let walls = '';
    const R = M + N * CS;
    walls += A.wall(p, M, M, R, M, 12, -1) + A.wall(p, M, R, R, R, 12, -1) + A.wall(p, M, M, M, R, 12, -1) + A.wall(p, R, M, R, R, 12, -1);
    const lastKey = last && last.wall ? D.ekey(last.wall[0], last.wall[1]) : null;
    for (const [k, seat] of S.walls) {
      if (ui.brk && k === ui.brk) continue;
      const [a, b] = D.ends(k);
      const [x1, y1, x2, y2] = edgeLine(N, a, b);
      walls += A.wall(p, x1, y1, x2, y2, 10, seat, { cls: k === lastKey ? 'new' : '' });
    }
    if (last && last.broke) {
      const [x1, y1, x2, y2] = edgeLine(N, last.broke[0], last.broke[1]);
      walls += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#ff8c7a" stroke-width="6" stroke-dasharray="4 5" opacity=".8"/>`;
    }
    if (ui.brk) {
      const [a, b] = D.ends(ui.brk);
      const [x1, y1, x2, y2] = edgeLine(N, a, b);
      walls += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#ff6b57" stroke-width="7" stroke-dasharray="5 4"/>`;
    }
    // Reach dots, placement dots.
    let dots = '';
    if (ui.reach) for (const c of ui.reach) {
      if (c === ui.to) continue;
      dots += `<circle class="dot" cx="${cx(N, c)}" cy="${cy(N, c)}" r="${c === S.pieces[ui.sel]?.cell ? 26 : 9}" fill="${c === S.pieces[ui.sel]?.cell ? 'none' : '#fff8d6'}" stroke="#fff8d6" stroke-width="2.5" opacity=".8"${c === S.pieces[ui.sel]?.cell ? ' stroke-dasharray="3 5"' : ''}/>`;
    }
    if (ui.place) for (let c = 0; c < N * N; c++) if (!S.pieces.some((x) => x.cell === c)) dots += `<circle class="dot" cx="${cx(N, c)}" cy="${cy(N, c)}" r="7" fill="#fff8d6" opacity=".55"/>`;
    // Shepherds.
    let men = '';
    S.pieces.forEach((pc, i) => {
      if (pc.cell < 0) return;
      const moving = ui.sel === i && ui.to != null && ui.to !== pc.cell;
      const x = cx(N, pc.cell), y = cy(N, pc.cell);
      if (ui.sel === i) men += `<circle cx="${x}" cy="${y}" r="29" fill="#fff8d6" opacity=".22" stroke="#fff8d6" stroke-width="3"/>`;
      else if (ui.active && ui.active.includes(i)) men += `<circle class="pulse" cx="${x}" cy="${y}" r="28" fill="none" stroke="#fff8d6" stroke-width="3"/>`;
      const safe = reg.list[reg.of[pc.cell]].owner >= 0;
      men += A.shepherd(p, pc.owner, x, y + 2, 46, { cls: moving ? 'ghost' : safe && !ui.preview ? 'safe' : '' });
    });
    if (ui.to != null && ui.sel != null && ui.to !== S.pieces[ui.sel].cell) men += A.shepherd(p, S.pieces[ui.sel].owner, cx(N, ui.to), cy(N, ui.to) + 2, 46);
    // Click targets.
    let hits = '';
    if (!ui.preview) for (let c = 0; c < N * N; c++) hits += `<rect class="hit" data-cell="${c}" x="${M + (c % N) * CS}" y="${M + Math.floor(c / N) * CS}" width="${CS}" height="${CS}" fill="transparent"/>`;
    // Wall slots around the chosen square, or walls that can be broken.
    let slots = '';
    for (const sl of ui.slots || []) {
      const [x1, y1, x2, y2] = sl.line;
      const h = y1 === y2;
      const x = h ? x1 + 4 : x1 - 11, y = h ? y1 - 11 : y1 + 4, w = h ? CS - 8 : 22, hh = h ? 22 : CS - 8;
      const col = sl.kind === 'brk' ? '#ff6b57' : PC[ui.seat] || '#fff';
      slots += `<g class="${sl.kind === 'brk' ? 'brk' : 'slot'}" data-${sl.kind === 'brk' ? 'brk' : 'slot'}="${sl.dir}"><rect x="${x - 6}" y="${y - 6}" width="${w + 12}" height="${hh + 12}" fill="transparent"/><rect class="sv" x="${x}" y="${y}" width="${w}" height="${hh}" rx="8" fill="${col}" opacity=".6" stroke="#fff" stroke-width="2" stroke-dasharray="5 4"/></g>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${W}">${A.defs(p)}
      <rect x="0" y="0" width="${W}" height="${W}" rx="14" fill="#3d5a2c"/>
      ${g}${coords}${walls}${labels}${dots}${men}${hits}${slots}</svg>`;
  }

  // ---------- game ----------
  const g = () => room && room.game;
  const serverNow = () => Date.now() + offset;
  const nm = (i) => (i === g().me ? 'You' : g().players[i].name);
  const secsLeft = (t) => (t == null ? null : Math.max(0, Math.ceil((t - serverNow()) / 1000)));
  const clock = (t) => (t ? `<span class="clock" data-end="${t}">${secsLeft(t)}</span>` : '');
  let ui = { key: '', sel: null, to: null, brkMode: false, brk: null };

  function myTurn(st) { return st.me >= 0 && st.turn === st.me && (st.phase === 'place' || st.phase === 'play'); }

  function banner(st) {
    if (st.phase === 'over') return { cls: 'go', html: 'The field is settled' };
    const who = st.turn >= 0 ? st.players[st.turn] : null;
    if (st.phase === 'place') {
      if (myTurn(st)) return { cls: 'go', html: `Your turn: place a shepherd on any empty square ${clock(st.actAt)}` };
      return { cls: '', html: `${esc(who.name)} is placing a shepherd… ${clock(st.actAt)}` };
    }
    if (myTurn(st)) return { cls: 'go', html: `Your turn: move a shepherd 0 to 2 squares, then build a wall ${clock(st.actAt)}` };
    return { cls: '', html: `${esc(who.name)} is moving… ${clock(st.actAt)}` };
  }

  function renderBoard(st) {
    const S = toS(st);
    const N = S.N;
    const key = `${st.phase}:${st.moveNo}:${st.turn}:${st.placeLeft}`;
    if (key !== ui.key) ui = { key, sel: null, to: null, brkMode: false, brk: null };
    const mine = myTurn(st);
    const view = { last: st.lastMove, seat: st.me };
    let hint = '';
    let buttons = '';
    if (mine && st.phase === 'place') {
      view.place = true;
      hint = 'Tap an empty square to place a shepherd.';
    } else if (mine && st.phase === 'play') {
      const active = D.activePieces(S, st.me);
      if (active.length === 1 && ui.sel == null) ui.sel = active[0];
      view.active = active;
      if (ui.sel != null) {
        view.sel = ui.sel;
        let W = S;
        if (ui.brk) {
          W = D.clone(S);
          const c = S.pieces[ui.sel].cell;
          W.walls.delete(D.ekey(c, D.step(N, c, ui.brk)));
          view.brk = D.ekey(c, D.step(N, c, ui.brk));
        }
        view.reach = [...D.reach(W, ui.sel).keys()];
        if (ui.brkMode && !ui.brk) {
          const c = S.pieces[ui.sel].cell;
          view.slots = D.breakable(S, ui.sel).map((dir) => ({ kind: 'brk', dir, line: edgeLine(N, c, D.step(N, c, dir)) }));
          view.reach = null;
          hint = 'Tap a wall next to the shepherd to knock it down.';
        } else if (ui.to != null) {
          view.to = ui.to;
          const M2 = D.clone(W);
          M2.pieces[ui.sel].cell = ui.to;
          view.slots = D.openSides(M2, ui.to).map((dir) => ({ kind: 'slot', dir, line: edgeLine(N, ui.to, D.step(N, ui.to, dir)) }));
          hint = view.slots.length ? 'Now tap a side to build your wall.' : 'No open side there: pick another square.';
        } else hint = 'Tap a marked square to move there (tap the shepherd itself to stay put).';
        const canB = st.breakOn && !st.breaksUsed[st.me] && D.breakable(S, ui.sel).length;
        if (canB) buttons += `<button id="brkBtn" class="${ui.brkMode ? 'on' : ''}">${ui.brk ? 'Wall break chosen' : ui.brkMode ? 'Cancel break' : 'Break a wall (1 left)'}</button>`;
        if (active.length > 1 || ui.to != null || ui.brkMode) buttons += '<button id="cancelBtn">Cancel</button>';
      } else hint = 'Tap one of your glowing shepherds.';
    } else if (st.phase === 'over') {
      hint = st.endReason === 'stuck' ? 'Nobody could move any more.' : 'No area is shared any more.';
    } else if (st.me < 0) hint = 'You are watching this game.';
    else hint = st.phase === 'place' ? 'Shepherds are being placed.' : 'Wait for your turn. Pastures you close off are hatched in your colour.';
    $('board').innerHTML = boardSvg(S, view);
    const legend = `<div class="legend"><span><i style="background:repeating-linear-gradient(35deg, ${PC[Math.max(0, st.me)]}88 0 3px, ${PC[Math.max(0, st.me)]}44 3px 10px)"></i>Pasture (number = squares)</span><span><i style="background:#8a6b3f99"></i>Closed, empty: nobody's</span></div>`;
    $('actionBar').innerHTML = `<span class="hint">${hint}</span>${buttons}${st.phase === 'over' || !mine ? legend : ''}`;
    const bb = $('brkBtn');
    if (bb) bb.onclick = () => { if (ui.brk || ui.brkMode) { ui.brk = null; ui.brkMode = false; } else ui.brkMode = true; ui.to = null; renderBoard(st); };
    const cb = $('cancelBtn');
    if (cb) cb.onclick = () => { const active = D.activePieces(S, st.me); ui = { key: ui.key, sel: active.length === 1 ? active[0] : null, to: null, brkMode: false, brk: null }; renderBoard(st); };
  }

  $('board').addEventListener('click', (e) => {
    const st = g();
    if (!st || !myTurn(st)) return;
    const S = toS(st);
    const slot = e.target.closest('[data-slot]');
    if (slot && ui.sel != null && ui.to != null) {
      socket.emit('move', { piece: ui.sel, to: ui.to, wall: slot.dataset.slot, brk: ui.brk });
      return;
    }
    const brk = e.target.closest('[data-brk]');
    if (brk && ui.sel != null) { ui.brk = brk.dataset.brk; ui.brkMode = false; ui.to = null; renderBoard(st); return; }
    const hit = e.target.closest('[data-cell]');
    if (!hit) return;
    const cell = Number(hit.dataset.cell);
    if (st.phase === 'place') {
      if (S.pieces.some((p) => p.cell === cell)) return toast('That square is taken');
      socket.emit('place', { cell });
      return;
    }
    const pi = S.pieces.findIndex((p) => p.cell === cell);
    const active = D.activePieces(S, st.me);
    if (pi >= 0 && pi !== ui.sel && S.pieces[pi].owner === st.me) {
      if (!active.includes(pi)) return toast('That shepherd is safe in its pasture');
      ui.sel = pi; ui.to = null; ui.brk = null; ui.brkMode = false;
      renderBoard(st); return;
    }
    if (ui.sel == null || ui.brkMode) return;
    let W = S;
    if (ui.brk) { W = D.clone(S); const c = S.pieces[ui.sel].cell; W.walls.delete(D.ekey(c, D.step(S.N, c, ui.brk))); }
    if (D.reach(W, ui.sel).has(cell)) { ui.to = cell; renderBoard(st); }
    else toast('Shepherds move up to 2 squares, not through walls or others');
  });

  function renderScores(st) {
    const sc = st.final || st.players.map((p) => ({ area: p.area, largest: p.largest }));
    const S = toS(st);
    const head = `<tr><th></th><th>Land</th><th>Largest</th><th>In play</th>${st.breakOn ? '<th>Break</th>' : ''}</tr>`;
    const rows = st.players.map((p, i) => {
      const own = S.pieces.filter((x) => x.owner === i);
      const act = st.phase === 'play' ? D.activePieces(S, i).length : own.length;
      const win = st.winners && st.winners.includes(i);
      return `<tr class="${st.turn === i ? 'turn' : ''}${win ? ' win' : ''}${p.online ? '' : ' off'}"><td class="nm">${pawn(i, 24)}${esc(nm(i))}${p.bot ? ' <span class="muted small">bot</span>' : ''}</td><td class="big">${sc[i].area}</td><td>${sc[i].largest}</td><td>${act}/${own.length}</td>${st.breakOn ? `<td>${st.breaksUsed[i] ? '0' : '1'}</td>` : ''}</tr>`;
    }).join('');
    $('scores').innerHTML = `<table class="ptab">${head}${rows}</table>`;
    $('fieldInfo').textContent = `${st.N}×${st.N} · ${st.rules.pieces} each`;
  }

  function renderGame() {
    const st = g();
    const b = banner(st);
    $('banner').className = `banner ${b.cls}`;
    $('banner').innerHTML = b.html;
    renderBoard(st);
    renderScores(st);
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<div class="l"><span class="h">${l.n || '·'}</span>${esc(l.text)}</div>`).join('');
    const over = st.phase === 'over';
    $('overBox').classList.toggle('hidden', !over);
    if (over) {
      const w = st.winners || [];
      const best = st.final[w[0]];
      $('winner').textContent = w.length > 1 ? `Tie: ${w.map(nm).join(' & ')}` : w[0] === st.me ? 'You win!' : `${st.players[w[0]].name} wins`;
      const tieBreak = st.final.filter((x) => x.area === best.area).length > w.length;
      $('overWhy').textContent = `${best.area} squares${tieBreak ? `, and the larger single pasture (${best.largest})` : ''}.`;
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
