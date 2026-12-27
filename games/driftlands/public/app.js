'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/driftlands');
  const KEY = 'dfl';
  let room = null;
  let offset = 0;        // server clock minus local clock
  let mode = null;       // build mode: 'path' | 'camp' | 'town'
  let autoRejoin = false;
  const offer = { give: {}, want: {} };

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
  const SETTINGS = {
    map: { el: 'mapSel', num: false }, layout: { el: 'layoutSel', num: false }, target: { el: 'targetSel', num: true },
    turnSec: { el: 'timerSel', num: true }, stormLimit: { el: 'stormSel', num: true }, start: { el: 'startSel', num: false }, market: { el: 'marketSel', num: true },
  };
  const sendSettings = () => socket.emit('settings', Object.fromEntries(Object.entries(SETTINGS).map(([k, d]) => [k, d.num ? Number($(d.el).value) : $(d.el).value])));
  for (const d of Object.values(SETTINGS)) $(d.el).onchange = sendSettings;
  const optText = (id) => { const sel = $(SETTINGS[id].el); return sel.options[sel.selectedIndex]?.text || ''; };
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => `
      <li class="${p.online ? '' : 'off'}"><span class="sw" style="background:${COLORS[i] || '#999'};width:12px;height:12px;border-radius:3px;display:inline-block"></span>${esc(p.name)}${i === room.me ? ' (you)' : ''}<span class="tag">${p.isHost ? 'Host' : i >= 4 ? 'Watching' : ''}</span></li>`).join('');
    $('hostSettings').classList.toggle('hidden', !room.isHost);
    $('settingsInfo').classList.toggle('hidden', room.isHost);
    $('presetRow').classList.toggle('hidden', !room.isHost);
    for (const [k, d] of Object.entries(SETTINGS)) $(d.el).value = String(room.settings[k]);
    $('settingsInfo').innerHTML = ['map', 'layout', 'target', 'turnSec', 'stormLimit', 'start', 'market'].map((k) => `<span><b>${$(SETTINGS[k].el).closest('label').firstChild.textContent.trim()}:</b> ${esc(optText(k))}</span>`).join('');
    for (const sel of document.querySelectorAll('#hostSettings select')) sel.disabled = !room.isHost;
    renderPreview();
    const online = room.people.filter((p) => p.online).length;
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = online < 2;
    $('startBtn').textContent = online < 2 ? 'Waiting for more players' : 'Start game';
    $('waitHost').classList.toggle('hidden', room.isHost);
    BotLobby.render(room, socket);
  }

  // ---------- board geometry (same as the server) ----------
  const ART = window.DL_ART;
  const RES = ['reed', 'clay', 'fruit', 'salt', 'copper'];
  const COST = { path: { reed: 1, clay: 1 }, camp: { reed: 1, clay: 1, fruit: 1, salt: 1 }, town: { fruit: 2, copper: 3 }, monument: { salt: 2, copper: 2, clay: 1 } };
  const COLORS = ['#d62839', '#1d4ed8', '#7b2cbf', '#1f1f1f'];
  function geometry(rows) {
    const tiles = [];
    rows.forEach((line, r) => { for (let c = 0; c < line.length; c++) if (line[c] === '#') tiles.push({ x: Math.sqrt(3) * (c - (r % 2 ? 0.5 : 0)), y: 1.5 * r }); });
    const vKey = new Map(), vertices = [], edges = [], eKey = new Set();
    const vid = (x, y) => {
      const k = `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
      if (!vKey.has(k)) { vKey.set(k, vertices.length); vertices.push({ x, y, adj: [], edges: [] }); }
      return vKey.get(k);
    };
    tiles.forEach((t) => {
      t.corners = [];
      for (let k = 0; k < 6; k++) { const a = (Math.PI / 180) * (60 * k - 30); t.corners.push(vid(t.x + Math.cos(a), t.y + Math.sin(a))); }
      for (let k = 0; k < 6; k++) {
        const a = t.corners[k], b = t.corners[(k + 1) % 6], key = a < b ? `${a}-${b}` : `${b}-${a}`;
        if (eKey.has(key)) continue;
        eKey.add(key);
        edges.push({ a: Math.min(a, b), b: Math.max(a, b) });
        vertices[a].adj.push(b); vertices[b].adj.push(a);
        vertices[a].edges.push(edges.length - 1); vertices[b].edges.push(edges.length - 1);
      }
    });
    const xs = vertices.map((v) => v.x), ys = vertices.map((v) => v.y), PAD = 0.6;
    const viewBox = [Math.min(...xs) - PAD, Math.min(...ys) - PAD, Math.max(...xs) - Math.min(...xs) + 2 * PAD, Math.max(...ys) - Math.min(...ys) + 2 * PAD];
    return { tiles, vertices, edges, viewBox };
  }
  const geoCache = {};
  let GEO = null;
  const useMap = (st) => { GEO = geoCache[st.map] || (geoCache[st.map] = geometry(st.rows)); };

  // Lobby: a small preview of the chosen island, and quick presets.
  const MAP_ROWS = {
    shoreline: ['####', '#####', '####', '#####', '####'], cove: ['###', '####', '###', '####', '###'],
    shelf: ['#####', '######', '#####', '######', '#####'], twin: ['##..##', '###.###', '######', '###.###', '##..##'],
    lagoon: ['.###', '#####', '##.##', '#..##', '##.##', '#####', '.###'],
  };
  const MAP_KINDS = ['reedbed', 'claypit', 'orchard', 'saltflat', 'mine'];
  function renderPreview() {
    const key = room.settings.map, geo = geometry(MAP_ROWS[key]);
    let h = `<svg viewBox="${geo.viewBox.join(' ')}" class="preview-svg">`;
    geo.tiles.forEach((t) => { h += ART.beach(t.x, t.y); });
    geo.tiles.forEach((t, i) => { h += `<polygon points="${ART.hexPts(0.95)}" transform="translate(${t.x} ${t.y})" fill="${ART.KIND[MAP_KINDS[(i * 3) % 5]].a}" stroke="#fff8" stroke-width=".05"/>`; });
    $('mapPreview').innerHTML = `${h}</svg><span class="muted small">${geo.tiles.length} tiles · ${{ cove: 'best for 2 players', shoreline: 'good for 2 to 4', shelf: 'roomy for 3 to 4', twin: 'two islands joined in the middle', lagoon: 'a ring around a lagoon' }[key]}</span>`;
  }
  const PRESETS = {
    classic: { map: 'shoreline', layout: 'random', target: 10, turnSec: 120, stormLimit: 9, start: 'standard', market: 4 },
    quick: { map: 'cove', layout: 'balanced', target: 8, turnSec: 60, stormLimit: 9, start: 'kit', market: 3 },
    epic: { map: 'shelf', layout: 'balanced', target: 12, turnSec: 240, stormLimit: 7, start: 'standard', market: 4 },
    gentle: { map: 'shoreline', layout: 'balanced', target: 10, turnSec: 240, stormLimit: 0, start: 'both', market: 3 },
  };
  $('presetRow').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-preset]');
    if (b) socket.emit('settings', PRESETS[b.dataset.preset]);
  });

  // ---------- game helpers ----------
  const g = () => room && room.game;
  const seat = () => (room ? room.seat : -1);
  const myTurn = () => g() && g().phase !== 'over' && seat() >= 0 && g().turn === seat();
  const hand = () => (seat() >= 0 ? g().players[seat()].hand : null);
  const canPay = (h, cost) => h && Object.entries(cost).every(([r, n]) => h[r] >= n);
  const freeSpot = (st, v) => !st.buildings[v] && GEO.vertices[v].adj.every((u) => !st.buildings[u]);
  const ownsPathAt = (st, p, v) => GEO.vertices[v].edges.some((e) => st.paths[e] === p);
  function canPath(st, p, e) {
    const ed = GEO.edges[e];
    if (st.paths[e] !== undefined) return false;
    if (st.phase === 'setup') return ed.a === st.lastCamp || ed.b === st.lastCamp;
    return [ed.a, ed.b].some((v) => {
      const b = st.buildings[v];
      if (b) return b.owner === p;
      return ownsPathAt(st, p, v);
    });
  }
  const canCamp = (st, p, v) => freeSpot(st, v) && (st.phase === 'setup' || ownsPathAt(st, p, v));
  const pips = (n) => 6 - Math.abs(7 - n);
  const DIE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
  const costHtml = (c) => `<span class="cost">${Object.entries(c).flatMap(([r, n]) => Array(n).fill(`<i title="${r}">${ART.goodIcon(r, 16)}</i>`)).join('')}</span>`;

  // What can be clicked on the board right now.
  function clickables() {
    const st = g(), p = seat(), out = { verts: new Set(), edges: new Set(), tiles: new Set() };
    if (!myTurn()) return out;
    if (st.phase === 'setup') {
      if (st.sub === 'camp') GEO.vertices.forEach((_, v) => { if (canCamp(st, p, v)) out.verts.add(v); });
      else GEO.edges.forEach((_, e) => { if (canPath(st, p, e)) out.edges.add(e); });
    } else if (st.phase === 'storm' && st.sub === 'move') {
      st.tiles.forEach((_, t) => { if (t !== st.storm) out.tiles.add(t); });
    } else if (st.phase === 'main') {
      if (mode === 'path') GEO.edges.forEach((_, e) => { if (canPath(st, p, e)) out.edges.add(e); });
      if (mode === 'camp') GEO.vertices.forEach((_, v) => { if (canCamp(st, p, v)) out.verts.add(v); });
      if (mode === 'town') for (const [v, b] of Object.entries(st.buildings)) if (b.owner === p && b.kind === 'camp') out.verts.add(Number(v));
    }
    return out;
  }

  // ---------- board ----------
  const svg = $('board');

  function renderBoard() {
    const st = g(), can = clickables();
    svg.setAttribute('viewBox', GEO.viewBox.join(' '));
    const sum = st.dice ? st.dice[0] + st.dice[1] : null;
    let h = ART.defs + `<rect x="${GEO.viewBox[0]}" y="${GEO.viewBox[1]}" width="${GEO.viewBox[2]}" height="${GEO.viewBox[3]}" fill="url(#dl-waves)"/>`;
    GEO.tiles.forEach((t) => { h += ART.beach(t.x, t.y); });
    st.tiles.forEach((tile, i) => {
      const t = GEO.tiles[i];
      const cls = `${can.tiles.has(i) ? ' pick' : ''}${sum && tile.num === sum && st.phase !== 'setup' && st.phase !== 'over' ? ' rolled' : ''}`;
      h += ART.tile(tile.kind, t.x, t.y, `data-tile="${i}"`).replace('class="tile"', `class="tile${cls}"`);
      if (tile.num) {
        h += `<circle class="tok" cx="${t.x}" cy="${t.y + 0.05}" r="0.3"/>`;
        h += `<text class="num${tile.num === 6 || tile.num === 8 ? ' hot' : ''}" x="${t.x}" y="${t.y + 0.01}">${tile.num}</text>`;
        const n = pips(tile.num);
        for (let d = 0; d < n; d++) h += `<circle class="pips${tile.num === 6 || tile.num === 8 ? ' hot' : ''}" cx="${(t.x + (d - (n - 1) / 2) * 0.065).toFixed(3)}" cy="${t.y + 0.22}" r="0.02"/>`;
      }
    });
    const s = GEO.tiles[st.storm];
    h += ART.storm(s.x + 0.5, s.y + 0.05);
    // Paths.
    GEO.edges.forEach((ed, e) => {
      const a = GEO.vertices[ed.a], b = GEO.vertices[ed.b];
      const line = `x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"`;
      if (st.paths[e] !== undefined) h += `<line class="path" ${line} stroke="#fff" stroke-width=".25"/><line class="path" ${line} stroke="${COLORS[st.paths[e]]}"/>`;
      else if (can.edges.has(e)) h += `<line class="edge can" data-edge="${e}" ${line}/>`;
    });
    // Buildings and clickable corners.
    GEO.vertices.forEach((v, i) => {
      const b = st.buildings[i];
      if (b) h += b.kind === 'camp' ? ART.camp(v.x, v.y, COLORS[b.owner]) : ART.town(v.x, v.y, COLORS[b.owner]);
      if (can.verts.has(i)) h += `<circle class="vert can" data-vert="${i}" cx="${v.x}" cy="${v.y}" r="${b ? 0.3 : 0.14}" ${b ? 'fill-opacity=".35"' : ''}/>`;
    });
    svg.innerHTML = h;
  }

  svg.addEventListener('click', (e) => {
    const st = g();
    if (!st || !myTurn()) return;
    const v = e.target.closest('.vert.can'), ed = e.target.closest('.edge.can'), t = e.target.closest('.tile.pick');
    if (v) {
      const at = Number(v.dataset.vert);
      if (st.phase === 'setup') socket.emit('setupCamp', { v: at });
      else { socket.emit('build', { kind: mode, at }); }
    } else if (ed) {
      const at = Number(ed.dataset.edge);
      if (st.phase === 'setup') socket.emit('setupPath', { e: at });
      else socket.emit('build', { kind: 'path', at });
    } else if (t) socket.emit('moveStorm', { tile: Number(t.dataset.tile) });
  });

  // ---------- side panels ----------
  function renderPlayers() {
    const st = g();
    $('players').innerHTML = st.players.map((p, i) => `
      <li class="${st.turn === i && st.phase !== 'over' ? 'turn' : ''}">
        <span class="sw" style="background:${COLORS[i]}"></span>
        <span>${esc(p.name)}${i === seat() ? ' (you)' : ''}${st.winner === i ? ' 🏆' : ''}
          <span class="meta">${p.cards} goods · trail ${p.trail}${st.longest === i ? ' · Long Trail +2' : ''}${p.monuments ? ` · ${p.monuments} monument${p.monuments > 1 ? 's' : ''}` : ''}</span></span>
        <span class="pts" title="Points">${p.score}</span>
      </li>`).join('');
  }

  function renderHand() {
    const h = hand();
    $('myBox').classList.toggle('hidden', !h);
    if (!h) return;
    $('hand').innerHTML = RES.map((r) => `<div class="good g-${r}">${ART.goodIcon(r, 26)}<b>${h[r]}</b>${r}</div>`).join('');
    const st = g(), mine = myTurn(), me = st.players[seat()];
    $('dice').textContent = st.dice ? `${DIE[st.dice[0]]}${DIE[st.dice[1]]}` : '';
    $('rollBtn').disabled = !(mine && st.phase === 'roll');
    $('endBtn').disabled = !(mine && st.phase === 'main');
    if (!(mine && st.phase === 'main')) mode = null;
    const names = { path: 'Path', camp: 'Camp', town: 'Town', monument: 'Monument' };
    $('buildRow').innerHTML = Object.keys(COST).map((k) => `
      <button data-build="${k}" class="${mode === k ? 'on' : ''}" ${mine && st.phase === 'main' && canPay(h, COST[k]) && me.left[k] > 0 ? '' : 'disabled'}>
        <span>${names[k]} <span class="muted small">(${me.left[k]} left)</span></span>${costHtml(COST[k])}</button>`).join('');
    const hints = { path: 'Tap a dotted edge to build a path.', camp: 'Tap a glowing corner to build a camp.', town: 'Tap one of your camps to make it a town.' };
    $('modeHint').textContent = mode ? hints[mode] : '';
    // Market.
    $('rateTxt').textContent = `${me.rate} of one good for 1 of another${me.rate < st.options.market ? ' (town discount)' : ''}`;
    const opts = RES.map((r) => `<option value="${r}">${r}</option>`).join('');
    for (const id of ['bankGive', 'bankGet']) { const sel = $(id), val = sel.value; if (!sel.options.length) sel.innerHTML = opts; if (val) sel.value = val; }
    if (!$('bankGet').value || $('bankGet').value === $('bankGive').value) $('bankGet').value = RES.find((r) => r !== $('bankGive').value);
    $('bankBtn').disabled = !(mine && st.phase === 'main');
    $('offerGrid').innerHTML = `<span></span><b>You give</b><b>You want</b>` + RES.map((r) => `
      <span class="good g-${r} mini">${ART.goodIcon(r, 16)} ${r}</span>
      <span class="stepper"><button data-step="give:${r}:-1">−</button>${offer.give[r] || 0}<button data-step="give:${r}:1">+</button></span>
      <span class="stepper"><button data-step="want:${r}:-1">−</button>${offer.want[r] || 0}<button data-step="want:${r}:1">+</button></span>`).join('');
    const open = st.offer && st.offer.from === seat();
    $('offerBtn').disabled = !(mine && st.phase === 'main');
    $('cancelOfferBtn').classList.toggle('hidden', !open);
  }

  const bundle = (b) => Object.entries(b).map(([r, n]) => `${n} ${r}`).join(', ');
  function renderIncoming() {
    const st = g(), box = $('incoming'), o = st.offer;
    if (!o || st.phase !== 'main') { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    const from = st.players[o.from].name;
    if (o.from === seat()) {
      const declined = o.declined.map((i) => st.players[i].name);
      box.innerHTML = `<h3>Your offer</h3><p>You give <b>${bundle(o.give)}</b> for <b>${bundle(o.want)}</b>.</p><p class="muted small">${declined.length ? `Declined by ${declined.map(esc).join(', ')}` : 'Waiting for someone to accept…'}</p>`;
      return;
    }
    const mineDeclined = o.declined.includes(seat());
    box.innerHTML = `<h3>Trade offer from ${esc(from)}</h3><p>They give <b>${bundle(o.give)}</b> and want <b>${bundle(o.want)}</b>.</p>` +
      (seat() < 0 ? '' : mineDeclined ? '<p class="muted small">You declined.</p>' :
        `<div class="row"><button class="primary" id="acceptBtn" ${canPay(hand(), o.want) ? '' : 'disabled'}>Accept</button><button id="declineBtn">Decline</button></div>`);
    if ($('acceptBtn')) $('acceptBtn').onclick = () => socket.emit('respond', { accept: true });
    if ($('declineBtn')) $('declineBtn').onclick = () => socket.emit('respond', { accept: false });
  }

  function renderBanner() {
    const st = g(), b = $('banner'), who = st.players[st.turn]?.name || '';
    const mine = myTurn();
    let txt;
    if (st.phase === 'over') txt = `${st.players[st.winner].name} wins with ${st.players[st.winner].score} points`;
    else if (st.phase === 'setup') txt = mine ? (st.sub === 'camp' ? 'Place a camp on any free corner' : 'Place a path next to your new camp') : `${who} is placing a ${st.sub}`;
    else if (st.phase === 'roll') txt = mine ? 'Your turn: roll the dice' : `${who} is about to roll`;
    else if (st.phase === 'storm') txt = mine ? (st.sub === 'move' ? 'A 7! Move the storm to a new tile' : 'Pick who to take a good from') : `${who} is moving the storm`;
    else txt = mine ? 'Build, trade, then end your turn' : `${who} is building and trading`;
    b.textContent = txt;
    b.classList.toggle('mine', mine);
    // Victims.
    const vb = $('victimBox');
    vb.classList.toggle('hidden', !(mine && st.phase === 'storm' && st.sub === 'steal'));
    $('victims').innerHTML = st.victims.map((i) => `<button data-victim="${i}"><span class="sw" style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${COLORS[i]}"></span> ${esc(st.players[i].name)} (${st.players[i].cards})</button>`).join('');
  }

  function renderGame() {
    const st = g();
    useMap(st);
    renderBanner();
    renderBoard();
    renderPlayers();
    renderHand();
    renderIncoming();
    const o = st.options, mapNames = { shoreline: 'Shoreline', cove: 'Little Cove', shelf: 'Great Shelf', twin: 'Twin Isles', lagoon: 'Lagoon Ring' };
    $('gameInfo').textContent = `${mapNames[st.map]} · ${o.layout} layout · ${st.target} to win · storm ${o.stormLimit ? `limit ${o.stormLimit}` : 'takes no goods'} · market ${o.market}:1`;
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<li>${esc(l)}</li>`).join('');
    $('resignBtn').classList.toggle('hidden', !(st.players.length === 2 && seat() >= 0 && st.phase !== 'over'));
    const over = st.phase === 'over';
    $('overBox').classList.toggle('hidden', !over);
    if (over) {
      $('winner').textContent = st.winner === seat() ? 'You win!' : `${st.players[st.winner].name} wins`;
      $('againBtn').classList.toggle('hidden', !room.isHost);
      $('toLobbyBtn').classList.toggle('hidden', !room.isHost);
      $('againWait').classList.toggle('hidden', room.isHost);
    }
  }

  socket.on('room', (r) => {
    offset = r.now - Date.now();
    const prev = room && room.game;
    room = r;
    $('roomTag').textContent = `Room ${r.code}`;
    $('roomTag').classList.remove('hidden');
    if (!r.game) { show('lobby'); renderLobby(); return; }
    // A fresh turn clears any half-built trade.
    if (!prev || prev.turn !== r.game.turn) { offer.give = {}; offer.want = {}; }
    show('gameScreen');
    renderGame();
  });

  // ---------- actions ----------
  $('rollBtn').onclick = () => socket.emit('roll');
  $('endBtn').onclick = () => { mode = null; socket.emit('endTurn'); };
  $('resignBtn').onclick = () => { if (confirm('Resign this game?')) socket.emit('resign'); };
  $('buildRow').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-build]');
    if (!b || b.disabled) return;
    const k = b.dataset.build;
    if (k === 'monument') { socket.emit('build', { kind: 'monument' }); return; }
    mode = mode === k ? null : k;
    renderGame();
  });
  $('victims').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-victim]');
    if (b) socket.emit('takeFrom', { victim: Number(b.dataset.victim) });
  });
  $('bankGive').onchange = () => renderHand();
  $('bankBtn').onclick = () => socket.emit('bank', { give: $('bankGive').value, get: $('bankGet').value });
  $('offerGrid').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-step]');
    if (!b) return;
    const [side, r, d] = b.dataset.step.split(':');
    const n = Math.max(0, Math.min(19, (offer[side][r] || 0) + Number(d)));
    if (n) offer[side][r] = n; else delete offer[side][r];
    renderHand();
  });
  $('offerBtn').onclick = () => socket.emit('offer', { give: offer.give, want: offer.want });
  $('cancelOfferBtn').onclick = () => socket.emit('cancelOffer');
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && mode) { mode = null; renderGame(); } });

  // Countdown bar.
  (function loop() {
    const st = g();
    let frac = 0;
    if (st && st.phase !== 'over' && st.deadline) frac = Math.max(0, Math.min(1, (st.deadline - (Date.now() + offset)) / st.turnMs));
    $('timerBar').style.width = `${frac * 100}%`;
    requestAnimationFrame(loop);
  })();
})();
