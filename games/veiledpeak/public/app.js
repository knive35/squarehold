'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/veiledpeak');
  const KEY = 'vpk';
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
  const COLORS = [
    { name: 'Red', c: '#e0452b' }, { name: 'Blue', c: '#2d7dd2' }, { name: 'Purple', c: '#7b4bb7' }, { name: 'Green', c: '#2f9e55' },
    { name: 'Amber', c: '#f0a01b' }, { name: 'Teal', c: '#139ca3' }, { name: 'Pink', c: '#d9479a' }, { name: 'Brown', c: '#8a5a3a' },
  ];
  const SKIN = ['#f3c9a2', '#d9a27a', '#a8714c', '#f1d1b5', '#c98e65', '#7d5236', '#e8b993', '#b57d56'];
  // A climber token centred at 0,0, radius about .4: parka, face, beanie with a bobble, little backpack strap.
  function climber(k) {
    const c = COLORS[k % 8].c;
    return `<ellipse cx="0" cy=".34" rx=".3" ry=".07" fill="#0005"/>
      <path d="M-.3,.32 Q-.32,.02 0,0 Q.32,.02 .3,.32 Z" fill="${c}" stroke="#0004" stroke-width=".02"/>
      <path d="M-.16,.06 L-.2,.32 M.16,.06 L.2,.32" stroke="#3a2a1a" stroke-width=".05" stroke-linecap="round"/>
      <circle cy="-.1" r=".19" fill="${SKIN[k % 8]}" stroke="#0003" stroke-width=".015"/>
      <circle cx="-.065" cy="-.09" r=".025" fill="#1a1a1a"/><circle cx=".065" cy="-.09" r=".025" fill="#1a1a1a"/>
      <path d="M-.05,-.01 Q0,.03 .05,-.01" stroke="#7a3b2a" stroke-width=".02" fill="none" stroke-linecap="round"/>
      <path d="M-.2,-.14 Q-.2,-.38 0,-.38 Q.2,-.38 .2,-.14 Z" fill="${c}"/>
      <rect x="-.215" y="-.17" width=".43" height=".07" rx=".035" fill="#fff" opacity=".9"/>
      <circle cy="-.41" r=".055" fill="#fff"/>`;
  }
  let uid = 0;
  const icon = (k, px = 30) => `<svg viewBox="-.45 -.52 .9 .95" width="${px}" height="${px}" aria-hidden="true">${climber(k)}</svg>`;

  const BASE = { meadow: [100, 48, 46], forest: [140, 36, 32], rock: [28, 12, 50], ice: [205, 48, 78], peak: [210, 30, 92] };
  function tileFill(t, h, top) {
    const [hu, s, l] = BASE[t];
    const lift = (h / top) * 18;
    return `hsl(${hu} ${s}% ${Math.min(95, l + lift - 6)}%)`;
  }
  const hash = (x, y, k = 0) => { let v = (x * 73856093) ^ (y * 19349663) ^ (k * 83492791); v = (v ^ (v >>> 13)) * 1274126177; return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };
  function motif(t, x, y) {
    const r = (k) => hash(x, y, k);
    if (t === 'meadow') {
      let s = '';
      for (let k = 0; k < 3; k++) {
        const cx = x + 0.2 + r(k) * 0.6, cy = y + 0.35 + r(k + 5) * 0.5;
        s += `<path d="M${cx - 0.06},${cy} l.03,-.1 l.03,.1 l.03,-.12 l.03,.12" stroke="#3d7a2a" stroke-width=".025" fill="none" opacity=".7"/>`;
      }
      if (r(9) > 0.6) s += `<circle cx="${x + 0.3 + r(10) * 0.5}" cy="${y + 0.4 + r(11) * 0.4}" r=".035" fill="${r(12) > 0.5 ? '#ffd84a' : '#ffffff'}"/>`;
      return s;
    }
    if (t === 'forest') {
      let s = '';
      const n = r(1) > 0.5 ? 2 : 3;
      for (let k = 0; k < n; k++) {
        const cx = x + 0.25 + ((k + r(k)) / n) * 0.55, cy = y + 0.45 + r(k + 3) * 0.35, z = 0.17 + r(k + 7) * 0.06;
        s += `<rect x="${cx - 0.02}" y="${cy}" width=".04" height=".08" fill="#5a3a22"/><path d="M${cx},${cy - z * 1.6} L${cx + z * 0.7},${cy + 0.02} L${cx - z * 0.7},${cy + 0.02} Z" fill="#1f5a30"/><path d="M${cx},${cy - z * 1.6} L${cx + z * 0.35},${cy - z * 0.6} L${cx - z * 0.35},${cy - z * 0.6} Z" fill="#2f7a40"/>`;
      }
      return s;
    }
    if (t === 'rock') {
      const cx = x + 0.35 + r(1) * 0.35, cy = y + 0.55 + r(2) * 0.25;
      return `<ellipse cx="${cx}" cy="${cy}" rx=".16" ry=".11" fill="#7c776f"/><ellipse cx="${cx - 0.04}" cy="${cy - 0.04}" rx=".08" ry=".04" fill="#b2ada4"/>
        <ellipse cx="${cx + 0.2}" cy="${cy + 0.08}" rx=".08" ry=".06" fill="#6c675f"/>`;
    }
    if (t === 'ice') {
      const cx = x + 0.3 + r(1) * 0.4, cy = y + 0.45 + r(2) * 0.35;
      return `<path d="M${cx - 0.2},${cy} q.1,-.12 .2,-.02 q.1,-.1 .2,.02" stroke="#ffffff" stroke-width=".05" fill="none" stroke-linecap="round"/>
        <path d="M${cx + 0.1},${cy - 0.22} v.12 M${cx + 0.04},${cy - 0.16} h.12" stroke="#fff" stroke-width=".025"/>`;
    }
    return '';
  }
  function peakArt(x, y) {
    return `<path d="M${x + 0.08},${y + 0.9} L${x + 0.5},${y + 0.2} L${x + 0.92},${y + 0.9} Z" fill="#7c8696"/>
      <path d="M${x + 0.5},${y + 0.2} L${x + 0.66},${y + 0.47} L${x + 0.56},${y + 0.43} L${x + 0.5},${y + 0.5} L${x + 0.43},${y + 0.42} L${x + 0.34},${y + 0.47} Z" fill="#fff"/>
      <path d="M${x + 0.5},${y + 0.2} V${y + 0.02}" stroke="#3a3a3a" stroke-width=".03"/>
      <path d="M${x + 0.5},${y + 0.03} L${x + 0.72},${y + 0.08} L${x + 0.5},${y + 0.14} Z" fill="#e0452b"/>`;
  }

  // Draw a mountain. opts: { players, known, tried, gamble, pickable, armed, last, lobby }
  function drawMountain(m, opts = {}) {
    const { n, heights: H, terrain: T, top } = m;
    const pad = 0.5;
    let s = `<defs><radialGradient id="sky${uid}" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#f6fbff"/><stop offset="1" stop-color="#b9cde3"/></radialGradient></defs>`;
    s += `<rect x="${-pad}" y="${-pad}" width="${n + 2 * pad}" height="${n + 2 * pad}" rx=".4" fill="url(#sky${uid++})"/>`;
    // tiles
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const t = T[y][x], h = H[y][x];
      s += `<rect class="tile" x="${x + 0.03}" y="${y + 0.03}" width=".94" height=".94" rx=".1" fill="${tileFill(t, h, top)}"/>`;
      s += `<rect x="${x + 0.03}" y="${y + 0.82}" width=".94" height=".15" rx=".07" fill="#0000001a"/>`;
      s += t === 'peak' ? peakArt(x, y) : motif(t, x, y);
      if (!opts.lobby || n <= 11) s += `<circle cx="${x + 0.2}" cy="${y + 0.2}" r=".15" fill="#ffffffd9"/><text x="${x + 0.2}" y="${y + 0.26}" font-size=".19" font-weight="700" text-anchor="middle" fill="#2a2f3a" font-family="Space Grotesk, sans-serif">${t === 'peak' ? '★' : h}</text>`;
    }
    // cliffs: a dark ledge on edges where height jumps by 2 or more
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (x + 1 < n && Math.abs(H[y][x] - H[y][x + 1]) >= 2) s += `<line x1="${x + 1}" y1="${y + 0.05}" x2="${x + 1}" y2="${y + 0.95}" stroke="#4a3626" stroke-width=".09" stroke-linecap="round"/>`;
      if (y + 1 < n && Math.abs(H[y][x] - H[y + 1][x]) >= 2) s += `<line x1="${x + 0.05}" y1="${y + 1}" x2="${x + 0.95}" y2="${y + 1}" stroke="#4a3626" stroke-width=".09" stroke-linecap="round"/>`;
    }
    // drifting clouds in the corners
    const cloud = (cx, cy, k) => `<g opacity=".8" transform="translate(${cx} ${cy}) scale(${k})"><ellipse rx=".6" ry=".22" fill="#fff"/><ellipse cx="-.25" cy="-.12" rx=".3" ry=".2" fill="#fff"/><ellipse cx=".2" cy="-.16" rx=".34" ry=".24" fill="#fff"/></g>`;
    s += cloud(-0.05, -0.32, 0.55) + cloud(n - 0.9, n + 0.3, 0.6) + cloud(n - 0.2, -0.3, 0.45);
    // tried (blocked) moves from here
    for (const [x, y] of opts.tried || []) s += `<path d="M${x + 0.35},${y + 0.35} l.3,.3 M${x + 0.65},${y + 0.35} l-.3,.3" stroke="#c0392b" stroke-width=".07" stroke-linecap="round" opacity=".8"/>`;
    // last move
    const lm = opts.last;
    if (lm && lm.from && lm.to) {
      const [ax, ay] = lm.from, [bx, by] = lm.to;
      const col = lm.blocked ? '#c0392b' : '#1f2430';
      s += `<line x1="${ax + 0.5}" y1="${ay + 0.5}" x2="${bx + 0.5}" y2="${by + 0.5}" stroke="${col}" stroke-width=".07" stroke-dasharray="${lm.blocked ? '.12 .1' : '.2 .08'}" opacity=".7"/><circle cx="${bx + 0.5}" cy="${by + 0.5}" r=".1" fill="${col}" opacity=".7"/>`;
    }
    // climbers
    (opts.players || []).forEach((p) => {
      if (p.x < 0) return;
      s += `<g class="pawn" style="transform:translate(${p.x + 0.5}px,${p.y + 0.5}px)">${climber(p.color)}</g>`;
    });
    // click targets on top
    const key = (x, y) => `${x},${y}`;
    const known = new Set((opts.known || []).map(([x, y]) => key(x, y)));
    for (const [x, y] of opts.pickable || []) s += `<rect class="pickable" data-x="${x}" data-y="${y}" x="${x + 0.05}" y="${y + 0.05}" width=".9" height=".9" rx=".1"/>`;
    for (const [x, y] of opts.known || []) s += `<rect class="known" data-x="${x}" data-y="${y}" x="${x + 0.05}" y="${y + 0.05}" width=".9" height=".9" rx=".1"/>`;
    for (const [x, y] of opts.gamble || []) if (!known.has(key(x, y))) s += `<rect class="gamble${opts.armed && opts.armed[0] === x && opts.armed[1] === y ? ' armed' : ''}" data-x="${x}" data-y="${y}" x="${x + 0.05}" y="${y + 0.05}" width=".9" height=".9" rx=".1"/>`;
    return { svg: s, box: `${-pad} ${-pad} ${n + 2 * pad} ${n + 2 * pad}` };
  }

  // ---------- lobby ----------
  const parseOpt = (v) => (/^\d+$/.test(v) ? Number(v) : v);
  for (const s of document.querySelectorAll('#hostSettings select')) s.onchange = () => socket.emit('settings', { [s.dataset.opt]: parseOpt(s.value) });
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');
  const MAPNAME = { cone: 'Lone Cone', ridge: 'Knife Ridge', crater: 'Crater Rim', terraces: 'Terraces', wild: 'Wild Range', random: 'a surprise mountain' };

  function renderCodex() {
    if (!room || !room.codex || $('codex').dataset.done) return;
    $('codex').dataset.done = '1';
    $('codex').innerHTML = room.codex.map((l) => lawCard(l)).join('');
  }
  const seal = (kind) => `<svg class="seal" width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12" fill="${kind === 'gift' ? '#3f8a4a' : kind === 'limit' ? '#b5452f' : '#7d8aa0'}"/><circle cx="14" cy="14" r="8.5" fill="none" stroke="#fff8" stroke-width="1.5" stroke-dasharray="2 2"/><text x="14" y="18.5" font-size="12" font-weight="700" text-anchor="middle" fill="#fff" font-family="Space Grotesk, sans-serif">${kind === 'gift' ? '+' : kind === 'limit' ? '−' : '?'}</text></svg>`;
  const lawCard = (l) => `<div class="law ${l.kind}">${seal(l.kind)}<span class="kind">${l.kind === 'gift' ? 'Gift: allows more' : 'Limit: forbids'}</span><b>${esc(l.name)}</b>${esc(l.text)}</div>`;

  function renderLobby() {
    renderCodex();
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    const s = room.settings;
    const online = room.people.filter((p) => p.online);
    const humans = Math.min(8, online.length);
    const bots = Math.min(s.bots, 8 - humans);
    const k = humans + bots;
    let seat = 0;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => {
      const playing = p.online && seat < 8;
      const c = playing ? seat++ : -1;
      return `<li class="${p.online ? '' : 'off'}">${c >= 0 ? icon(c, 26) : ''}${esc(p.name)}${i === room.me ? ' (you)' : ''}<span class="tag">${p.isHost ? 'Host · ' : ''}${c >= 0 ? 'Climbing' : 'Watching'}</span></li>`;
    }).join('') + [...Array(bots)].map((_, b) => `<li>${icon(humans + b, 26)}Bot ${b + 1}<span class="tag">Bot</span></li>`).join('');
    for (const sel of document.querySelectorAll('#hostSettings select')) { sel.value = String(s[sel.dataset.opt]); sel.disabled = !room.isHost; }
    const pv = room.preview;
    if (pv && pv.heights) {
      const d = drawMountain(pv, { lobby: true });
      $('preview').setAttribute('viewBox', d.box);
      $('preview').innerHTML = d.svg;
    } else {
      $('preview').setAttribute('viewBox', '0 0 10 10');
      $('preview').innerHTML = '<rect width="10" height="10" rx=".6" fill="#b9cde3"/><path d="M1,8.5 L5,2 L9,8.5 Z" fill="#7c8696"/><path d="M5,2 L6.2,4 L5.4,3.7 L5,4.2 L4.5,3.6 L3.8,4 Z" fill="#fff"/><text x="5" y="7.6" font-size="2.4" text-anchor="middle" fill="#fff" font-weight="700" font-family="Space Grotesk, sans-serif">?</text>';
    }
    const n = pv ? pv.n : 11;
    const rounds = s.rounds === 'auto' ? n + 4 : s.rounds;
    $('castBox').innerHTML = k < 2 ? 'Need 2 climbers: invite a friend or add a bot.'
      : `<b>${k} climbers</b> on ${MAPNAME[s.map]}, ${n} × ${n}. <b>${s.laws} sealed laws</b>, one unveiled ${s.pace === 'two' ? 'every two rounds' : 'after each round'}. ${s.practice ? `${s.practice} practice rounds first. ` : ''}Up to ${rounds} rounds.`;
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = k < 2;
    $('startBtn').textContent = k < 2 ? 'Waiting for a second climber (or add a bot)' : 'Start the climb';
    $('waitHost').classList.toggle('hidden', room.isHost);
  }

  // ---------- game ----------
  const g = () => room && room.game;
  const myTurn = () => g() && !g().finished && room.seat >= 0 && g().current === room.seat;
  let armed = null;

  function targets() {
    const st = g();
    if (!myTurn()) return {};
    if (st.phase === 'pick') {
      const out = [];
      for (let y = 0; y < st.n; y++) for (let x = 0; x < st.n; x++) {
        if ((x === 0 || y === 0 || x === st.n - 1 || y === st.n - 1) && !st.players.some((p) => p.x === x && p.y === y)) out.push([x, y]);
      }
      return { pickable: out };
    }
    const me = st.players[room.seat];
    const gamble = [];
    for (let y = me.y - 3; y <= me.y + 3; y++) for (let x = me.x - 3; x <= me.x + 3; x++) {
      if (x < 0 || y < 0 || x >= st.n || y >= st.n || (x === me.x && y === me.y)) continue;
      const occ = st.players.some((p) => p.x === x && p.y === y);
      if (occ && Math.abs(x - me.x) + Math.abs(y - me.y) !== 1) continue;
      gamble.push([x, y]);
    }
    return { known: st.known, gamble, tried: st.tried };
  }

  function renderBoard() {
    const st = g();
    const d = drawMountain(st, { players: st.players, last: st.lastMove, armed, ...targets() });
    $('board').setAttribute('viewBox', d.box);
    $('board').innerHTML = d.svg;
  }

  $('board').addEventListener('click', (e) => {
    if (!myTurn()) return;
    const st = g();
    const el = e.target.closest('.pickable, .known, .gamble');
    if (!el) { if (armed) { armed = null; renderBoard(); updateHint(); } return; }
    const x = Number(el.dataset.x), y = Number(el.dataset.y);
    if (el.classList.contains('pickable')) { socket.emit('pick', { x, y }); return; }
    if (el.classList.contains('known')) { armed = null; socket.emit('move', { x, y }); return; }
    if (!armed || armed[0] !== x || armed[1] !== y) {
      armed = [x, y];
      renderBoard();
      const h = st.heights[y][x], here = st.heights[st.players[room.seat].y][st.players[room.seat].x];
      $('hint').textContent = `Gamble on ${here} → ${st.terrain[y][x] === 'peak' ? 'the summit' : h}? Tap it again to try. If a sealed law doesn't allow it, you lose your turn.`;
      return;
    }
    armed = null;
    socket.emit('move', { x, y });
  });
  $('stayBtn').onclick = () => { armed = null; socket.emit('stay'); };

  function updateHint() {
    const st = g();
    let t;
    if (room.seat < 0) t = 'You are watching this climb.';
    else if (st.finished) t = 'All laws are unveiled.';
    else if (!myTurn()) t = 'Watch which moves work and which get held back. Each one is a clue.';
    else if (st.phase === 'pick') t = 'Pick a starting tile on the outer edge. Look for a gentle way up.';
    else t = 'Glowing tiles look legal from what is known. Tap any other nearby tile twice to gamble on a hidden law.';
    $('hint').textContent = t;
  }

  const altOf = (st, p) => (p.x < 0 ? '–' : st.terrain[p.y][p.x] === 'peak' ? '★' : st.heights[p.y][p.x]);

  function renderGame() {
    const st = g();
    renderCodex();
    renderBoard();
    const P_ = st.players;
    const cur = st.current >= 0 ? P_[st.current] : null;
    let txt;
    const stage = st.practice ? `Practice round ${st.round} of ${st.practiceRounds}` : `Round ${st.round} of ${st.maxRounds}`;
    if (st.finished) txt = st.winner >= 0 ? (st.winner === room.seat ? 'You reached the summit first!' : `${P_[st.winner].name} reached the summit first!`) : `Out of rounds. ${P_[st.standings[0].seat].name} climbed highest.`;
    else if (st.phase === 'pick') txt = myTurn() ? 'Your pick: choose a starting tile on the edge' : `${cur.name} is choosing a starting tile`;
    else txt = `${stage} · ${myTurn() ? 'Your move' : `${cur.name} is ${cur.bot ? 'thinking' : 'moving'}`}`;
    $('banner').textContent = txt;
    $('banner').className = `banner${myTurn() ? ' mine' : ''}`;
    $('banner').style.setProperty('--c', COLORS[(cur || P_[Math.max(0, st.winner)]).color].c);
    $('stayBtn').classList.toggle('hidden', !(myTurn() && st.phase === 'play'));
    if (!armed) updateHint();

    const orderPos = new Map(st.order.map((s, k) => [s, k]));
    $('climbers').innerHTML = P_.map((p, i) => ({ p, i })).sort((a, b) => orderPos.get(a.i) - orderPos.get(b.i)).map(({ p, i }) => {
      const done = !st.finished && orderPos.get(i) < st.turn;
      return `<div class="climber${st.current === i ? ' turn' : ''}${done ? ' off' : ''}" style="--c:${COLORS[p.color].c}">${icon(p.color, 34)}<div class="who"><b>${esc(p.name)}${i === room.seat ? ' (you)' : ''}</b><span class="muted small">${p.bot ? 'Bot · ' : ''}${st.finished ? (st.winner === i ? 'on the summit' : 'climb over') : st.current === i ? 'moving now' : done ? 'moved this round' : 'waiting'}</span></div><div class="alt">${altOf(st, p)}<small>height</small></div></div>`;
    }).join('');

    const sealed = st.lawCount - st.laws.length;
    $('lawTally').textContent = `${st.laws.length} of ${st.lawCount} unveiled`;
    $('laws').innerHTML = st.laws.map(lawCard).join('') + [...Array(sealed)].map((_, k) => `<div class="law sealed">${seal('sealed')}<span class="kind">Sealed law ${st.laws.length + k + 1}</span><b>In force, but hidden</b>${st.practice ? 'Stays sealed during practice.' : `Unveiled ${k === 0 ? 'after this round' : 'later'}.`}</div>`).join('');

    $('log').innerHTML = st.log.slice().reverse().map((l) => `<li class="${l.blocked ? 'blocked' : l.surprise ? 'surprise' : l.law ? 'law' : ''}"><span class="muted">${l.practice ? 'P' : 'R'}${l.round}</span> ${esc(l.text)}</li>`).join('');

    $('overBox').classList.toggle('hidden', !st.finished);
    if (st.finished) {
      $('winner').textContent = txt;
      $('standings').innerHTML = st.standings.map((r) => `<li>${r.place}. ${icon(P_[r.seat].color, 26)}<b>${esc(P_[r.seat].name)}</b><span class="muted small">${r.summit ? 'summit' : `height ${r.height}`}</span><span class="stars">${'★'.repeat(r.stars)}</span></li>`).join('');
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
    if (!myTurn()) armed = null;
    show('gameScreen');
    renderGame();
  });

  (function loop() {
    const st = g();
    let frac = 0;
    if (st && !st.finished && st.deadline && st.turnMs && !st.players[st.current].bot) frac = Math.max(0, Math.min(1, (st.deadline - (Date.now() + offset)) / st.turnMs));
    $('timerBar').style.width = `${frac * 100}%`;
    requestAnimationFrame(loop);
  })();
})();
