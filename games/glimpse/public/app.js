'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/glimpse');
  const KEY = 'glimpse';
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
  const { face, back, emblem, scene } = window.GlimpseArt;
  const LG = window.GlimpseLogic;
  const PC = ['#e4572e', '#3a8ee6', '#3fae6a', '#a463d6', '#e0b02c', '#1fb5b0', '#e45c9b', '#8a9a5b'];
  $('heroArt').innerHTML = scene();
  $('logo').innerHTML = emblem(26);
  const avatar = (seat, nm, px = 30) => `<span class="ava" style="--c:${PC[seat % PC.length]};width:${px}px;height:${px}px;font-size:${px * 0.5}px">${esc((nm || '?')[0].toUpperCase())}</span>`;
  const MAXP = 8;

  // ---------- lobby ----------
  const PRESETS = {
    classic: { mode: 'table', target: 5, cards: 16, glimpseSec: 20, pickSec: 60, river: 'after', peeks: 0, ties: 'none' },
    quick: { mode: 'table', target: 3, cards: 12, glimpseSec: 20, pickSec: 30, river: 'before', peeks: 1, ties: 'split' },
    ladder: { mode: 'ladder', seed: 'deal', cards: 16, glimpseSec: 20, pickSec: 60, river: 'after', peeks: 0 },
    sharp: { mode: 'table', target: 5, cards: 20, glimpseSec: 10, pickSec: 60, river: 'after', peeks: 0, ties: 'none' },
  };
  const parseOpt = (v) => (/^\d+$/.test(v) ? Number(v) : v);
  for (const s of document.querySelectorAll('#hostSettings select')) s.onchange = () => socket.emit('settings', { [s.dataset.opt]: parseOpt(s.value) });
  for (const b of document.querySelectorAll('#presets button')) b.onclick = () => socket.emit('settings', PRESETS[b.dataset.preset]);
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');
  const BOTS = ['Madame Iris', 'Old Lantern', 'The Owl', 'Velvet', 'Mirror Jack', 'Quill', 'Nocturne'];
  const SKILLS = { easy: 'hazy', normal: 'steady', sharp: 'sharp' };

  const cardBtn = (c, o = {}) => {
    const cls = ['cardslot', o.cls || ''].join(' ');
    const inner = c === undefined ? '' : c ? face(c) : back({ glow: o.glow });
    const pos = o.pos ? `<span class="pos">${o.pos}</span>` : '';
    const dots = o.dots && o.dots.length ? `<span class="dots">${o.dots.join('')}</span>` : '';
    return o.click ? `<button class="${cls}" data-i="${o.i}" aria-label="Card ${o.pos || ''}">${inner}${pos}${dots}</button>` : `<div class="${cls}">${inner}${pos}${dots}</div>`;
  };

  function sampleBoard(n) {
    const d = LG.deck();
    let a = 7;
    const r = () => { a = (a * 9301 + 49297) % 233280; return a / 233280; };
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    return d.slice(0, n);
  }

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    const s = room.settings;
    const online = room.people.filter((p) => p.online);
    const humans = Math.min(MAXP, online.length);
    const bots = Math.min(s.bots, MAXP - humans);
    const k = humans + bots;
    let seat = 0;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => {
      const playing = p.online && seat < MAXP;
      const my = playing ? seat++ : -1;
      return `<li class="${p.online ? '' : 'off'}">${my >= 0 ? avatar(my, p.name, 26) : ''}${esc(p.name)}${i === room.me ? ' (you)' : ''}<span class="tag">${p.isHost ? 'Host · ' : ''}${my >= 0 ? 'Playing' : 'Watching'}</span></li>`;
    }).join('') + [...Array(bots)].map((_, b) => `<li>${avatar(humans + b, BOTS[b], 26)}${BOTS[b]}<span class="tag">Bot · ${SKILLS[s.skill]} memory</span></li>`).join('');
    for (const sel of document.querySelectorAll('#hostSettings select')) { sel.value = String(s[sel.dataset.opt]); sel.disabled = !room.isHost; }
    for (const l of document.querySelectorAll('#hostSettings label[data-for]')) l.classList.toggle('hidden', l.dataset.for !== s.mode);
    for (const b of document.querySelectorAll('#presets button')) {
      const p = PRESETS[b.dataset.preset];
      b.classList.toggle('on', Object.keys(p).every((x) => p[x] === s[x]));
      b.disabled = !room.isHost;
    }
    const { cols } = LG.shape(s.cards);
    const sb = sampleBoard(s.cards);
    $('preview').innerHTML = `<div class="board" style="grid-template-columns:repeat(${cols}, var(--cw))">${sb.map((c, i) => cardBtn(i % 3 === 1 ? null : c)).join('')}</div>`;
    const ladder = s.mode === 'ladder' && k >= 3;
    const fmt = ladder
      ? `a <b>ladder</b> ${s.seed === 'deal' ? 'set by a seeding deal' : 'drawn by lot'}: the bottom two duel and the winner climbs. The bottom ${k >= 6 ? 'two fall' : 'player falls'}.`
      : `<b>first to ${s.target} deals</b>${s.mode === 'ladder' ? ' (a ladder needs 3 or more players, so this plays as a table game)' : ''}; tied best hands ${s.ties === 'split' ? 'all score' : 'score nothing'}.`;
    $('castBox').innerHTML = k < 2 ? 'Glimpse needs two players: add a bot or invite a friend.'
      : `<b>${k} players</b>, ${fmt} <b>${s.cards} cards</b> to memorise in <b>${s.glimpseSec} seconds</b>, ${s.pickSec} seconds to pick. Shared cards ${s.river === 'before' ? 'are shown while you look' : 'come after the board turns over'}.${s.peeks ? ` ${s.peeks} peek${s.peeks > 1 ? 's' : ''} each.` : ''}`;
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = k < 2;
    $('waitHost').classList.toggle('hidden', room.isHost);
  }

  // ---------- game ----------
  const g = () => room && room.game;
  const serverNow = () => Date.now() + offset;
  const nm = (i) => (i === g().me ? 'You' : g().players[i].name);
  const secsLeft = (t) => (t == null ? null : Math.max(0, Math.ceil((t - serverNow()) / 1000)));
  const clock = (t) => (t ? `<span class="clock" data-end="${t}">${secsLeft(t)}</span>` : '');
  let sel = [];
  let selDeal = 0;
  let peekMode = false;
  let lastPhase = '';

  const iPlay = (st) => st.me >= 0 && st.playing.includes(st.me);

  function banner(st) {
    const head = st.stage === 'table' ? `Deal ${st.dealNo}` : st.stage === 'seed' ? 'Seeding deal' : `Duel ${st.dealNo - (st.options.seed === 'deal' ? 1 : 0)}`;
    const me = iPlay(st);
    switch (st.phase) {
      case 'ready': return { cls: '', html: `${head} · Shuffling… the cards turn up in ${clock(st.phaseEnd)}` };
      case 'glimpse': return { cls: me ? 'go' : '', html: `${head} · ${me ? 'Memorise the board!' : 'The board is face up'} ${clock(st.phaseEnd)}` };
      case 'pick': return { cls: me && !st.myLocked ? 'go' : '', html: `${head} · ${!me ? 'Players are picking' : st.myLocked ? 'Locked in. Waiting for the others' : 'Pick two face-down cards'} ${clock(st.phaseEnd)}` };
      case 'reveal': return { cls: '', html: `${head} · Cards up · next deal in ${clock(st.phaseEnd)}` };
      case 'over': return { cls: 'go', html: st.stage === 'table' ? 'The last card is turned: game over' : 'The ladder has settled: game over' };
      default: return { cls: '', html: '' };
    }
  }

  function renderDuel(st) {
    const bar = $('duelBar');
    const pair = st.phase === 'reveal' || st.phase === 'over' ? null : st.streak;
    if (st.stage !== 'duel' || !pair || st.finished) { bar.classList.add('hidden'); return; }
    const who = (s) => `<span class="who">${avatar(s, st.players[s].name, 24)}${esc(nm(s))} <span class="rung">#${st.ladder.indexOf(s) + 1}</span></span>`;
    bar.classList.remove('hidden');
    bar.innerHTML = `${who(st.streak.challenger)}<span class="vs">vs</span>${who(st.streak.opponent)}${st.streak.replays ? `<span class="rung">replay ${st.streak.replays}</span>` : ''}`;
  }

  function renderTable(st) {
    const n = st.size;
    const { cols } = LG.shape(n);
    const res = st.phase === 'reveal' || st.phase === 'over' ? st.result : null;
    const picking = st.phase === 'pick' && iPlay(st) && !st.myLocked;
    const flip = lastPhase !== st.phase && (st.phase === 'glimpse' || st.phase === 'reveal');
    // Cards each player picked, for the dots on the reveal.
    const by = {};
    if (res) for (const [s, h] of Object.entries(res.hands)) for (const i of h.picks) (by[i] ||= []).push(Number(s));
    const winCards = res && res.top.length === 1 && res.hands[res.top[0]] ? res.hands[res.top[0]].picks : [];
    const html = [...Array(n)].map((_, i) => {
      const c = st.board ? st.board[i] : null;
      const mine = res ? res.hands[st.me]?.picks || [] : sel;
      const cls = [
        mine.includes(i) && (picking || res || st.myLocked) ? 'sel' : '',
        picking && peekMode ? 'peekmode' : '',
        st.myPeeks.includes(i) && st.phase === 'pick' ? 'peeked' : '',
        res && winCards.includes(i) ? 'win' : '',
        res && !by[i] ? 'dim' : '',
        flip ? 'flipin' : '',
      ].join(' ');
      const dots = res ? (by[i] || []).map((s) => avatar(s, st.players[s].name, 16)) : null;
      return cardBtn(c, { i, pos: LG.label(i, n), click: picking, cls, dots });
    }).join('');
    $('board').className = `board${cols === 5 ? ' c5' : ''}`;
    $('board').style.gridTemplateColumns = `repeat(${cols}, var(--cw))`;
    $('board').innerHTML = html;
    $('river').innerHTML = [0, 1, 2].map((k) => cardBtn(st.river ? st.river[k] : st.phase === 'ready' ? undefined : null, { cls: st.river ? '' : st.phase === 'ready' ? 'empty' : '' })).join('');
    for (const b of document.querySelectorAll('#board button.cardslot')) b.onclick = () => tapCard(Number(b.dataset.i));
  }

  function tapCard(i) {
    const st = g();
    if (!st || st.phase !== 'pick' || st.myLocked) return;
    if (peekMode) {
      peekMode = false;
      if (st.myPeeks.includes(i)) return renderGame();
      socket.emit('peek', { card: i });
      return renderGame();
    }
    const at = sel.indexOf(i);
    if (at >= 0) sel.splice(at, 1);
    else if (sel.length < 2) sel.push(i);
    else sel = [sel[1], i];
    socket.emit('pick', { cards: sel });
    renderGame();
  }

  function waitChips(st, done) {
    return `<div class="waitchips">${st.playing.map((s) => `<span class="${done.includes(s) ? 'done' : ''}">${avatar(s, st.players[s].name, 18)}${esc(nm(s))}${done.includes(s) ? ' ✓' : ''}</span>`).join('')}</div>`;
  }

  function renderTray(st) {
    const tray = $('tray');
    const me = st.players[st.me];
    if (st.phase === 'reveal' || st.phase === 'over') { tray.classList.add('hidden'); return; }
    tray.classList.remove('hidden');
    if (!iPlay(st)) {
      tray.innerHTML = `<p class="muted center">${st.me < 0 ? 'You are watching this game.' : 'You sit this duel out and watch.'}</p>${st.phase === 'pick' ? waitChips(st, st.locked) : ''}`;
      return;
    }
    if (st.phase === 'ready') { tray.innerHTML = '<p class="muted center">Get ready to look…</p>'; return; }
    if (st.phase === 'glimpse') {
      const done = st.ready.includes(st.me);
      tray.innerHTML = `<div class="buttons"><button id="readyBtn" class="lock" ${done ? 'disabled' : ''}>${done ? 'Waiting for the others' : 'Got it: turn them over'}</button></div>${waitChips(st, st.ready)}`;
      $('readyBtn').onclick = () => socket.emit('ready');
      return;
    }
    const slots = [0, 1].map((k) => {
      const i = sel[k];
      return i == null ? '<span class="slot">&nbsp;</span>' : `<span class="slot on">${LG.label(i, st.size)}</span>`;
    }).join('<span>+</span>');
    const locked = st.myLocked;
    const peeks = me.peeksLeft;
    tray.innerHTML = `<div class="slots">${slots}<span class="muted small">+ the 3 shared cards</span></div>
      <div class="buttons">${locked ? '<p class="muted">Locked in.</p>' : `<button id="lockBtn" class="lock" ${sel.length === 2 ? '' : 'disabled'}>Lock in</button>
      ${st.options.peeks ? `<button id="peekBtn" class="peek ${peekMode ? 'on' : ''}" ${peeks ? '' : 'disabled'} title="Turn one card over for yourself only">${peekMode ? 'Tap a card to peek' : `Peek (${peeks} left)`}</button>` : ''}
      <button id="clearBtn" ${sel.length ? '' : 'disabled'}>Clear</button>`}</div>${waitChips(st, st.locked)}`;
    const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
    on('lockBtn', () => socket.emit('pick', { cards: sel, lock: true }));
    on('peekBtn', () => { peekMode = !peekMode; renderGame(); });
    on('clearBtn', () => { sel = []; socket.emit('pick', { cards: [] }); renderGame(); });
  }

  function renderResults(st) {
    const box = $('results');
    const res = st.phase === 'reveal' || st.phase === 'over' ? st.result : null;
    if (!res || !st.river) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    const seats = st.playing.slice().sort((a, b) => {
      const ha = res.hands[a], hb = res.hands[b];
      if (ha && hb) return LG.cmp(hb.value, ha.value);
      return ha ? -1 : hb ? 1 : 0;
    });
    let head;
    if (res.winner != null && !res.draw) head = `${esc(nm(res.winner))} ${res.winner === st.me ? 'win' : 'wins'} the ${res.stage === 'duel' ? 'duel' : 'deal'}${res.note === 'holds' ? ' (holds the higher rung)' : ''}`;
    else if (res.stage === 'seed') head = 'The ladder is set';
    else if (res.note === 'replay') head = 'Drawn: the duel is replayed';
    else head = res.top.length > 1 ? `Tie: ${res.top.map((s) => esc(nm(s))).join(' & ')}${st.options.ties === 'split' && res.stage === 'table' ? ' all score' : ''}` : 'No winner';
    const rows = seats.map((s) => {
      const h = res.hands[s];
      const top = res.top.includes(s);
      const five = h ? [...st.river.map((c) => cardBtn(c)), ...h.picks.map((i) => cardBtn(st.board[i], { cls: 'mine' }))].join('') : '';
      return `<div class="hand ${top ? 'top' : ''} ${h ? '' : 'none'}"><span class="who">${avatar(s, st.players[s].name, 22)}${esc(nm(s))}</span><span class="five">${five}</span>
        <span class="txt">${h ? `<b>${esc(h.text)}</b> <span class="muted">(${h.picks.map((i) => LG.label(i, st.size)).join(' + ')})</span>` : '<span class="muted">No hand: picked fewer than two cards</span>'}</span></div>`;
    }).join('');
    const b = res.best;
    box.innerHTML = `<h4>${head}</h4>${rows}<div class="bestline">Best hand on the board: <b>${esc(b.text)}</b> with ${b.picks.map((i) => `${LG.label(i, st.size)} (${LG.cardText(st.board[i])})`).join(' + ')}.</div>`;
  }

  function renderScores(st) {
    const o = st.options;
    if (st.stage === 'table') {
      $('scoreHead').textContent = 'Scores';
      const order = st.players.map((p, i) => i).sort((a, b) => st.players[b].points - st.players[a].points);
      $('scores').innerHTML = `<table class="scoretab"><tr><th></th><th>Deals won</th></tr>${order.map((i) => {
        const p = st.players[i];
        const done = st.locked.includes(i) && st.phase === 'pick';
        const tags = `${p.bot ? '<span class="tg">bot</span>' : ''}${done ? '<span class="tg gold">locked</span>' : ''}${o.peeks ? `<span class="tg blue" title="Peeks left">👁 ${p.peeksLeft}</span>` : ''}${p.online ? '' : '<span class="tg">away</span>'}`;
        const pips = `<span class="pips">${[...Array(o.target)].map((_, k) => `<i class="${k < p.points ? 'on' : ''}"></i>`).join('')}</span>`;
        return `<tr class="${i === st.me ? 'me' : ''}"><td class="nm">${avatar(i, p.name, 20)}${esc(nm(i))}${tags}</td><td class="tot">${p.points > o.target ? p.points : pips}</td></tr>`;
      }).join('')}</table>`;
      $('roundInfo').textContent = `first to ${o.target}`;
    } else {
      $('scoreHead').textContent = 'Ladder';
      const falls = st.falls || [];
      const duel = st.streak && st.phase !== 'reveal' ? [st.streak.challenger, st.streak.opponent] : [];
      $('scores').innerHTML = `<table class="scoretab"><tr><th>#</th><th></th><th>Wins</th></tr>${st.ladder.map((i, k) => {
        const p = st.players[i];
        const tags = `${p.bot ? '<span class="tg">bot</span>' : ''}${duel.includes(i) ? '<span class="tg blue">duel</span>' : ''}${falls.includes(i) ? '<span class="tg red">falls</span>' : ''}${p.online ? '' : '<span class="tg">away</span>'}`;
        return `<tr class="${i === st.me ? 'me' : ''}${duel.includes(i) ? ' duel' : ''}${falls.includes(i) ? ' fall' : ''}"><td>${k + 1}</td><td class="nm">${avatar(i, p.name, 20)}${esc(nm(i))}${tags}</td><td>${p.wins}</td></tr>`;
      }).join('')}</table>`;
      $('roundInfo').textContent = st.stage === 'seed' ? 'seeding' : `${st.ladder.length >= 6 ? 'bottom two fall' : 'bottom one falls'}`;
    }
  }

  function renderGame() {
    const st = g();
    if (!st) return;
    if (selDeal !== st.dealNo) { sel = []; peekMode = false; }
    selDeal = st.dealNo;
    if (st.phase === 'pick' && !sel.length && st.mySel.length) sel = st.mySel.slice();
    if (st.phase !== 'pick') peekMode = false;
    const b = banner(st);
    $('banner').className = `banner ${b.cls}`;
    $('banner').innerHTML = b.html;
    renderDuel(st);
    renderTable(st);
    renderTray(st);
    renderResults(st);
    renderScores(st);
    lastPhase = st.phase;
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<div class="l"><span class="h">#${l.deal}</span>${esc(l.text)}</div>`).join('');
    const over = st.phase === 'over';
    $('overBox').classList.toggle('hidden', !over);
    if (over) {
      const w = st.winners || [];
      const falls = st.falls || [];
      $('winner').textContent = st.stage === 'table'
        ? (w.length > 1 ? `Shared win: ${w.map(nm).join(' & ')}` : w[0] === st.me ? 'You win!' : `${st.players[w[0]].name} wins`)
        : (w[0] === st.me ? 'You top the ladder!' : `${st.players[w[0]].name} tops the ladder`);
      $('standing').innerHTML = st.standing.map((i, k) => {
        const p = st.players[i];
        const info = st.stage === 'table' ? `${p.points} deal${p.points === 1 ? '' : 's'}` : falls.includes(i) ? 'falls' : `${p.wins} duel win${p.wins === 1 ? '' : 's'}`;
        return `<div class="srow${w.includes(i) ? ' win' : ''}${falls.includes(i) ? ' fall' : ''}"><span class="pl">${k + 1}</span>${avatar(i, p.name, 22)}<span class="nm">${esc(nm(i))}</span><span>${info}</span></div>`;
      }).join('');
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

  // Keyboard: Enter locks in or says "got it"; Escape clears.
  document.addEventListener('keydown', (e) => {
    const st = g();
    if (!st || $('gameScreen').classList.contains('hidden') || e.target.tagName === 'INPUT') return;
    if (e.key === 'Enter') { const b = $('lockBtn') || $('readyBtn'); if (b && !b.disabled) { e.preventDefault(); b.click(); } }
    else if (e.key === 'Escape' && sel.length && st.phase === 'pick' && !st.myLocked) { sel = []; socket.emit('pick', { cards: [] }); renderGame(); }
  });

  // Tick the visible clocks.
  setInterval(() => {
    for (const c of document.querySelectorAll('.clock[data-end]')) {
      const left = secsLeft(Number(c.dataset.end));
      c.textContent = left;
      c.classList.toggle('low', left <= 5);
    }
  }, 250);
})();
