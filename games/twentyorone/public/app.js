'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/twentyorone');
  const KEY = 'tw1';
  let room = null;
  let offset = 0;      // server clock minus local clock
  let build = null;      // { key, slots, ops, roots }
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
  const sendSettings = () => socket.emit('settings', { startChips: Number($('chipsSel').value), maxHands: Number($('handsSel').value) });
  $('chipsSel').onchange = sendSettings;
  $('handsSel').onchange = sendSettings;
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => `
      <li class="${p.online ? '' : 'off'}">${esc(p.name)}${i === room.me ? ' (you)' : ''}<span class="tag">${p.isHost ? 'Host' : ''}</span></li>`).join('');
    $('hostSettings').classList.toggle('hidden', !room.isHost);
    $('settingsInfo').classList.toggle('hidden', room.isHost);
    $('settingsInfo').textContent = `${room.settings.startChips} starting chips · ${room.settings.maxHands} hands`;
    $('chipsSel').value = String(room.settings.startChips);
    $('handsSel').value = String(room.settings.maxHands);
    const online = room.people.filter((p) => p.online).length;
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = online < 2;
    $('startBtn').textContent = online < 2 ? 'Waiting for more players' : 'Start game';
    $('waitHost').classList.toggle('hidden', room.isHost);
    BotLobby.render(room, socket);
  }

  // ---------- cards ----------
  const METALS = ['Stone', 'Bronze', 'Silver', 'Gold'];
  const SYM = { '+': '+', '-': '−', '/': '÷', '*': '×' };
  function cardHtml(c, extra = '') {
    if (c.kind === 'hidden') return `<div class="c back ${extra}"></div>`;
    if (c.kind === 'x') return `<div class="c sp ${extra}" title="Multiply">×</div>`;
    if (c.kind === 'root') return `<div class="c sp ${extra}" title="Square root">√</div>`;
    return `<div class="c m${c.color} ${extra}" data-id="${c.id}">${c.value}<span class="metal">${METALS[c.color]}</span></div>`;
  }

  // Same maths as the server, for the live preview.
  function evaluate(h, eq) {
    if (eq.order.some((x) => x == null)) return { error: 'Fill all four number slots' };
    const xs = h.specials.filter((c) => c.kind === 'x').length;
    const rs = h.specials.filter((c) => c.kind === 'root').length;
    if (eq.ops.filter((o) => o === '*').length !== xs) return { error: xs ? `Use your × card${xs > 1 ? 's' : ''} in place of ${xs > 1 ? 'operators' : 'an operator'}` : 'You have no × card' };
    const base = eq.ops.filter((o) => o !== '*');
    if (new Set(base).size !== base.length) return { error: 'Each of + − ÷ can be used only once' };
    if (eq.roots.length !== rs) return { error: `Put your √ on ${rs} number${rs > 1 ? 's' : ''} (tap √ on a slot)` };
    const vals = eq.order.map((id) => { const v = h.numbers.find((n) => n.id === id).value; return eq.roots.includes(id) ? Math.sqrt(v) : v; });
    const terms = [vals[0]], add = [];
    for (let i = 0; i < 3; i++) {
      const o = eq.ops[i], v = vals[i + 1];
      if (o === '*') terms[terms.length - 1] *= v;
      else if (o === '/') { if (v === 0) return { error: 'You can\'t divide by zero' }; terms[terms.length - 1] /= v; }
      else { add.push(o); terms.push(v); }
    }
    let value = terms[0];
    add.forEach((o, i) => { value = o === '+' ? value + terms[i + 1] : value - terms[i + 1]; });
    return { value };
  }
  const fmt = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(3).replace(/0+$/, ''));

  // ---------- game ----------
  const g = () => room && room.game;
  const mePlayer = () => (room && room.seat >= 0 ? g().players[room.seat] : null);

  function ensureBuild(me) {
    const key = `${g().handNo}:${me.numbers.map((c) => c.id).join(',')}:${me.specials.length}`;
    if (build && build.key === key) return;
    const xs = me.specials.filter((c) => c.kind === 'x').length;
    build = { key, slots: [null, null, null, null], ops: [...Array(xs).fill('*'), '+', '-', '/'].slice(0, 3), roots: [] };
  }

  function renderSeats() {
    const st = g();
    $('seats').innerHTML = st.players.map((p, i) => {
      const cls = ['seat', st.turn === i ? 'turn' : '', p.folded ? 'folded' : '', p.out ? 'out' : ''].join(' ');
      let meta = '';
      if (p.out) meta = 'Out of chips';
      else if (p.folded) meta = 'Folded';
      else if (st.phase === 'betting') meta = p.bet ? `Bet ${p.bet} this round` : st.turn === i ? 'Thinking…' : '';
      else if (st.phase === 'build') meta = p.submitted ? 'Ready' : 'Building…';
      else if (st.phase === 'result' && p.side) meta = p.side === 'high' ? 'Went High' : 'Went Low';
      const cards = (p.numbers || []).map((c) => cardHtml(c)).join('') + (p.specials || []).map((c) => cardHtml(c)).join('');
      return `<div class="${cls}">
        <div class="head"><span class="name">${esc(p.name)}${i === room.seat ? ' (you)' : ''}${st.dealer === i ? '<span class="dealer" title="Dealer">D</span>' : ''}</span><span class="chips">${p.chips}</span></div>
        <div class="cards">${cards}</div>
        <div class="meta">${meta}</div></div>`;
    }).join('');
  }

  function renderMine() {
    const st = g();
    const me = mePlayer();
    $('watchNote').classList.toggle('hidden', !!me);
    $('myArea').classList.toggle('hidden', !me || st.finished);
    if (!me || st.finished) return;
    $('myChips').textContent = `${me.chips} chips`;
    const inHand = me.inHand && !me.folded;
    const used = new Set(build ? build.slots : []);
    const building = st.phase === 'build' && inHand && !me.submitted;
    $('myCards').innerHTML = me.numbers.map((c) => cardHtml(c, [c.id === me.hiddenId ? 'hiddenmine' : '', building ? 'pick' : '', building && used.has(c.id) ? 'used' : ''].join(' '))).join('')
      + me.specials.map((c) => cardHtml(c)).join('');

    // Betting controls.
    const myTurn = st.phase === 'betting' && st.turn === room.seat;
    $('betBox').classList.toggle('hidden', !myTurn);
    if (myTurn) {
      const toCall = st.currentBet - me.bet;
      $('checkBtn').classList.toggle('hidden', toCall > 0);
      $('callBtn').classList.toggle('hidden', toCall <= 0);
      $('callBtn').textContent = `Call ${toCall}`;
      const min = st.currentBet + 1;
      const canBet = st.cap >= min;
      $('betBtn').textContent = st.currentBet ? 'Raise to' : 'Bet';
      $('betBtn').disabled = !canBet;
      $('betAmt').disabled = !canBet;
      $('betAmt').min = min; $('betAmt').max = st.cap;
      if (!$('betAmt').value || Number($('betAmt').value) < min || Number($('betAmt').value) > st.cap) $('betAmt').value = Math.min(min, st.cap);
      $('betHint').textContent = canBet ? `${min} to ${st.cap} this round` : 'No raises left this round';
    }

    // Equation builder.
    $('buildBox').classList.toggle('hidden', !building);
    $('submittedBox').classList.toggle('hidden', !(st.phase === 'build' && inHand && me.submitted));
    if (st.phase === 'build' && me.submitted && me.eq) {
      $('submittedText').textContent = `Locked in: ${me.side === 'high' ? 'High' : 'Low'} with ${fmt(me.eq.value)}. Waiting for the others…`;
    }
    if (building) { ensureBuild(me); renderBuilder(me); }
  }

  function renderBuilder(me) {
    const rs = me.specials.filter((c) => c.kind === 'root').length;
    const xs = me.specials.filter((c) => c.kind === 'x').length;
    const opts = ['+', '-', '/'].concat(xs ? ['*'] : []);
    let h = '';
    build.slots.forEach((id, i) => {
      const c = id == null ? null : me.numbers.find((n) => n.id === id);
      const rootOn = id != null && build.roots.includes(id);
      h += `<div class="slot" data-slot="${i}">${c ? cardHtml(c) : ''}${rs && c ? `<button class="rt ${rootOn ? 'on' : ''}" data-root="${id}" title="Square root">√</button>` : ''}</div>`;
      if (i < 3) h += `<select class="opsel" data-op="${i}">${opts.map((o) => `<option value="${o}" ${build.ops[i] === o ? 'selected' : ''}>${SYM[o]}</option>`).join('')}</select>`;
    });
    $('eqRow').innerHTML = h;
    const r = evaluate(me, { order: build.slots, ops: build.ops, roots: build.roots });
    $('eqValue').textContent = r.error ? '= ?' : `= ${fmt(r.value)}`;
    $('eqError').textContent = r.error && build.slots.every((x) => x != null) ? r.error : '';
    $('lowBtn').disabled = !!r.error; $('highBtn').disabled = !!r.error;
  }

  function renderResult() {
    const st = g();
    const box = $('resultBox');
    box.classList.toggle('hidden', !st.result);
    if (!st.result) return;
    const r = st.result;
    const name = (i) => esc(st.players[i].name);
    if (r.uncontested) {
      const [i, amt] = Object.entries(r.payouts)[0];
      box.innerHTML = `<h3>${name(i)} takes ${amt}</h3><p class="muted">Everyone else folded.</p>`;
      return;
    }
    const rows = r.rows.map((row) => {
      const win = row.seat === r.highWinner || row.seat === r.lowWinner;
      return `<div class="res-row ${win ? 'win' : ''}"><b>${name(row.seat)}</b><span class="muted">${row.side === 'high' ? 'High' : 'Low'}</span><span>${esc(row.text)}</span><span class="val">= ${fmt(row.value)}${r.payouts[row.seat] ? ` · +${r.payouts[row.seat]}` : ''}</span></div>`;
    }).join('');
    const head = r.rows.length ? `Pot of ${r.pot}` : `No one finished an equation. ${r.pot} carries over.`;
    box.innerHTML = `<h3>${head}</h3>${rows}`;
  }

  function renderGame() {
    const st = g();
    $('handLabel').textContent = st.finished ? 'Final standings' : `Hand ${st.handNo} of ${st.maxHands}`;
    const turnName = st.turn >= 0 && st.players[st.turn] ? st.players[st.turn].name : '';
    const phases = {
      betting: `Betting round ${st.street}${turnName ? `: ${turnName}${st.turn === room.seat ? ' (you)' : ''}` : ''}`,
      build: 'Build your equations',
      result: 'Showdown',
      over: 'Game over',
    };
    $('phaseLabel').textContent = phases[st.phase] || '';
    $('pot').textContent = st.pot;
    renderSeats();
    renderMine();
    renderResult();
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<li>${esc(l)}</li>`).join('');
    $('overBox').classList.toggle('hidden', !st.finished);
    if (st.finished) {
      const top = Math.max(...st.players.map((p) => p.chips));
      const winners = st.players.filter((p) => p.chips === top).map((p) => p.name);
      $('winner').textContent = winners.length > 1 ? `Tie: ${winners.join(' and ')} with ${top} chips` : `${winners[0]} wins with ${top} chips!`;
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

  // ---------- actions ----------
  const act = (type, amount) => socket.emit('act', { type, amount });
  $('foldBtn').onclick = () => act('fold');
  $('checkBtn').onclick = () => act('check');
  $('callBtn').onclick = () => act('call');
  $('betBtn').onclick = () => act('bet', Number($('betAmt').value));
  $('myCards').addEventListener('click', (e) => {
    const c = e.target.closest('.c.pick');
    if (!c || !build) return;
    const id = Number(c.dataset.id);
    if (build.slots.includes(id)) return;
    const free = build.slots.indexOf(null);
    if (free < 0) return;
    build.slots[free] = id;
    renderMine();
  });
  $('eqRow').addEventListener('click', (e) => {
    const rt = e.target.closest('.rt');
    if (rt) {
      const id = Number(rt.dataset.root);
      const rs = mePlayer().specials.filter((c) => c.kind === 'root').length;
      if (build.roots.includes(id)) build.roots = build.roots.filter((x) => x !== id);
      else if (build.roots.length < rs) build.roots.push(id);
      else toast(`You have ${rs} √ card${rs > 1 ? 's' : ''}`);
      return renderMine();
    }
    const slot = e.target.closest('.slot');
    if (slot && !e.target.closest('select')) {
      const i = Number(slot.dataset.slot);
      const id = build.slots[i];
      build.slots[i] = null;
      build.roots = build.roots.filter((x) => x !== id);
      renderMine();
    }
  });
  $('eqRow').addEventListener('change', (e) => {
    const s = e.target.closest('.opsel');
    if (!s) return;
    build.ops[Number(s.dataset.op)] = s.value;
    renderMine();
  });
  $('clearEq').onclick = () => { build = null; renderMine(); };
  const submit = (side) => socket.emit('submit', { eq: { order: build.slots, ops: build.ops, roots: build.roots }, side });
  $('lowBtn').onclick = () => submit('low');
  $('highBtn').onclick = () => submit('high');
  $('changeBtn').onclick = () => socket.emit('unsubmit');

  // Countdown bar.
  (function loop() {
    const st = g();
    let frac = 0;
    if (st && !st.finished && st.deadline) {
      const total = st.phase === 'betting' ? 45000 : st.phase === 'build' ? 120000 : 12000;
      frac = Math.max(0, Math.min(1, (st.deadline - (Date.now() + offset)) / total));
    }
    $('timerBar').style.width = `${frac * 100}%`;
    requestAnimationFrame(loop);
  })();
})();
