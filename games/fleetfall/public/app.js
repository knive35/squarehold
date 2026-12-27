'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/fleetfall');
  const KEY = 'flf';

  let room = null;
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
  $('touchSel').onchange = () => socket.emit('settings', { noTouch: $('touchSel').value === '1' });
  $('startBtn').onclick = () => socket.emit('start');
  $('rematchBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');
  $('resignBtn').onclick = () => {
    const b = $('resignBtn');
    if (!b.dataset.armed) {
      b.dataset.armed = '1'; b.textContent = 'Tap again to resign';
      return setTimeout(() => { delete b.dataset.armed; b.textContent = 'Resign'; }, 3000);
    }
    delete b.dataset.armed; b.textContent = 'Resign';
    socket.emit('resign');
  };
  const settingsText = (s) => (s.noTouch ? 'Ships may not touch' : 'Ships may touch');

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => `
      <li class="${p.online ? '' : 'off'}">${esc(p.name)}${i === room.me ? ' (you)' : ''}
      <span class="tag">${p.isHost ? 'Host · ' : ''}${i < 2 ? 'Player' : 'Watching'}</span></li>`).join('');
    $('hostSettings').classList.toggle('hidden', !room.isHost);
    $('settingsInfo').classList.toggle('hidden', room.isHost);
    $('settingsInfo').textContent = settingsText(room.settings);
    $('touchSel').value = room.settings.noTouch ? '1' : '0';
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = room.people.length < 2;
    $('startBtn').textContent = room.people.length < 2 ? 'Waiting for a second player' : 'Start game';
    $('waitHost').classList.toggle('hidden', room.isHost);
    BotLobby.render(room, socket);
  }

  // ---------- fleet placement (local until Ready) ----------
  const SIZE = 10;
  const ROWS = 'ABCDEFGHIJ';
  let fleetDef = [];
  let plan = [];        // per ship: { r, c, dir } or null
  let selShip = 0;
  let dir = 'h';
  let hoverCell = null;
  let planKey = null;

  const cellsOf = (k, p) => Array.from({ length: fleetDef[k].len }, (_, i) => [p.r + (p.dir === 'v' ? i : 0), p.c + (p.dir === 'h' ? i : 0)]);
  function occupied(except) {
    const m = new Map();
    plan.forEach((p, k) => { if (p && k !== except) for (const [r, c] of cellsOf(k, p)) m.set(`${r},${c}`, k); });
    return m;
  }
  function fits(k, p) {
    const occ = occupied(k);
    const noTouch = g().noTouch;
    return cellsOf(k, p).every(([r, c]) => {
      if (r < 0 || c < 0 || r >= SIZE || c >= SIZE || occ.has(`${r},${c}`)) return false;
      if (noTouch) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (occ.has(`${r + dr},${c + dc}`)) return false;
      return true;
    });
  }
  function randomize() {
    for (let attempt = 0; attempt < 200; attempt++) {
      plan = fleetDef.map(() => null);
      let okAll = true;
      for (let k = 0; k < fleetDef.length && okAll; k++) {
        let placed = false;
        for (let t = 0; t < 300 && !placed; t++) {
          const p = { r: Math.floor(Math.random() * SIZE), c: Math.floor(Math.random() * SIZE), dir: Math.random() < 0.5 ? 'h' : 'v' };
          if (fits(k, p)) { plan[k] = p; placed = true; }
        }
        okAll = placed;
      }
      if (okAll) return;
    }
  }
  const nextUnplaced = () => { const i = plan.findIndex((p) => !p); return i < 0 ? selShip : i; };

  function gridHtml(cellFn) {
    let h = '<div class="lab"></div>';
    for (let c = 0; c < SIZE; c++) h += `<div class="lab">${c + 1}</div>`;
    for (let r = 0; r < SIZE; r++) {
      h += `<div class="lab">${ROWS[r]}</div>`;
      for (let c = 0; c < SIZE; c++) h += `<div class="cell ${cellFn(r, c)}" data-r="${r}" data-c="${c}"></div>`;
    }
    return h;
  }

  function renderPlacement() {
    const st = g();
    const me = st.players[room.seat];
    const locked = me.ready;
    const occ = occupied(-1);
    let preview = null, bad = false;
    if (!locked && hoverCell && fleetDef[selShip]) {
      const p = { r: hoverCell[0], c: hoverCell[1], dir };
      preview = new Set(cellsOf(selShip, p).map(([r, c]) => `${r},${c}`));
      bad = !fits(selShip, p);
    }
    const shipsShown = locked && me.ships ? new Set(me.ships.flatMap((s) => s.cells.map(([r, c]) => `${r},${c}`))) : null;
    $('placeGrid').innerHTML = gridHtml((r, c) => {
      const k = `${r},${c}`;
      if (shipsShown) return shipsShown.has(k) ? 'ship' : '';
      if (preview && preview.has(k)) return bad ? 'bad' : 'preview';
      return occ.has(k) ? 'ship' : '';
    });
    $('shipList').innerHTML = fleetDef.map((s, k) => `<li data-k="${k}" class="${k === selShip && !locked ? 'sel' : ''} ${plan[k] ? 'done' : ''}">${s.name}<span class="pips">${'<i></i>'.repeat(s.len)}</span></li>`).join('');
    const allPlaced = plan.every(Boolean);
    $('readyBtn').disabled = !allPlaced;
    for (const id of ['readyBtn', 'rotateBtn', 'randomBtn', 'clearBtn', 'placeHint']) $(id).classList.toggle('hidden', locked);
    $('readyBox').classList.toggle('hidden', !locked);
    $('rotateBtn').textContent = `Rotate: ${dir === 'h' ? 'across' : 'down'} (R)`;
    const opp = st.players[1 - room.seat];
    $('oppReady').textContent = opp.ready ? `${opp.name}'s fleet is ready.` : `${opp.name} is placing ships…`;
  }

  $('placeGrid').addEventListener('pointermove', (e) => {
    const cell = e.target.closest('.cell');
    const next = cell ? [Number(cell.dataset.r), Number(cell.dataset.c)] : null;
    if (String(next) !== String(hoverCell)) { hoverCell = next; renderPlacement(); }
  });
  $('placeGrid').addEventListener('pointerleave', () => { hoverCell = null; renderPlacement(); });
  $('placeGrid').addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell || g().players[room.seat].ready) return;
    const r = Number(cell.dataset.r), c = Number(cell.dataset.c);
    const owner = occupied(-1).get(`${r},${c}`);
    if (owner !== undefined && owner !== selShip) { // pick up a placed ship
      selShip = owner; dir = plan[owner].dir; plan[owner] = null; hoverCell = [r, c]; renderPlacement(); return;
    }
    const p = { r, c, dir };
    if (!fits(selShip, p)) { toast(g().noTouch ? 'Ships can\'t overlap, touch or leave the grid' : 'Ships can\'t overlap or leave the grid'); return; }
    plan[selShip] = p;
    selShip = nextUnplaced();
    renderPlacement();
  });
  $('shipList').addEventListener('click', (e) => {
    const li = e.target.closest('li');
    if (!li) return;
    selShip = Number(li.dataset.k);
    if (plan[selShip]) { dir = plan[selShip].dir; plan[selShip] = null; }
    renderPlacement();
  });
  const rotate = () => { dir = dir === 'h' ? 'v' : 'h'; renderPlacement(); };
  $('rotateBtn').onclick = rotate;
  $('randomBtn').onclick = () => { randomize(); selShip = 0; renderPlacement(); };
  $('clearBtn').onclick = () => { plan = fleetDef.map(() => null); selShip = 0; renderPlacement(); };
  $('readyBtn').onclick = () => socket.emit('setFleet', { placements: plan });
  $('unreadyBtn').onclick = () => socket.emit('clearFleet');
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'r' || e.key === 'R') && g() && g().phase === 'place' && !/INPUT|SELECT/.test(e.target.tagName)) rotate();
  });

  // ---------- battle ----------
  const myTurn = () => g() && g().phase === 'battle' && g().turn === room.seat;
  const g = () => room && room.game;

  function boardClasses(shooter, defender, showShips) {
    // shooter fired at defender's grid.
    const st = g();
    const shots = new Map(st.players[shooter].shots.map((s) => [`${s.r},${s.c}`, s.result]));
    const sunk = new Set(st.players[shooter].sunkEnemy.flatMap((s) => s.cells.map(([r, c]) => `${r},${c}`)));
    const ships = st.players[defender].ships ? new Set(st.players[defender].ships.flatMap((s) => s.cells.map(([r, c]) => `${r},${c}`))) : null;
    const last = st.last && st.last.by === shooter ? `${st.last.r},${st.last.c}` : null;
    return (r, c) => {
      const k = `${r},${c}`;
      const cls = [];
      if (ships && ships.has(k)) cls.push(showShips ? 'ship' : 'reveal');
      if (shots.has(k)) cls.push(shots.get(k));
      if (sunk.has(k)) cls.push('sunk');
      if (k === last) cls.push('last');
      return cls.join(' ');
    };
  }

  function fleetStatus(defender, sunkList) {
    const st = g();
    const sunkNames = sunkList.map((s) => s.name);
    const left = [...sunkNames];
    return st.fleet.map((s) => {
      const i = left.indexOf(s.name);
      const isSunk = i >= 0; if (isSunk) left.splice(i, 1);
      return `<li class="${isSunk ? 'sunk' : ''}">${s.name} (${s.len})</li>`;
    }).join('');
  }

  function renderBattle() {
    const st = g();
    const playing = room.seat >= 0;
    const me = playing ? room.seat : 0, foe = 1 - me;
    const over = st.phase === 'over';
    $('enemyTitle').textContent = playing ? `${st.players[foe].name}'s waters` : `${st.players[foe].name}'s waters (${st.players[me].name} firing)`;
    $('mineTitle').textContent = playing ? 'Your waters' : `${st.players[me].name}'s waters`;
    $('enemyAfloat').textContent = `${st.players[foe].afloat} of ${st.fleet.length} ships afloat`;
    $('mineAfloat').textContent = `${st.players[me].afloat} of ${st.fleet.length} ships afloat`;
    const enemyFn = boardClasses(me, foe, false);
    const aim = myTurn();
    $('enemyGrid').innerHTML = gridHtml((r, c) => {
      const cls = enemyFn(r, c);
      return aim && !/\b(hit|miss)\b/.test(cls) ? `${cls} aim` : cls;
    });
    $('mineGrid').innerHTML = gridHtml(boardClasses(foe, me, true));
    $('enemyFleet').innerHTML = fleetStatus(foe, st.players[me].sunkEnemy);
    $('mineFleet').innerHTML = fleetStatus(me, st.players[foe].sunkEnemy);
  }

  function renderGame() {
    const st = g();
    const playing = room.seat >= 0;
    const name = (i) => st.players[i].name;
    fleetDef = st.fleet;
    const key = `${room.code}:${st.phase === 'place' ? 'place' : 'x'}:${room.wins.join(',')}`;
    if (st.phase === 'place' && planKey !== key) { planKey = key; plan = fleetDef.map(() => null); selShip = 0; dir = 'h'; }

    const banner = $('banner');
    banner.classList.toggle('mine', !!myTurn());
    if (st.phase === 'place') banner.textContent = playing ? 'Place your fleet' : 'Players are placing their fleets';
    else if (st.phase === 'battle') {
      if (myTurn()) banner.textContent = 'Your turn: fire at the enemy grid';
      else {
        const l = st.last;
        const lastTxt = l ? ` · ${name(l.by)} fired at ${ROWS[l.r]}${l.c + 1}: ${l.sunk ? `sank the ${l.sunk}` : l.result}` : '';
        banner.textContent = `${name(st.turn)}'s turn${lastTxt}`;
      }
    } else {
      const w = st.winner;
      banner.textContent = st.reason === 'resign'
        ? `${w === room.seat ? 'You win' : `${name(w)} wins`} by resignation`
        : `${w === room.seat ? 'You sank' : `${name(w)} sank`} the whole fleet${w === room.seat ? '. You win!' : ` and wins!`}`;
    }
    if (st.phase === 'battle' && st.last && st.last.by === room.seat && st.turn !== room.seat && st.last.sunk) toast(`You sank the ${st.last.sunk}!`);

    $('placeBox').classList.toggle('hidden', st.phase !== 'place' || !playing);
    $('battleBox').classList.toggle('hidden', st.phase === 'place');
    if (st.phase === 'place' && playing) renderPlacement();
    if (st.phase !== 'place') renderBattle();

    const over = st.phase === 'over';
    $('resignBtn').classList.toggle('hidden', over || !playing);
    $('rematchBtn').classList.toggle('hidden', !over || !room.isHost);
    $('toLobbyBtn').classList.toggle('hidden', !over || !room.isHost);
    $('rematchWait').classList.toggle('hidden', !over || room.isHost);
    $('score').textContent = `${settingsText(room.settings)} · Wins: ${name(0)} ${room.wins[0]}, ${name(1)} ${room.wins[1]}`;
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<li>${esc(l)}</li>`).join('');
    const watching = room.people.filter((_, i) => i >= 2);
    $('watchers').classList.toggle('hidden', !watching.length);
    $('watchers').textContent = `Watching: ${watching.map((p) => p.name).join(', ')}`;
  }

  $('enemyGrid').addEventListener('click', (e) => {
    const cell = e.target.closest('.cell.aim');
    if (cell && myTurn()) socket.emit('fire', { r: Number(cell.dataset.r), c: Number(cell.dataset.c) });
  });

  socket.on('room', (r) => {
    room = r;
    $('roomTag').textContent = `Room ${r.code}`;
    $('roomTag').classList.remove('hidden');
    if (!r.game) { show('lobby'); renderLobby(); return; }
    show('gameScreen');
    renderGame();
  });
})();
