'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/nightheist');
  const KEY = 'nht';
  let room = null;
  let offset = 0;
  let autoRejoin = false;
  let path = [];          // thief's planned steps
  let pick = null;        // police: chosen corner
  let channel = 'all';
  let seenRound = -1;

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

  // ---------- drawing ----------
  const TEAM = ['#ff4d5a', '#4d8dff', '#2ec4a0'];
  const TEAM_NAMES = ['Red', 'Blue', 'Green'];
  const THIEF = ['#ffc93c', '#c77dff', '#ff9f43'];
  const THEMES = {
    harbor: { bg: ['#0b1c2c', '#123049'], block: '#1b3a55', roof: '#24506f', street: '#6d8ca6', glow: '#ffd27a', water: true },
    museum: { bg: ['#17131f', '#251d33'], block: '#2c2440', roof: '#3a3054', street: '#a693c9', glow: '#f3d37a' },
    canal: { bg: ['#141f17', '#1f2d22'], block: '#33402f', roof: '#475a3f', street: '#9fae8a', glow: '#ffcf6e', canal: 2.5 },
    sky: { bg: ['#0d0a22', '#2c1a52'], block: '#1f1840', roof: '#2d2560', street: '#8f7ad6', glow: '#7ee0ff', stars: true },
    casino: { bg: ['#06291f', '#0c4634'], block: '#0f5a43', roof: '#147556', street: '#d6b14a', glow: '#ff6b9a' },
  };
  // Small deterministic noise so building windows stay put between redraws.
  const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  function scenery(board, id) {
    const th = THEMES[board.theme] || THEMES.harbor;
    const W = board.width - 1, H = board.height - 1;
    let h = `<defs>
      <linearGradient id="${id}bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${th.bg[0]}"/><stop offset="1" stop-color="${th.bg[1]}"/></linearGradient>
      <radialGradient id="${id}lamp"><stop offset="0" stop-color="${th.glow}" stop-opacity=".35"/><stop offset="1" stop-color="${th.glow}" stop-opacity="0"/></radialGradient>
    </defs>
    <rect x="-40" y="-40" width="${W + 80}" height="${H + 80}" fill="${th.bg[1]}"/><rect x="-1" y="-1" width="${W + 2}" height="${H + 2}" fill="url(#${id}bg)"/>`;
    if (th.stars) for (let k = 0; k < 40; k++) h += `<circle cx="${(hash(k, 1) * (W + 2) - 1).toFixed(2)}" cy="${(hash(k, 2) * (H + 2) - 1).toFixed(2)}" r="${(0.008 + hash(k, 3) * 0.015).toFixed(3)}" fill="#fff" opacity="${(0.3 + hash(k, 4) * 0.6).toFixed(2)}"/>`;
    if (th.water) h += `<rect x="-40" y="${H + 0.45}" width="${W + 80}" height="40" fill="#0a3552"/><path d="M-1,${H + 0.6} ${[...Array(Math.ceil(W + 2) * 2)].map(() => 'q.25,-.06 .5,0').join(' ')}" stroke="#2f6d93" stroke-width=".03" fill="none"/>`;
    if (th.canal) h += `<rect x="-40" y="${th.canal - 0.22}" width="${W + 80}" height=".44" fill="#174a63"/><path d="M-1,${th.canal} ${[...Array(Math.ceil(W + 2) * 2)].map(() => 'q.25,-.05 .5,0').join(' ')}" stroke="#3d86a8" stroke-width=".025" fill="none"/>`;
    // City blocks with lit windows.
    for (let cx = 0; cx < W; cx++) {
      for (let cy = 0; cy < H; cy++) {
        if (th.canal && cy + 0.5 === th.canal) continue;
        const r = hash(cx + 7, cy + 3);
        const inset = 0.16 + r * 0.06;
        h += `<rect x="${cx + inset}" y="${cy + inset}" width="${1 - 2 * inset}" height="${1 - 2 * inset}" rx=".06" fill="${th.block}"/>`;
        h += `<rect x="${cx + inset + 0.05}" y="${cy + inset + 0.05}" width="${1 - 2 * inset - 0.1}" height="${(1 - 2 * inset) * 0.35}" rx=".04" fill="${th.roof}"/>`;
        for (let w = 0; w < 6; w++) {
          if (hash(cx * 13 + w, cy * 7 + w) < 0.55) continue;
          const wx = cx + inset + 0.08 + (w % 3) * 0.17, wy = cy + 0.5 + Math.floor(w / 3) * 0.13;
          h += `<rect x="${wx.toFixed(2)}" y="${wy.toFixed(2)}" width=".07" height=".06" fill="${th.glow}" opacity=".75"/>`;
        }
      }
    }
    return { h, th };
  }

  // Icons, centred on (0,0).
  const ICON = {
    vault: (c) => `<rect x="-.17" y="-.15" width=".34" height=".3" rx=".04" fill="#d9dde3" stroke="${c}" stroke-width=".03"/><circle r=".08" fill="none" stroke="#56606c" stroke-width=".03"/><path d="M0,-.08 L0,.08 M-.08,0 L.08,0" stroke="#56606c" stroke-width=".02"/>`,
    station: () => `<path d="M0,-.2 L.06,-.07 L.2,-.06 L.09,.03 L.13,.17 L0,.09 L-.13,.17 L-.09,.03 L-.2,-.06 L-.06,-.07 Z" fill="#ffd166" stroke="#7a5a00" stroke-width=".02"/>`,
    car: (c) => `<g><rect x="-.2" y="-.1" width=".4" height=".2" rx=".07" fill="${c}" stroke="#fff" stroke-width=".035"/><rect x="-.08" y="-.15" width=".16" height=".07" rx=".02" fill="#fff"/><rect x="-.08" y="-.15" width=".08" height=".07" fill="#ff4d5a"/><rect x="0" y="-.15" width=".08" height=".07" fill="#4d8dff"/></g>`,
    thief: (c) => `<g><circle r=".17" fill="#111" stroke="${c}" stroke-width=".04"/><rect x="-.13" y="-.05" width=".26" height=".07" rx=".03" fill="${c}"/><circle cx="-.06" cy="-.015" r=".022" fill="#111"/><circle cx=".06" cy="-.015" r=".022" fill="#111"/></g>`,
    loot: (n) => `<g><ellipse cy=".05" rx=".11" ry=".04" fill="#b8860b"/><ellipse cy=".02" rx=".11" ry=".04" fill="#e0a800"/><ellipse cy="-.01" rx=".11" ry=".04" fill="#ffd34d" stroke="#b8860b" stroke-width=".01"/>${n > 1 ? `<text y="-.07" class="lootn">${n}</text>` : ''}</g>`,
    eye: () => `<g><path d="M-.16,0 Q0,-.13 .16,0 Q0,.13 -.16,0 Z" fill="#fff" stroke="#111" stroke-width=".02"/><circle r=".05" fill="#111"/></g>`,
    cuffs: () => `<g fill="none" stroke="#e8e8e8" stroke-width=".035"><circle cx="-.07" r=".06"/><circle cx=".07" r=".06"/></g>`,
  };

  // ---------- lobby ----------
  const parseOpt = (v) => (v === 'true' ? true : v === 'false' ? false : /^\d+$/.test(v) ? Number(v) : v);
  for (const sel of document.querySelectorAll('#hostSettings select')) sel.onchange = () => socket.emit('settings', { [sel.dataset.opt]: parseOpt(sel.value) });
  $('mapPick').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-map]');
    if (b && room.isHost) socket.emit('settings', { map: b.dataset.map });
  });
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');

  function mapSvg(board, cls, id) {
    const W = board.width - 1, H = board.height - 1;
    const { h: bg, th } = scenery(board, id);
    let h = `<svg class="${cls}" viewBox="-0.7 -0.7 ${W + 1.4} ${H + 1.4}">${bg}`;
    for (const l of board.links) {
      const a = board.nodes[l.a], b = board.nodes[l.b];
      h += l.tunnel
        ? `<path d="${tunnelPath(a, b)}" class="tunnel"/>`
        : `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${th.street}" stroke-width=".09" stroke-linecap="round" opacity=".85"/>`;
    }
    for (const n of board.nodes) {
      h += `<circle cx="${n.x}" cy="${n.y}" r=".07" fill="${th.street}"/>`;
      if (n.vault) h += `<g transform="translate(${n.x} ${n.y})">${ICON.vault('#ffd166')}</g>`;
      if (n.station) h += `<g transform="translate(${n.x} ${n.y})">${ICON.station()}</g>`;
    }
    return `${h}</svg>`;
  }
  function tunnelPath(a, b) {
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1, bend = Math.min(1.2, len * 0.18);
    return `M${a.x},${a.y} Q${mx - (dy / len) * bend},${my + (dx / len) * bend} ${b.x},${b.y}`;
  }

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    const online = room.people.filter((p) => p.online).length;
    $('peopleCount').textContent = `(${online} online, 3 to 14 play)`;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => `
      <li class="${p.online ? '' : 'off'}">${esc(p.name)}${i === room.me ? ' (you)' : ''}<span class="tag">${p.isHost ? 'Host' : ''}</span></li>`).join('');
    const c = room.cast;
    $('castBox').innerHTML = c
      ? `<b>With ${c.thieves + c.police} players:</b> ${c.thieves} thie${c.thieves > 1 ? 'ves' : 'f'}, ${c.police} police in ${c.teams} squad${c.teams > 1 ? 's' : ''}${c.moles ? `, ${c.moles} secretly a mole${c.moles > 1 ? ' (one per squad)' : ''}` : ', no moles'}. Thieves need <b>${c.target}</b> loot.`
      : '<span class="muted">Need at least 3 players to start.</span>';
    const s = room.settings;
    $('mapPick').innerHTML = Object.entries(room.maps).map(([k, m]) => `<button data-map="${k}" class="${s.map === k ? 'on' : ''}" ${room.isHost ? '' : 'disabled'}>${esc(m.name)}<span class="muted small">${m.nodes.length} corners</span></button>`).join('');
    const m = room.maps[s.map];
    $('mapPreview').innerHTML = mapSvg(m, 'preview-svg', 'pv') + `<p class="small">${esc(m.blurb)}</p>`;
    for (const sel of document.querySelectorAll('#hostSettings select')) { sel.value = String(s[sel.dataset.opt]); sel.disabled = !room.isHost; }
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = online < 3;
    $('startBtn').textContent = online < 3 ? 'Waiting for 3 players' : 'Start the heist';
    $('waitHost').classList.toggle('hidden', room.isHost);
    BotLobby.render(room, socket);
  }

  // ---------- game ----------
  const g = () => room && room.game;
  const you = () => g() && g().you;
  const isThief = () => you() && you().role === 'thief';
  const isCop = () => you() && you().role === 'police';
  let ADJ = null, LINK = null;
  function prepBoard(st) {
    if (ADJ && ADJ.key === st.board.key) return;
    ADJ = st.board.nodes.map(() => new Set());
    ADJ.key = st.board.key;
    for (const l of st.board.links) { ADJ[l.a].add(l.b); ADJ[l.b].add(l.a); }
    LINK = st.board.links;
  }
  const dist = (st, from) => {
    const d = st.board.nodes.map(() => Infinity); d[from] = 0; const q = [from];
    while (q.length) { const v = q.shift(); for (const l of LINK) { if (l.tunnel) continue; const w = l.a === v ? l.b : l.b === v ? l.a : -1; if (w >= 0 && d[w] === Infinity) { d[w] = d[v] + 1; q.push(w); } } }
    return d;
  };

  function clickable() {
    const st = g(), me = you(), out = new Set();
    if (!me || st.phase === 'over') return out;
    const p = st.players[me.seat];
    if (st.phase === 'hide' && me.role === 'thief') {
      const d = dist(st, st.station);
      st.board.nodes.forEach((n) => { if (d[n.id] >= 3) out.add(n.id); });
    } else if (st.phase === 'thieves' && me.role === 'thief' && !p.caught && !st.plans[me.seat] && path.length < st.opts.thiefSpeed) {
      const from = path.length ? path[path.length - 1] : p.at;
      for (const w of ADJ[from]) if (!st.squads.some((s) => s.at === w)) out.add(w);
    } else if (st.phase === 'police' && me.role === 'police') {
      for (const v of st.reachable) out.add(v);
    }
    return out;
  }

  function renderBoard() {
    const st = g(), b = st.board, me = you();
    const W = b.width - 1, H = b.height - 1;
    const { h: bg, th } = scenery(b, 'bd');
    const can = clickable();
    let h = bg;
    // Streets and tunnels.
    for (const l of b.links) {
      const a = b.nodes[l.a], c = b.nodes[l.b];
      if (l.tunnel) h += `<path d="${tunnelPath(a, c)}" class="tunnel"/>`;
      else h += `<line x1="${a.x}" y1="${a.y}" x2="${c.x}" y2="${c.y}" stroke="#0008" stroke-width=".16" stroke-linecap="round"/><line x1="${a.x}" y1="${a.y}" x2="${c.x}" y2="${c.y}" stroke="${th.street}" stroke-width=".1" stroke-linecap="round"/>`;
    }
    // Planned thief route.
    if (isThief() && st.phase === 'thieves') {
      const p = st.players[me.seat];
      const route = st.plans[me.seat] || path;
      let prev = b.nodes[p.at];
      for (const v of route) { const n = b.nodes[v]; h += `<line x1="${prev.x}" y1="${prev.y}" x2="${n.x}" y2="${n.y}" class="route" stroke="${THIEF[thiefIndex(st, me.seat)]}"/>`; prev = n; }
    }
    // Corners.
    for (const n of b.nodes) {
      const lamp = hash(n.x + 31, n.y + 17) > 0.6;
      if (lamp) h += `<circle cx="${n.x}" cy="${n.y}" r=".45" fill="url(#bdlamp)"/>`;
      h += `<circle class="node${can.has(n.id) ? ' can' : ''}${pick === n.id ? ' picked' : ''}" data-node="${n.id}" cx="${n.x}" cy="${n.y}" r="${can.has(n.id) ? 0.17 : 0.09}" fill="${th.street}"/>`;
      h += `<text class="lab" x="${n.x + 0.13}" y="${n.y - 0.13}">${n.label}</text>`;
      if (n.place) h += `<text class="place" x="${n.x}" y="${n.y + 0.33}">${esc(n.place)}</text>`;
      if (n.vault) h += `<g transform="translate(${n.x - 0.24} ${n.y + 0.02}) scale(.8)" pointer-events="none">${ICON.vault(st.alarms.some((a) => a.node === n.id) ? '#ff4d5a' : '#ffd166')}</g>`;
      if (n.station) h += `<g transform="translate(${n.x - 0.24} ${n.y + 0.02})" pointer-events="none">${ICON.station()}</g>`;
    }
    // Loot (thieves' side only).
    if (st.loot) st.loot.forEach((n, v) => { if (n > 0 && !b.nodes[v].vault) { const nd = b.nodes[v]; h += `<g transform="translate(${nd.x + 0.2} ${nd.y + 0.16})" pointer-events="none">${ICON.loot(n)}</g>`; } });
    // Alarms.
    for (const a of st.alarms) { const n = b.nodes[a.node]; h += `<circle cx="${n.x}" cy="${n.y}" r=".4" class="alarm"/>`; }
    // Search results my squad can see.
    for (const r of st.reports) {
      if (r.round < st.round - 3 && st.phase !== 'over') continue;
      const n = b.nodes[r.node];
      if (r.action === 'search' && r.found) {
        const txt = r.found.length ? r.found.map((x) => `R${x}`).join(' ') : 'no tracks';
        h += `<g pointer-events="none" transform="translate(${n.x} ${n.y - 0.32})"><rect x="-.4" y="-.11" width=".8" height=".2" rx=".1" fill="${TEAM[r.team]}" opacity=".92"/><text class="tag" y=".01">${r.found.includes(r.round) ? 'HERE NOW!' : txt}</text></g>`;
      }
    }
    // Sightings.
    for (const s of st.sightings.filter((x) => x.round >= st.round - 2 || st.phase === 'over')) {
      const n = b.nodes[s.node];
      h += `<g pointer-events="none" transform="translate(${n.x - 0.22} ${n.y - 0.22})">${ICON.eye()}<text class="tag dark" y=".25">R${s.round}</text></g>`;
    }
    // Thieves.
    st.players.forEach((p, i) => {
      if (p.role !== 'thief' || p.at === null || p.at === undefined) return;
      const n = b.nodes[p.at], k = thiefIndex(st, i);
      h += `<g pointer-events="none" transform="translate(${n.x + (k - 1) * 0.12} ${n.y})" class="${p.caught ? 'caught' : ''}">${ICON.thief(THIEF[k])}${p.caught ? ICON.cuffs() : ''}</g>`;
    });
    // Squads, nudged apart when they share a corner.
    st.squads.forEach((s, t) => {
      const n = b.nodes[s.at];
      const same = st.squads.filter((x) => x.at === s.at).length;
      const k = st.squads.slice(0, t).filter((x) => x.at === s.at).length;
      const dx = same > 1 ? (k - (same - 1) / 2) * 0.3 : 0;
      h += `<g pointer-events="none" transform="translate(${n.x + dx} ${n.y + 0.02})">${ICON.car(TEAM[t])}</g>`;
    });
    // My squad's votes.
    if (st.phase === 'police' && isCop()) {
      for (const [c, v] of Object.entries(st.votes)) {
        const n = b.nodes[v.to];
        h += `<text class="vote" x="${n.x}" y="${n.y + 0.5}">${esc(st.players[c].name.slice(0, 8))}: ${v.action === 'arrest' ? '⛓' : '🔍'}</text>`;
      }
    }
    const svg = $('board');
    svg.setAttribute('viewBox', `-0.7 -0.7 ${W + 1.4} ${H + 1.4}`);
    svg.innerHTML = h;
  }
  const thiefIndex = (st, i) => st.players.slice(0, i).filter((p) => p.role === 'thief').length;

  $('board').addEventListener('click', (e) => {
    const c = e.target.closest('.node.can');
    if (!c) return;
    const v = Number(c.dataset.node), st = g();
    if (st.phase === 'hide') socket.emit('hide', { v });
    else if (st.phase === 'thieves') { path.push(v); renderGame(); }
    else if (st.phase === 'police') { pick = v; renderGame(); }
  });

  function roleCard() {
    const st = g(), me = you();
    const box = $('roleCard');
    if (!me) { box.className = 'role-card watch'; box.innerHTML = '<b>Watching</b><span>You joined after the start.</span>'; return; }
    const p = st.players[me.seat];
    if (me.role === 'thief') {
      box.className = 'role-card thief';
      box.innerHTML = `<span class="kicker">Your role</span><b>THIEF</b><span>${p.caught ? 'You were arrested.' : `Loot carried: ${p.loot}`}. Your inside help: ${moleNames(st) || 'none'}.</span>`;
    } else if (me.mole) {
      box.className = 'role-card mole';
      box.style.setProperty('--team', TEAM[me.team]);
      box.innerHTML = `<span class="kicker">Your role</span><b>MOLE in ${TEAM_NAMES[me.team]} squad</b><span>Act like police, but help the thieves win. Use the Hideout chat. Don't get unmasked.</span>`;
    } else {
      box.className = 'role-card cop';
      box.style.setProperty('--team', TEAM[me.team]);
      box.innerHTML = `<span class="kicker">Your role</span><b>POLICE · ${TEAM_NAMES[me.team]} squad</b><span>Vote on your squad's moves. ${st.setup.moles ? 'Someone in a squad may be a mole.' : 'No moles this game.'}</span>`;
    }
  }
  const moleNames = (st) => st.players.filter((p) => p.mole).map((p) => `${esc(p.name)} (${TEAM_NAMES[p.team]})`).join(', ');

  function actionBox() {
    const st = g(), me = you(), box = $('actionBox');
    let h = '';
    const p = me ? st.players[me.seat] : null;
    if (st.phase === 'over' || !me) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    if (st.phase === 'hide') {
      h = me.role === 'thief'
        ? (p.hidden ? '<p>Hideout chosen. Waiting for the other thieves…</p>' : '<p><b>Pick a hideout</b>: tap any glowing corner at least 3 streets from the station.</p>')
        : '<p>The thieves are choosing hideouts. Plan with your squad in chat.</p>';
    } else if (st.phase === 'thieves') {
      if (me.role === 'thief' && !p.caught) {
        if (st.plans[me.seat]) h = `<p>Move locked in: ${st.plans[me.seat].length ? st.plans[me.seat].map((v) => st.board.nodes[v].label).join(' → ') : 'staying put'}.</p><button id="unplanBtn">Change move</button>`;
        else h = `<p><b>Your move</b>: tap up to ${st.opts.thiefSpeed} corners in a row (dashed tunnels too). Loot on the way is yours.</p>
          <p class="route-txt">${p.at !== null ? st.board.nodes[p.at].label : ''}${path.map((v) => ` → ${st.board.nodes[v].label}`).join('')}</p>
          <div class="row wrap"><button id="goBtn" class="primary">${path.length ? 'Confirm move' : 'Stay put'}</button><button id="clearBtn" ${path.length ? '' : 'disabled'}>Undo step</button></div>`;
      } else h = `<p>The thieves are moving in the dark…</p>${me.role === 'police' ? '<p class="muted small">Discuss your next move with your squad.</p>' : ''}`;
    } else if (st.phase === 'police') {
      if (me.role === 'police') {
        const mine = st.votes[me.seat];
        h = `<p><b>${TEAM_NAMES[me.team]} squad vote</b>: tap a highlighted corner, then choose.</p>
          <p class="route-txt">${pick !== null ? `Target: ${st.board.nodes[pick].label}${st.board.nodes[pick].place ? ` (${esc(st.board.nodes[pick].place)})` : ''}` : 'No corner picked'}</p>
          <div class="row wrap"><button id="searchBtn" class="primary" ${pick === null ? 'disabled' : ''}>🔍 Search</button><button id="arrestBtn" class="danger" ${pick === null ? 'disabled' : ''}>⛓ Arrest</button></div>
          <ul class="votes">${st.players.map((q, i) => (q.role === 'police' && q.team === me.team ? `<li><span>${esc(q.name)}${i === me.seat ? ' (you)' : ''}</span><span>${st.votes[i] ? `${st.votes[i].action === 'arrest' ? '⛓' : '🔍'} ${st.board.nodes[st.votes[i].to].label}` : '…'}</span></li>` : '')).join('')}</ul>
          ${mine ? '<p class="muted small">You can change your vote until everyone has voted.</p>' : ''}`;
      } else h = '<p>The police squads are voting on their moves…</p>';
    } else if (st.phase === 'unmask') {
      if (me.role === 'police') {
        const mates = st.players.map((q, i) => ({ q, i })).filter(({ q, i }) => q.role === 'police' && q.team === me.team && i !== me.seat);
        h = `<p><b>Unmask the mole.</b> Who in ${TEAM_NAMES[me.team]} squad was working for the thieves?</p>
          <div class="row wrap">${mates.map(({ q, i }) => `<button data-accuse="${i}" class="${st.myVote === i ? 'on' : ''}">${esc(q.name)}</button>`).join('')}<button data-accuse="-1" class="${st.myVote === -1 ? 'on' : ''}">Nobody</button></div>`;
      } else h = '<p>The squads are voting on who the moles were…</p>';
    }
    box.innerHTML = h;
    const on = (id, fn) => { if ($(id)) $(id).onclick = fn; };
    on('goBtn', () => socket.emit('move', { path }));
    on('clearBtn', () => { path.pop(); renderGame(); });
    on('unplanBtn', () => { path = []; socket.emit('unplan'); });
    on('searchBtn', () => socket.emit('vote', { to: pick, action: 'search' }));
    on('arrestBtn', () => socket.emit('vote', { to: pick, action: 'arrest' }));
    for (const b of box.querySelectorAll('[data-accuse]')) b.onclick = () => socket.emit('accuse', { target: Number(b.dataset.accuse) });
  }

  function renderPlayers() {
    const st = g();
    const row = (p, i) => `<li class="${p.caught ? 'out' : ''}">${p.role === 'thief' ? `<span class="dot" style="background:${THIEF[thiefIndex(st, i)]}"></span>` : ''}${esc(p.name)}${you() && you().seat === i ? ' (you)' : ''}
      ${p.mole ? '<span class="badge mole">mole</span>' : ''}${p.caught ? '<span class="badge">arrested</span>' : ''}${p.unmasked ? '<span class="badge">unmasked</span>' : ''}
      <span class="right">${p.role === 'thief' ? `${p.loot} 💰` : ''}${p.ready ? ' ✓' : ''}${p.won ? ' 🏆' : ''}</span></li>`;
    let h = `<div class="group"><b>Thieves</b><ul>${st.players.map((p, i) => (p.role === 'thief' ? row(p, i) : '')).join('')}</ul></div>`;
    st.teamNames.forEach((name, t) => {
      h += `<div class="group" style="--team:${TEAM[t]}"><b class="team">${name} squad</b><ul>${st.players.map((p, i) => (p.role === 'police' && p.team === t ? row(p, i) : '')).join('')}</ul></div>`;
    });
    $('players').innerHTML = h;
  }

  const CH_NAMES = { all: 'Everyone', den: 'Hideout 🔒', t0: 'Red squad', t1: 'Blue squad', t2: 'Green squad' };
  function renderChat() {
    const st = g();
    const chans = Object.keys(st.chats);
    if (!channel || !chans.includes(channel)) channel = chans.includes('den') && isThief() ? 'den' : chans.find((c) => c.startsWith('t')) || 'all';
    $('chatTabs').innerHTML = chans.map((c) => `<button data-ch="${c}" class="${c === channel ? 'on' : ''}">${CH_NAMES[c]}</button>`).join('');
    const msgs = st.chats[channel] || [];
    const atBottom = $('chatLog').scrollTop + $('chatLog').clientHeight >= $('chatLog').scrollHeight - 20;
    $('chatLog').innerHTML = msgs.length ? msgs.map((m) => `<li><b>${esc(st.players[m.from].name)}</b> ${esc(m.text)}</li>`).join('') : '<li class="muted">No messages yet.</li>';
    if (atBottom) $('chatLog').scrollTop = $('chatLog').scrollHeight;
    $('chatForm').classList.toggle('hidden', !you());
  }
  $('chatTabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-ch]'); if (b) { channel = b.dataset.ch; renderChat(); } });
  $('chatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('chatInput').value.trim();
    if (!text) return;
    socket.emit('chat', { channel, text });
    $('chatInput').value = '';
  });

  const PHASES = { hide: 'Hideouts', thieves: 'Thieves move', police: 'Police vote', unmask: 'Unmask', over: 'Over' };
  function renderGame() {
    const st = g();
    prepBoard(st);
    if (st.round !== seenRound || st.phase !== renderGame.phase) {
      if (st.phase !== 'thieves') path = [];
      if (st.phase !== 'police') pick = null;
      seenRound = st.round; renderGame.phase = st.phase;
    }
    $('roundTxt').textContent = `${st.round} / ${st.rounds}`;
    $('phaseTxt').textContent = PHASES[st.phase];
    $('lootTxt').textContent = `${st.stolen} / ${st.target}`;
    $('lootFill').style.width = `${Math.min(100, (st.stolen / st.target) * 100)}%`;
    const me = you();
    let banner = '';
    if (st.phase === 'over') banner = st.side === 'thieves' ? '🌙 The thieves got away!' : '🚓 The police win!';
    else if (st.phase === 'hide') banner = isThief() ? 'Choose your hideout' : 'Thieves are hiding…';
    else if (st.phase === 'thieves') banner = isThief() && !st.players[me.seat].caught ? (st.plans[me.seat] ? 'Waiting for your partners' : 'Your move, thief') : 'Thieves are on the move';
    else if (st.phase === 'police') banner = isCop() ? (st.votes[me.seat] ? 'Vote in. Waiting for the other officers' : 'Vote on your squad\'s move') : 'The police are closing in';
    else if (st.phase === 'unmask') banner = 'Who was the mole?';
    $('banner').textContent = banner;
    $('banner').className = `banner ${(st.phase === 'thieves' && isThief()) || (st.phase === 'police' && isCop()) ? 'mine' : ''}`;
    renderBoard();
    roleCard();
    actionBox();
    renderPlayers();
    renderChat();
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<li>${esc(l)}</li>`).join('');
    const o = st.opts;
    $('legend').innerHTML = `${esc(st.board.name)} · thieves move ${o.thiefSpeed}, squads ${o.policeSpeed} · ${o.sightings ? `witnesses every ${o.sightings} rounds` : 'no witnesses'} · <span class="tunnel-key"></span> tunnel (thieves only)`;
    const over = st.phase === 'over';
    $('overBox').classList.toggle('hidden', !over);
    if (over) {
      const iWon = me && st.players[me.seat].won;
      $('winner').textContent = `${st.side === 'thieves' ? 'Thieves win' : 'Police win'}${me ? (iWon ? ' · you won!' : ' · you lost') : ''}`;
      $('results').innerHTML = st.players.map((p) => `<li>${p.won ? '🏆' : '·'} <b>${esc(p.name)}</b> <span class="muted">${p.role === 'thief' ? 'thief' : p.mole ? `mole in ${TEAM_NAMES[p.team]}${p.unmasked ? ' (unmasked)' : ''}` : `${TEAM_NAMES[p.team]} police`}</span></li>`).join('');
      $('againBtn').classList.toggle('hidden', !room.isHost);
      $('toLobbyBtn').classList.toggle('hidden', !room.isHost);
      $('againWait').classList.toggle('hidden', room.isHost);
    }
  }

  socket.on('room', (r) => {
    offset = r.now - Date.now();
    const prev = room;
    room = r;
    if ((!prev || !prev.game) && r.game) { path = []; pick = null; channel = null; }
    if (r.maps) renderLobby.maps = r.maps;
    else if (renderLobby.maps) r.maps = renderLobby.maps;
    $('roomTag').textContent = `Room ${r.code}`;
    $('roomTag').classList.remove('hidden');
    if (!r.game) { show('lobby'); renderLobby(); return; }
    show('gameScreen');
    renderGame();
  });

  // Countdown bar.
  (function loop() {
    const st = g();
    let frac = 0;
    if (st && st.phase !== 'over' && st.deadline) frac = Math.max(0, Math.min(1, (st.deadline - (Date.now() + offset)) / st.phaseMs));
    $('timerBar').style.width = `${frac * 100}%`;
    $('timerBar').classList.toggle('low', frac < 0.2);
    requestAnimationFrame(loop);
  })();
})();
