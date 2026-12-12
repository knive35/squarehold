'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/lastgrain');
  const KEY = 'lgr';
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
  const PC = ['#e4572e', '#2d7dd2', '#2f8f55', '#8e44ad', '#d4a017', '#16a2a2', '#c2185b', '#6d4c41'];
  const GEMS = [
    { name: 'ruby', c: '#e0314b', d: '#8f1027' }, { name: 'sapphire', c: '#2d6fd2', d: '#163f85' },
    { name: 'emerald', c: '#22a06b', d: '#0f5e3c' }, { name: 'topaz', c: '#f0a020', d: '#a3610a' },
    { name: 'amethyst', c: '#9b4fd1', d: '#5a2287' }, { name: 'aquamarine', c: '#27b6c4', d: '#11707a' },
    { name: 'rose quartz', c: '#e86aa6', d: '#a3326a' },
  ];
  const gemOf = (r) => GEMS[(r - 1) % GEMS.length];
  let uid = 0;
  // A cut gem in a 30 x 30 box.
  function gem(r, size = 30) {
    const g = gemOf(r), id = `g${uid++}`;
    return `<svg viewBox="0 0 30 30" width="${size}" height="${size}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".7"/><stop offset=".35" stop-color="${g.c}"/><stop offset="1" stop-color="${g.d}"/></linearGradient></defs>
      <path d="M8 4h14l6 7-13 16L2 11z" fill="url(#${id})" stroke="${g.d}" stroke-width="1" stroke-linejoin="round"/>
      <path d="M2 11h26M8 4l3 7 4-7 4 7 3-7M11 11l4 16 4-16" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width=".8"/>
      <path d="M9 6l2 4" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".8"/></svg>`;
  }
  // An hourglass in a 100 x 150 box. frac = sand still on top (0..1).
  function hourglass(frac, { color = '#7a4a24', falling = false, dim = false } = {}) {
    const id = `h${uid++}`;
    frac = Math.max(0, Math.min(1, frac));
    const glass = 'M18 12 H82 C82 45 56 64 52 75 C56 86 82 105 82 138 H18 C18 105 44 86 48 75 C44 64 18 45 18 12 Z';
    const topH = frac * 58, topY = 75 - topH;
    const botTop = 137 - (1 - frac) * 52;
    const top = frac > 0.002 ? `<path d="M10 ${topY + (falling ? 0 : 0)} Q50 ${topY + (falling ? 7 : 0)} 90 ${topY} V76 H10 Z" fill="url(#${id}s)"/>` : '';
    const bot = frac < 0.998 ? `<path d="M10 138 V${botTop + 9} Q50 ${botTop - 7} 90 ${botTop + 9} V138 Z" fill="url(#${id}s)"/>` : '';
    const stream = falling && frac > 0 ? `<rect x="49.1" y="74" width="1.8" height="${Math.max(0, botTop - 72)}" fill="#e6ae62" class="stream"/><g class="grains" fill="#f3c77a"><circle cx="50" cy="90" r=".9"/><circle cx="50.6" cy="104" r=".8"/><circle cx="49.4" cy="118" r=".8"/></g>` : '';
    return `<svg viewBox="0 0 100 150" ${dim ? 'opacity=".55"' : ''}><defs>
      <linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4bd62"/><stop offset="1" stop-color="#c8742c"/></linearGradient>
      <linearGradient id="${id}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a6234"/><stop offset="1" stop-color="#5e3517"/></linearGradient>
      <linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset=".3" stop-color="#e8f4f8" stop-opacity=".06"/><stop offset="1" stop-color="#bcd6e0" stop-opacity=".18"/></linearGradient>
      <clipPath id="${id}c"><path d="${glass}"/></clipPath></defs>
      <rect x="9" y="10" width="6" height="130" rx="2" fill="${color}"/><rect x="85" y="10" width="6" height="130" rx="2" fill="${color}"/>
      <path d="${glass}" fill="#e9f3f7" fill-opacity=".22"/>
      <g clip-path="url(#${id}c)">${top}${bot}${stream}</g>
      <path d="${glass}" fill="url(#${id}g)" stroke="#fff" stroke-opacity=".8" stroke-width="1.6"/>
      <path d="M24 18 C25 40 38 58 45 68" stroke="#fff" stroke-width="2.5" stroke-linecap="round" fill="none" opacity=".7"/>
      <rect x="3" y="2" width="94" height="11" rx="4" fill="url(#${id}w)"/><rect x="3" y="137" width="94" height="11" rx="4" fill="url(#${id}w)"/>
      <rect x="3" y="9" width="94" height="2.5" fill="${color}"/><rect x="3" y="138.5" width="94" height="2.5" fill="${color}"/>
      <circle cx="12" cy="7.5" r="1.6" fill="#f0c47a"/><circle cx="88" cy="7.5" r="1.6" fill="#f0c47a"/><circle cx="12" cy="142.5" r="1.6" fill="#f0c47a"/><circle cx="88" cy="142.5" r="1.6" fill="#f0c47a"/></svg>`;
  }
  // A small lantern: lit while that player holds anything (bluff mode).
  function lantern(lit) {
    return `<svg viewBox="0 0 20 26"><path d="M7 3h6M10 1v2" stroke="#5e3517" stroke-width="1.6" stroke-linecap="round"/>
      ${lit ? '<circle cx="10" cy="14" r="10" fill="#ffcf7a" opacity=".35"/>' : ''}
      <rect x="4" y="4" width="12" height="3" rx="1" fill="#7a4a24"/><rect x="4" y="21" width="12" height="3" rx="1" fill="#7a4a24"/>
      <rect x="5" y="7" width="10" height="14" rx="3" fill="${lit ? '#ffd58a' : '#5d5560'}" stroke="#7a4a24" stroke-width="1.2"/>
      ${lit ? '<path d="M10 10c2 2 2 4 0 7-2-3-2-5 0-7z" fill="#e4572e"/>' : ''}</svg>`;
  }
  $('fakeIcon').innerHTML = lantern(true);
  const mini = (seat, px = 22) => `<span style="display:inline-block;width:${px * 0.67}px;height:${px}px">${hourglass(0.6, { color: PC[seat % PC.length] })}</span>`;
  // Dusk over the dunes, with an hourglass and a few gems.
  function scene() {
    const id = `s${uid++}`;
    const gemAt = (r, x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">${gem(r).replace(/<\/?svg[^>]*>/g, '')}</g>`;
    return `<svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice"><defs>
      <linearGradient id="${id}k" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3d2a5a"/><stop offset=".55" stop-color="#d9775a"/><stop offset="1" stop-color="#f7c88a"/></linearGradient>
      <linearGradient id="${id}d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d99a5c"/><stop offset="1" stop-color="#9c5b34"/></linearGradient></defs>
      <rect width="400" height="220" fill="url(#${id}k)"/>
      <circle cx="300" cy="120" r="34" fill="#ffd9a0" opacity=".9"/>
      <g fill="#fff" opacity=".8"><circle cx="40" cy="22" r="1.2"/><circle cx="120" cy="40" r="1"/><circle cx="210" cy="16" r="1.3"/><circle cx="350" cy="30" r="1"/><circle cx="80" cy="60" r=".8"/></g>
      <path d="M0 150 Q90 110 190 145 T400 135 V220 H0Z" fill="#c4834d"/>
      <path d="M0 180 Q120 140 240 175 T400 165 V220 H0Z" fill="url(#${id}d)"/>
      <g transform="translate(160 40) scale(.98)">${hourglass(0.62, { color: '#b5652b', falling: true }).replace(/<\/?svg[^>]*>/g, '')}</g>
      ${gemAt(1, 70, 168, 1.3)}${gemAt(2, 290, 172, 1.1)}${gemAt(3, 330, 160, .9)}${gemAt(4, 105, 182, .9)}</svg>`;
  }
  $('heroArt').innerHTML = scene();

  const fmt = (ms) => {
    if (ms == null) return '–';
    const s = Math.max(0, ms) / 1000;
    if (s < 60) return `${s.toFixed(2)} s`;
    const m = Math.floor(s / 60);
    return `${m}:${(s - m * 60).toFixed(2).padStart(5, '0')}`;
  };
  const fmtBank = (ms) => { const s = Math.max(0, Math.ceil(ms / 100) / 10); const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };

  // ---------- lobby ----------
  const PRESETS = { quick: { bankSec: 60, rounds: 5 }, standard: { bankSec: 120, rounds: 9 }, long: { bankSec: 300, rounds: 13 }, marathon: { bankSec: 600, rounds: 19 } };
  const parseOpt = (v) => (/^\d+$/.test(v) ? Number(v) : v);
  for (const s of document.querySelectorAll('#hostSettings select')) s.onchange = () => socket.emit('settings', { [s.dataset.opt]: parseOpt(s.value) });
  for (const b of document.querySelectorAll('#presets button')) b.onclick = () => socket.emit('settings', PRESETS[b.dataset.preset]);
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');

  function renderLobby() {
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
      const my = playing ? seat++ : -1;
      return `<li class="${p.online ? '' : 'off'}">${my >= 0 ? mini(my, 26) : ''}${esc(p.name)}${i === room.me ? ' (you)' : ''}<span class="tag">${p.isHost ? 'Host · ' : ''}${my >= 0 ? 'Playing' : 'Watching'}</span></li>`;
    }).join('') + [...Array(bots)].map((_, b) => `<li>${mini(humans + b, 26)}${['Sable', 'Juniper', 'Marrow', 'Tamsin', 'Quill'][b]}<span class="tag">Bot</span></li>`).join('');
    for (const sel of document.querySelectorAll('#hostSettings select')) { sel.value = String(s[sel.dataset.opt]); sel.disabled = !room.isHost; }
    for (const b of document.querySelectorAll('#presets button')) {
      const p = PRESETS[b.dataset.preset];
      b.classList.toggle('on', p.bankSec === s.bankSec && p.rounds === s.rounds);
      b.disabled = !room.isHost;
    }
    if (!$('preview').firstChild) $('preview').innerHTML = scene();
    const per = s.bankSec / s.rounds;
    $('castBox').innerHTML = k < 2 ? 'Need 2 players: invite a friend or add a bot.'
      : `<b>${k} players</b>, <b>${fmtBank(s.bankSec * 1000)}</b> of sand each, <b>${s.rounds} gems</b> up for grabs${s.finalDouble === 'yes' ? ' (the last one counts double)' : ''}. Spread evenly, that's about <b>${per.toFixed(0)} s</b> a round, but you can't win them all.${s.bluff !== 'off' ? ` Lanterns are public and everyone gets a fake button (${s.bluff === 'unlimited' ? 'unlimited bluffs' : `${s.bluff} bluffs each`}).` : ''}`;
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = k < 2;
    $('startBtn').textContent = k < 2 ? 'Waiting for a second player (or add a bot)' : 'Start';
    $('waitHost').classList.toggle('hidden', room.isHost);
  }

  // ---------- holding ----------
  const g = () => room && room.game;
  const seated = () => room && room.seat >= 0 && g();
  let down = false; // the button or space bar is physically down
  function press() {
    if (!seated() || down) return;
    down = true;
    const st = g();
    if (st.phase === 'ready' && st.me.bank > 0) socket.emit('press');
    paint();
  }
  function release() {
    if (!down) return;
    down = false;
    if (seated()) socket.emit('release'); // the server ignores it if you weren't holding
    paint();
  }
  const btn = $('holdBtn');
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); try { btn.setPointerCapture(e.pointerId); } catch {} press(); });
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
  btn.addEventListener('lostpointercapture', release);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  btn.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '') || rules.open) return;
    if (!seated() || $('gameScreen').classList.contains('hidden')) return;
    e.preventDefault(); press();
  });
  window.addEventListener('keyup', (e) => { if (e.code === 'Space') { e.preventDefault(); release(); } });
  // The fake button: lights your lantern without spending sand.
  let downFake = false;
  const bluffOn = () => g() && g().options.bluff && g().options.bluff !== 'off';
  function pressFake() {
    if (!seated() || downFake || !bluffOn()) return;
    downFake = true;
    socket.emit('press', { kind: 'fake' });
    paint();
  }
  function releaseFake() {
    if (!downFake) return;
    downFake = false;
    if (seated()) socket.emit('release', { kind: 'fake' });
    paint();
  }
  const fbtn = $('fakeBtn');
  fbtn.addEventListener('pointerdown', (e) => { e.preventDefault(); try { fbtn.setPointerCapture(e.pointerId); } catch {} pressFake(); });
  fbtn.addEventListener('pointerup', releaseFake);
  fbtn.addEventListener('pointercancel', releaseFake);
  fbtn.addEventListener('lostpointercapture', releaseFake);
  fbtn.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyF' || e.repeat || e.ctrlKey || e.metaKey || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '') || rules.open) return;
    if (!seated() || $('gameScreen').classList.contains('hidden')) return;
    e.preventDefault(); pressFake();
  });
  window.addEventListener('keyup', (e) => { if (e.code === 'KeyF') releaseFake(); });
  window.addEventListener('blur', () => { release(); releaseFake(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { release(); releaseFake(); } });

  // ---------- game ----------
  const serverNow = () => Date.now() + offset;
  const name = (i) => (i === room.seat ? 'You' : g().players[i].name);

  // Live numbers for this instant: how long I've held and how much sand is left.
  function live() {
    const st = g(), me = st.me;
    if (!me) return { holding: false, bank: null };
    const holding = me.holding && st.phase === 'auction';
    const el = holding ? Math.max(0, Math.min(me.bank, serverNow() - st.auctionStart)) : 0;
    return { holding, el, bank: me.bank - el };
  }

  // Called every frame while a round is live, and after every update.
  function paint() {
    const st = g();
    if (!st || $('gameScreen').classList.contains('hidden')) return;
    const me = st.me, L = live();
    const clockHidden = st.options.clock === 'hidden';
    const color = room.seat >= 0 ? PC[room.seat % PC.length] : '#7a4a24';
    const frac = me ? (clockHidden && L.holding ? me.bank : L.bank) / st.bankMs : 1;
    const key = `${frac.toFixed(3)}|${L.holding}|${color}|${me ? me.bank <= 0 : 0}`;
    if (paint.key !== key) { paint.key = key; $('glass').innerHTML = hourglass(frac, { color, falling: L.holding, dim: !me || me.bank <= 0 }); }
    const visual = (me && me.holding) || (down && st.phase === 'ready');
    btn.classList.toggle('down', !!visual);
    btn.disabled = !me;
    const bluffing = bluffOn() && me && ['ready', 'countdown', 'auction'].includes(st.phase);
    fbtn.classList.toggle('hidden', !bluffing);
    if (bluffing) {
      fbtn.classList.toggle('down', !!me.fake || downFake);
      $('fakeLeft').textContent = me.fakesLeft == null ? 'unlimited bluffs' : me.fakeFree ? `in use this round · ${me.fakesLeft} left` : `${me.fakesLeft} bluff${me.fakesLeft === 1 ? '' : 's'} left`;
      fbtn.disabled = me.fakesLeft === 0 && !me.fakeFree;
    }

    // Countdown numbers.
    const left = st.phaseEnd != null ? st.phaseEnd - serverNow() : null;
    let count = '';
    if (st.phase === 'countdown' && left != null) count = String(Math.max(1, Math.ceil(left / 1000)));
    else if (st.phase === 'auction' && serverNow() - st.auctionStart < 700 && me && me.inRound) count = 'Go';
    $('count').textContent = count;
    $('count').classList.toggle('hidden', !count);

    let big = '', small = '', hint = '';
    const bankTxt = me ? `${fmtBank(me.bank)} of sand left` : '';
    if (!me) {
      big = st.phase === 'auction' ? 'The sand is running…' : '';
      hint = 'You are watching this game. You can\'t see who is still holding either.';
    } else if (st.phase === 'ready') {
      if (me.bank <= 0) { big = 'Out of sand'; hint = 'Your hourglass is empty. You can still watch who wins the rest.'; }
      else if (me.holding) { big = 'Ready'; small = bankTxt; hint = 'Keep holding. The countdown starts when everyone is ready.'; }
      else { big = 'Press and hold'; small = bankTxt; hint = 'Hold the hourglass (or the space bar) to get ready for this round.'; }
      if (left != null) hint += ` Starting anyway in ${Math.max(0, Math.ceil(left / 1000))} s.`;
    } else if (st.phase === 'countdown') {
      if (me.holding) { big = 'Get set…'; small = bankTxt; hint = 'Let go now to sit this round out for free. Keep holding to bid.'; }
      else { big = 'Sitting out'; small = bankTxt; hint = 'You let go before the sand started, so this round costs you nothing.'; }
    } else if (st.phase === 'auction') {
      if (me.inRound && me.holding) {
        big = clockHidden ? 'Holding…' : fmt(L.el);
        small = clockHidden ? 'Count in your head' : `${fmtBank(L.bank)} left`;
        hint = bluffOn() ? 'Let go whenever you like. Rivals see your lantern go out, unless you hold the fake button first.' : 'Let go whenever you like. You won\'t know when the others let go.';
      } else if (me.inRound) {
        big = `You held ${fmt(me.held)}`; small = bankTxt;
        hint = me.fake ? 'Your lantern is still lit with a fake hold. Waiting for everyone else to let go…' : 'Waiting for everyone else to let go…';
      } else { big = me.fake ? 'Bluffing' : 'Sitting out'; small = bankTxt; hint = me.fake ? 'Your lantern is lit, but you aren\'t bidding and spend nothing.' : 'The others are bidding. Your sand is safe this round.'; }
    } else if (st.phase === 'result' || st.phase === 'over') {
      big = ''; small = '';
      hint = st.phase === 'result' && left != null ? `Next round in ${Math.max(0, Math.ceil(left / 1000))} s` : '';
      if (me) big = `<small>${bankTxt}</small>`;
    }
    $('readout').innerHTML = `${big.startsWith('<') ? big : esc(big)}${small ? `<small>${esc(small)}</small>` : ''}`;
    $('hint').textContent = hint;
  }

  function renderGame() {
    const st = g();
    const gm = gemOf(st.round);
    const live_ = ['ready', 'countdown', 'auction'].includes(st.phase);
    let banner;
    if (st.phase === 'over') banner = 'Game over';
    else banner = `Round ${st.round} of ${st.rounds} · the ${gm.name}${st.value > 1 ? ' (worth 2)' : ''}${st.phase === 'ready' ? ' · get ready' : st.phase === 'countdown' ? ' · countdown' : st.phase === 'auction' ? ' · the sand is running' : ''}`;
    $('banner').textContent = banner;
    $('banner').classList.toggle('go', st.phase === 'auction');

    // Gem strip: one gem per round.
    $('gemStrip').innerHTML = [...Array(st.rounds)].map((_, k) => {
      const r = k + 1, h = st.history[k];
      const cls = h ? (h.winner == null ? 'void' : '') : r === st.round && live_ ? 'now' : 'future';
      const dot = h && h.winner != null ? `<span class="who" style="background:${PC[h.winner % PC.length]}" title="${esc(st.players[h.winner].name)}"></span>` : '';
      const x2 = st.options.finalDouble === 'yes' && r === st.rounds ? '<span class="x2">×2</span>' : '';
      return `<div class="gem ${cls}" title="Round ${r}: ${gemOf(r).name}">${gem(r)}${dot}${x2}</div>`;
    }).join('');

    // Players.
    $('players').innerHTML = st.players.map((p, i) => {
      const bar = p.bank != null ? `<div class="bar"><i style="width:${(100 * p.bank / st.bankMs).toFixed(1)}%"></i></div><span class="muted small">${fmtBank(p.bank)} left</span>` : '<span class="muted small">sand hidden</span>';
      const rdy = st.phase === 'ready' && p.ready != null ? `<span class="rdy ${p.ready ? 'yes' : 'no'}">${p.ready ? 'ready' : p.online ? 'waiting' : 'offline'}</span>` : '';
      const place = p.place ? `<span class="place">#${p.place}</span>` : '';
      const lamp = p.lit != null && st.phase !== 'ready' ? `<span class="lamp" title="${p.lit ? 'Lantern lit' : 'Lantern out'}">${lantern(p.lit)}</span>` : '';
      return `<div class="pl${i === room.seat ? ' me' : ''}${p.online ? '' : ' off'}" style="--c:${PC[i % PC.length]}">${mini(i, 26)}<div class="name"><b>${esc(p.name)}${i === room.seat ? ' (you)' : ''}${p.bot ? ' <span class="muted small">bot</span>' : ''}</b>${bar}</div><div class="score">${place}${rdy}${lamp}${p.gems}${gem(1, 18).replace('<svg', '<svg aria-label="gems"')}</div></div>`;
    }).join('');

    // History.
    $('history').innerHTML = st.history.length ? st.history.slice().reverse().map((h) => {
      const who = h.winner != null ? `<span class="tok" style="background:${PC[h.winner % PC.length]}"></span>` : '<span></span>';
      const what = h.winner != null ? `<b>${esc(name(h.winner))}</b>${h.value > 1 ? ' (+2)' : ''}` : h.bidders === 0 ? 'Nobody bid' : h.tie ? 'Tie, no winner' : 'No winner';
      const t = h.winTime != null ? fmt(h.winTime) : '';
      const times = h.times ? h.times.map((x, i) => `${esc(name(i))} ${x == null ? 'sat out' : fmt(x)}`).join(' · ') : room.seat >= 0 ? `You: ${h.mine == null ? 'sat out' : fmt(h.mine)}` : '';
      return `<div class="h">${gem(h.round, 18)}${who}<span>${what}</span><span class="t">${t}</span>${times ? `<span class="times">${times}</span>` : ''}</div>`;
    }).join('') : '<p class="muted small">No rounds yet.</p>';

    // Result card.
    const last = st.history[st.history.length - 1];
    const showRes = (st.phase === 'result') && last;
    $('resultBox').classList.toggle('hidden', !showRes);
    if (showRes) {
      const gn = gemOf(last.round).name;
      let head;
      if (last.winner != null) head = last.winner === room.seat ? `You win the ${gn}!` : `${esc(st.players[last.winner].name)} takes the ${gn}`;
      else if (last.bidders === 0) head = `Nobody bid. The ${gn} is lost.`;
      else if (last.tie) head = `A tie! Nobody takes the ${gn}.`;
      else head = `Nobody takes the ${gn}.`;
      const time = last.winTime != null ? `<p>${last.winner != null ? 'Held for' : 'Both held'} <b>${fmt(last.winTime)}</b></p>` : '<p class="muted small">Winning time is secret.</p>';
      const mine = room.seat >= 0 ? `<p class="muted small">${last.mine == null ? 'You sat out.' : `You held ${fmt(last.mine)}.`}</p>` : '';
      $('resultBox').innerHTML = `${gem(last.round, 54)}<h3>${head}</h3>${time}${mine}`;
    }

    // Game over.
    const over = st.phase === 'over';
    $('overBox').classList.toggle('hidden', !over);
    if (over) {
      const tops = st.players.map((p, i) => ({ ...p, i })).filter((p) => p.place === 1);
      const gems = tops[0].gems;
      $('winner').textContent = tops.length > 1 ? `Shared win: ${tops.map((p) => name(p.i)).join(' & ')} (${gems} gem${gems === 1 ? '' : 's'})`
        : tops[0].i === room.seat ? `You win with ${gems} gem${gems === 1 ? '' : 's'}!` : `${tops[0].name} wins with ${gems} gem${gems === 1 ? '' : 's'}`;
      $('againBtn').classList.toggle('hidden', !room.isHost);
      $('toLobbyBtn').classList.toggle('hidden', !room.isHost);
      $('againWait').classList.toggle('hidden', room.isHost);
    }
    paint();
  }

  socket.on('room', (r) => {
    offset = r.now - Date.now();
    room = r;
    $('roomTag').textContent = `Room ${r.code}`;
    $('roomTag').classList.remove('hidden');
    if (!r.game) { show('lobby'); renderLobby(); return; }
    // Still holding the button from before? Count it as getting ready.
    const st = r.game;
    if (down && r.seat >= 0 && st.phase === 'ready' && st.me && !st.me.holding && st.me.bank > 0) socket.emit('press');
    show('gameScreen');
    renderGame();
  });

  (function loop() {
    const st = g();
    if (st && ['ready', 'countdown', 'auction', 'result'].includes(st.phase)) paint();
    requestAnimationFrame(loop);
  })();
})();
