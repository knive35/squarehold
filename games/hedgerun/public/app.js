'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/hedgerun');
  const KEY = 'hrd';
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
    { animal: 'Fox', c: '#e4572e', body: '#e8742a', light: '#fff3e6' },
    { animal: 'Hare', c: '#2d7dd2', body: '#c9a27a', light: '#f6ebdc' },
    { animal: 'Badger', c: '#6b3fa0', body: '#5d6168', light: '#f2f2f2' },
    { animal: 'Wren', c: '#2f8f55', body: '#8a5a3a', light: '#e9d5b8' },
  ];
  const P = 1.26, G = 0.26; // square pitch and path width
  // An animal token centred at 0,0 with radius ~.4.
  function token(side) {
    const s = SIDE[side];
    const ears = {
      Fox: `<path d="M-.3,-.18 L-.24,-.46 L-.08,-.3 Z M.3,-.18 L.24,-.46 L.08,-.3 Z" fill="${s.body}" stroke="#7a3410" stroke-width=".02"/><path d="M-.25,-.23 L-.22,-.38 L-.14,-.3 Z M.25,-.23 L.22,-.38 L.14,-.3 Z" fill="#3a1a08"/>`,
      Hare: `<ellipse cx="-.11" cy="-.42" rx=".07" ry=".2" fill="${s.body}" stroke="#7a5a3a" stroke-width=".02"/><ellipse cx=".11" cy="-.42" rx=".07" ry=".2" fill="${s.body}" stroke="#7a5a3a" stroke-width=".02"/><ellipse cx="-.11" cy="-.42" rx=".03" ry=".13" fill="#f2b8b8"/><ellipse cx=".11" cy="-.42" rx=".03" ry=".13" fill="#f2b8b8"/>`,
      Badger: `<circle cx="-.22" cy="-.24" r=".08" fill="#2b2d31"/><circle cx=".22" cy="-.24" r=".08" fill="#2b2d31"/>`,
      Wren: `<path d="M0,-.34 q.06,-.12 .16,-.12 q-.06,.06 -.04,.12 Z" fill="${s.body}"/>`,
    }[s.animal];
    const face = {
      Fox: `<path d="M-.24,0 Q0,.32 .24,0 Q0,.12 -.24,0 Z" fill="${s.light}"/>`,
      Hare: `<ellipse cx="0" cy=".1" rx=".14" ry=".1" fill="${s.light}"/>`,
      Badger: `<path d="M-.06,-.3 L.06,-.3 L.05,.08 L-.05,.08 Z" fill="${s.light}"/><path d="M-.26,-.12 Q-.18,.1 -.1,.06 M.26,-.12 Q.18,.1 .1,.06" stroke="${s.light}" stroke-width=".06" fill="none"/>`,
      Wren: `<path d="M.18,.02 L.36,.06 L.18,.1 Z" fill="#f0a020"/><ellipse cx="-.02" cy=".14" rx=".16" ry=".1" fill="${s.light}"/>`,
    }[s.animal];
    return `<ellipse cx="0" cy=".33" rx=".3" ry=".07" fill="#0004"/>
      ${ears}
      <circle r=".3" fill="${s.body}" stroke="${s.c}" stroke-width=".07"/>
      ${face}
      <circle cx="-.1" cy="-.05" r=".04" fill="#1a1a1a"/><circle cx=".1" cy="-.05" r=".04" fill="#1a1a1a"/>
      <circle cx="-.09" cy="-.065" r=".012" fill="#fff"/><circle cx=".11" cy="-.065" r=".012" fill="#fff"/>
      ${s.animal === 'Wren' ? '' : '<ellipse cx="0" cy=".07" rx=".045" ry=".032" fill="#1a1a1a"/>'}`;
  }
  let uid = 0;
  const uniq = (svg, p) => svg.replace(/id="/g, `id="${p}`).replace(/url\(#/g, `url(#${p}`);
  const icon = (side, px = 30) => `<svg viewBox="-.5 -.6 1 1.05" width="${px}" height="${px}">${uniq(token(side), `ic${uid++}`)}</svg>`;
  const defs = `<defs>
    <linearGradient id="lawn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd16f"/><stop offset="1" stop-color="#6fb653"/></linearGradient>
    <linearGradient id="lawn2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#84c866"/><stop offset="1" stop-color="#66aa4b"/></linearGradient>
    <linearGradient id="hedge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3f8a3a"/><stop offset="1" stop-color="#1f5a24"/></linearGradient>
    <pattern id="gravel" width=".3" height=".3" patternUnits="userSpaceOnUse"><rect width=".3" height=".3" fill="#c7a878"/><circle cx=".08" cy=".1" r=".03" fill="#b0905f"/><circle cx=".22" cy=".22" r=".025" fill="#dcc298"/></pattern>
  </defs>`;
  // Rect of a hedge at anchor (x, y).
  const hedgeRect = (w) => (w.o === 'h'
    ? { x: w.x * P - 0.04, y: (w.y + 1) * P - G, w: 2 * P - G + 0.08, h: G }
    : { x: (w.x + 1) * P - G, y: w.y * P - 0.04, w: G, h: 2 * P - G + 0.08 });
  function hedge(w, col, ghost) {
    const r = hedgeRect(w);
    const along = w.o === 'h' ? r.w : r.h, k = Math.round(along / 0.22);
    let bumps = '';
    for (let i = 0; i <= k; i++) {
      const t = (i / k) * along;
      const cx = w.o === 'h' ? r.x + t : r.x + r.w / 2, cy = w.o === 'h' ? r.y + r.h / 2 : r.y + t;
      bumps += `<circle cx="${cx}" cy="${cy}" r="${0.15 + ((i * 7) % 3) * 0.015}" fill="url(#hedge)"/>`;
      if (col && i % 3 === 1) bumps += `<circle cx="${cx + 0.04}" cy="${cy - 0.05}" r=".035" fill="${col}"/>`;
    }
    return `<g class="${ghost ? 'ghost' : ''}" opacity="${ghost ? 0.6 : 1}"><rect x="${r.x}" y="${r.y + 0.05}" width="${r.w}" height="${r.h}" rx="${G / 2}" fill="#0003"/><rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${G / 2}" fill="url(#hedge)" ${ghost === 'bad' ? 'stroke="#e74c3c" stroke-width=".06"' : ''}/>${bumps}</g>`;
  }
  // Goal edge for a side: 0 top, 1 bottom, 2 right, 3 left.
  function goalBand(side, n) {
    const span = n * P - G, t = 0.16, c = SIDE[side].c;
    const r = side === 0 ? [0, -0.32, span, t] : side === 1 ? [0, span + 0.16, span, t] : side === 2 ? [span + 0.16, 0, t, span] : [-0.32, 0, t, span];
    return `<rect x="${r[0]}" y="${r[1]}" width="${r[2]}" height="${r[3]}" rx=".08" fill="${c}"/>`;
  }
  function drawGarden(st, opts = {}) {
    const n = st.n, span = n * P - G, pad = 0.6;
    let h = defs + `<rect x="${-pad}" y="${-pad}" width="${span + 2 * pad}" height="${span + 2 * pad}" rx=".5" fill="#2f6b3a"/>
      <rect x="-.22" y="-.22" width="${span + 0.44}" height="${span + 0.44}" rx=".25" fill="url(#gravel)"/>`;
    for (const p of st.players) h += goalBand(p.side, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      h += `<rect x="${x * P}" y="${y * P}" width="1" height="1" rx=".14" fill="url(#${(x + y) % 2 ? 'lawn2' : 'lawn'})"/>`;
      if ((x * 7 + y * 3) % 5 === 0) h += `<path d="M${x * P + 0.25},${y * P + 0.75} l.04,-.12 l.04,.12 M${x * P + 0.62},${y * P + 0.35} l.03,-.1 l.03,.1" stroke="#4f9a3c" stroke-width=".025" fill="none"/>`;
    }
    for (const p of st.players) {
      const gx = p.side === 0 ? null : p.side === 1 ? null : p.side === 2 ? n - 1 : 0;
      const gy = p.side === 0 ? 0 : p.side === 1 ? n - 1 : null;
      for (let k = 0; k < n; k++) {
        const x = gx ?? k, y = gy ?? k;
        h += `<rect x="${x * P}" y="${y * P}" width="1" height="1" rx=".14" fill="${SIDE[p.side].c}" opacity=".13"/>`;
      }
    }
    if (opts.steps) for (const m of opts.steps) h += `<rect class="step" data-x="${m.x}" data-y="${m.y}" x="${m.x * P + 0.06}" y="${m.y * P + 0.06}" width=".88" height=".88" rx=".12"/>`;
    const lm = st.lastMove;
    if (lm && lm.kind === 'move') h += `<circle cx="${lm.from[0] * P + 0.5}" cy="${lm.from[1] * P + 0.5}" r=".1" fill="${SIDE[st.players[lm.seat].side].c}" opacity=".5"/>`;
    for (const w of st.walls) h += hedge(w, SIDE[st.players[w.by]?.side ?? 0].c, false);
    if (lm && lm.kind === 'wall') { const r = hedgeRect(lm.wall); h += `<rect x="${r.x - 0.05}" y="${r.y - 0.05}" width="${r.w + 0.1}" height="${r.h + 0.1}" rx="${G}" fill="none" stroke="#fff" stroke-width=".05" stroke-dasharray=".12 .08"/>`; }
    if (opts.ghost) h += hedge(opts.ghost.w, null, opts.ghost.bad ? 'bad' : 'ok');
    st.players.forEach((p, i) => {
      h += `<g class="pawn" style="transform: translate(${p.x * P + 0.5}px, ${p.y * P + 0.5}px)"><g transform="scale(1.05)">${token(p.side)}</g>${st.turn === i && st.phase === 'play' ? `<circle r=".46" fill="none" stroke="#fff" stroke-width=".04" stroke-dasharray=".1 .07"/>` : ''}</g>`;
    });
    if (opts.grooves) {
      for (let y = 0; y < n - 1; y++) for (let x = 0; x < n; x++) h += `<rect class="groove" data-o="h" data-x="${Math.min(x, n - 2)}" data-y="${y}" x="${x * P}" y="${(y + 1) * P - G - 0.06}" width="1" height="${G + 0.12}"/>`;
      for (let x = 0; x < n - 1; x++) for (let y = 0; y < n; y++) h += `<rect class="groove" data-o="v" data-x="${x}" data-y="${Math.min(y, n - 2)}" x="${(x + 1) * P - G - 0.06}" y="${y * P}" width="${G + 0.12}" height="1"/>`;
    }
    return { svg: h, box: `${-pad} ${-pad} ${span + 2 * pad} ${span + 2 * pad}` };
  }

  // ---------- lobby ----------
  const parseOpt = (v) => (/^\d+$/.test(v) ? Number(v) : v);
  for (const s of document.querySelectorAll('#hostSettings select')) s.onchange = () => socket.emit('settings', { [s.dataset.opt]: parseOpt(s.value) });
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');
  const seatSides = (k) => (k === 2 ? [0, 1] : k === 3 ? [0, 2, 1] : [0, 2, 1, 3]);
  const hedgesFor = (k, size, pick) => (pick !== 'auto' ? pick : Math.round((k === 2 ? 10 : 5) * ((size - 1) / 8)));

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    const s = room.settings;
    const online = room.people.filter((p) => p.online);
    const humans = Math.min(4, online.length);
    const bots = Math.min(s.bots, 4 - humans);
    let k = humans + bots;
    const short = k < 2;
    if (short) k = 2;
    const sides = seatSides(k);
    let seat = 0;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => {
      const playing = p.online && seat < 4;
      const side = playing ? sides[seat++] : -1;
      return `<li class="${p.online ? '' : 'off'}">${side >= 0 && side !== undefined ? icon(side, 26) : ''}${esc(p.name)}${i === room.me ? ' (you)' : ''}<span class="tag">${p.isHost ? 'Host · ' : ''}${side >= 0 && side !== undefined ? SIDE[side].animal : 'Watching'}</span></li>`;
    }).join('') + [...Array(short ? 0 : bots)].map((_, b) => { const side = sides[humans + b]; return `<li>${icon(side, 26)}Bot ${b + 1}<span class="tag">${SIDE[side].animal} · ${s.botLevel === 'hard' ? 'crafty' : 'easy-going'}</span></li>`; }).join('');
    for (const sel of document.querySelectorAll('#hostSettings select')) { sel.value = String(s[sel.dataset.opt]); sel.disabled = !room.isHost; }
    const n = s.size, mid = (n - 1) / 2;
    const players = sides.map((side) => ({ side, x: side === 0 || side === 1 ? mid : side === 2 ? 0 : n - 1, y: side === 0 ? n - 1 : side === 1 ? 0 : mid }));
    const pv = drawGarden({ n, players, walls: [], phase: 'lobby', turn: -1 });
    $('preview').setAttribute('viewBox', pv.box);
    $('preview').innerHTML = uniq(pv.svg, 'pv');
    $('castBox').innerHTML = short ? 'Need 2 runners: invite a friend or add a bot.'
      : `<b>${k} runners</b> on a ${n} × ${n} garden, <b>${hedgesFor(k, n, s.hedges)} hedges</b> each. First to the far side wins.`;
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = short;
    $('startBtn').textContent = short ? 'Waiting for a second runner (or add a bot)' : 'Start the race';
    $('waitHost').classList.toggle('hidden', room.isHost);
  }

  // ---------- game ----------
  const g = () => room && room.game;
  const myTurn = () => g() && g().phase === 'play' && room.seat >= 0 && g().turn === room.seat;
  let ghost = null, armed = null; // previewed hedge; armed = tapped once on touch
  const sameW = (a, b) => a && b && a.x === b.x && a.y === b.y && a.o === b.o;
  // Quick client-side check (overlap / crossing); the server also checks paths.
  function clash(w) {
    return g().walls.some((v) => (v.x === w.x && v.y === w.y) || (v.o === w.o && (w.o === 'h' ? v.y === w.y && Math.abs(v.x - w.x) === 1 : v.x === w.x && Math.abs(v.y - w.y) === 1)));
  }

  function renderBoard() {
    const st = g();
    const mine = myTurn();
    const me = mine ? st.players[room.seat] : null;
    const b = drawGarden(st, { steps: mine ? st.moves : [], grooves: mine && me.hedges > 0, ghost: mine && ghost ? { w: ghost, bad: clash(ghost) } : null });
    $('board').setAttribute('viewBox', b.box);
    $('board').innerHTML = b.svg;
  }
  const grooveW = (el) => ({ x: Number(el.dataset.x), y: Number(el.dataset.y), o: el.dataset.o });
  $('board').addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !myTurn()) return;
    const gr = e.target.closest('.groove');
    const w = gr ? grooveW(gr) : null;
    if (!sameW(w, ghost) && (w || ghost)) { ghost = w; renderBoard(); }
  });
  $('board').addEventListener('pointerleave', () => { if (ghost && !armed) { ghost = null; if (g()) renderBoard(); } });
  $('board').addEventListener('click', (e) => {
    if (!myTurn()) return;
    const step = e.target.closest('.step');
    if (step) { ghost = null; armed = null; socket.emit('move', { x: Number(step.dataset.x), y: Number(step.dataset.y) }); return; }
    const gr = e.target.closest('.groove');
    if (!gr) { if (armed) { armed = null; ghost = null; renderBoard(); } return; }
    const w = grooveW(gr);
    if (clash(w)) return toast('Hedges can\'t overlap or cross');
    const touch = e.pointerType ? e.pointerType !== 'mouse' : !matchMedia('(hover: hover)').matches;
    if (touch && !sameW(armed, w)) { armed = w; ghost = w; renderBoard(); $('hint').textContent = 'Tap the same path again to plant the hedge.'; return; }
    armed = null; ghost = null;
    socket.emit('wall', w);
  });

  function renderGame() {
    const st = g();
    renderBoard();
    const P_ = st.players, cur = P_[st.turn];
    let txt;
    if (st.phase === 'over') txt = st.winner === room.seat ? 'You win the race!' : `${P_[st.winner].name} (${SIDE[P_[st.winner].side].animal}) wins!`;
    else if (myTurn()) txt = `Your turn: step or plant a hedge (${P_[room.seat].hedges} left)`;
    else txt = `${cur.name} (${SIDE[cur.side].animal}) is ${cur.bot ? 'thinking' : 'playing'}`;
    $('banner').textContent = txt;
    $('banner').className = `banner${myTurn() ? ' mine' : ''}`;
    $('banner').style.setProperty('--c', SIDE[(st.phase === 'over' ? P_[st.winner] : cur).side].c);
    if (!armed) $('hint').textContent = room.seat < 0 ? 'You are watching this race.' : myTurn() ? 'Glowing squares: where you can step. Hover over or tap a path between squares to plant a hedge.' : 'Your goal is the edge tinted in your colour.';
    $('runners').innerHTML = P_.map((p, i) => `<div class="runner${st.turn === i && st.phase === 'play' ? ' turn' : ''}" style="--c:${SIDE[p.side].c}">${icon(p.side, 34)}<div class="who"><b>${esc(p.name)}${i === room.seat ? ' (you)' : ''}</b><span class="muted small">${SIDE[p.side].animal} · ${p.hedges} hedge${p.hedges === 1 ? '' : 's'} left</span><div class="bushes">${'<span class="bush"></span>'.repeat(p.hedges)}</div></div><div class="dist">${p.dist}<small>steps to go</small></div></div>`).join('');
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

  socket.on('room', (r) => {
    offset = r.now - Date.now();
    room = r;
    $('roomTag').textContent = `Room ${r.code}`;
    $('roomTag').classList.remove('hidden');
    if (!r.game) { show('lobby'); renderLobby(); return; }
    if (!myTurn()) { ghost = null; armed = null; }
    show('gameScreen');
    renderGame();
  });

  (function loop() {
    const st = g();
    let frac = 0;
    if (st && st.phase === 'play' && st.deadline && st.turnMs) frac = Math.max(0, Math.min(1, (st.deadline - (Date.now() + offset)) / st.turnMs));
    $('timerBar').style.width = `${frac * 100}%`;
    requestAnimationFrame(loop);
  })();
})();
