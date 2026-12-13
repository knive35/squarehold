'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/calledshot');
  const KEY = 'cst';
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
  const PC = ['#e4572e', '#3a8ee6', '#3fae6a', '#a463d6', '#e0b02c', '#1fb5b0'];
  const INK = ['', '#8c2f1f', '#1f4f8c', '#2d6b3c', '#6b2d7a', '#9a5b0c', '#1d6b6b', '#8c1f4f', '#4a3a8c', '#6b4a1f', '#a32626'];
  let uid = 0;
  const strip = (s) => s.replace(/<\/?svg[^>]*>/g, '');
  const PIPS = (() => {
    const s6 = [[.22, .18], [.78, .18], [.22, .5], [.78, .5], [.22, .82], [.78, .82]];
    const s9 = [[.22, .12], [.78, .12], [.22, .37], [.78, .37], [.22, .63], [.78, .63], [.22, .88], [.78, .88]];
    return [null, [[.5, .5]], [[.5, .18], [.5, .82]], [[.5, .18], [.5, .5], [.5, .82]],
      [[.22, .18], [.78, .18], [.22, .82], [.78, .82]], [[.22, .18], [.78, .18], [.5, .5], [.22, .82], [.78, .82]],
      s6, [...s6, [.5, .34]], [...s6, [.5, .34], [.5, .66]], [...s9, [.5, .5]], [...s9, [.5, .25], [.5, .75]]];
  })();
  const star = (x, y, r, fill) => {
    const pts = [];
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.45 : r; pts.push(`${(x + rr * Math.cos(a)).toFixed(2)},${(y + rr * Math.sin(a)).toFixed(2)}`); }
    return `<polygon points="${pts.join(' ')}" fill="${fill}"/>`;
  };
  // A numbered card in a 60 x 84 box: ivory face, brass frame, the number and its stars.
  function card(v, { dim = false, hit = false } = {}) {
    if (!v) return back();
    const id = `c${uid++}`, ink = INK[v];
    const pips = PIPS[v].map(([x, y]) => star(17 + x * 26, 22 + y * 40, v === 1 ? 9 : 4.2, ink)).join('');
    return `<svg viewBox="0 0 60 84" class="cardsvg${dim ? ' dim' : ''}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#efe1c4"/></linearGradient></defs>
      <rect x="1" y="1" width="58" height="82" rx="6" fill="url(#${id})" stroke="#6b4a1f" stroke-width="1.2"/>
      <rect x="4.5" y="4.5" width="51" height="75" rx="4" fill="none" stroke="#c8963e" stroke-width="1" stroke-dasharray="3 1.5"/>
      <text x="8" y="19" font-family="Rye, Georgia, serif" font-size="15" fill="${ink}">${v}</text>
      <text x="8" y="19" font-family="Rye, Georgia, serif" font-size="15" fill="${ink}" transform="rotate(180 30 42)">${v}</text>
      ${pips}${hit ? crossMark(30, 42, 20) : ''}</svg>`;
  }
  function back() {
    const id = `b${uid++}`;
    return `<svg viewBox="0 0 60 84" class="cardsvg"><defs><pattern id="${id}" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#7a1f24"/><rect width="4" height="8" fill="#8c272c"/></pattern></defs>
      <rect x="1" y="1" width="58" height="82" rx="6" fill="url(#${id})" stroke="#3b0e12" stroke-width="1.2"/>
      <rect x="5" y="5" width="50" height="74" rx="4" fill="none" stroke="#d9a441" stroke-width="1.2"/>
      <circle cx="30" cy="42" r="13" fill="#3b0e12" stroke="#d9a441" stroke-width="1.4"/><circle cx="30" cy="42" r="6" fill="none" stroke="#d9a441" stroke-width="1"/>
      <path d="M30 25v10M30 49v10M13 42h10M37 42h10" stroke="#d9a441" stroke-width="1.4"/></svg>`;
  }
  // Crosshair mark.
  const crossMark = (x, y, r, color = '#e0322b') => `<g stroke="${color}" fill="none" stroke-width="${r / 7}" stroke-linecap="round"><circle cx="${x}" cy="${y}" r="${r * 0.7}"/><circle cx="${x}" cy="${y}" r="${r * 0.2}" fill="${color}"/><path d="M${x} ${y - r}v${r * 0.5}M${x} ${y + r}v${-r * 0.5}M${x - r} ${y}h${r * 0.5}M${x + r} ${y}h${-r * 0.5}"/></g>`;
  const crosshair = (size = 18, color = '#e0322b') => `<svg viewBox="0 0 40 40" width="${size}" height="${size}">${crossMark(20, 20, 18, color)}</svg>`;
  // A poker chip in a 30 x 30 box.
  const chip = (color = '#c0392b', size = 22) => `<svg viewBox="0 0 30 30" width="${size}" height="${size}"><circle cx="15" cy="15" r="13.5" fill="${color}" stroke="#0005"/><circle cx="15" cy="15" r="13.5" fill="none" stroke="#fff" stroke-width="3.2" stroke-dasharray="4.2 6.4"/><circle cx="15" cy="15" r="8" fill="${color}" stroke="#fff8" stroke-width="1"/><circle cx="15" cy="15" r="8" fill="#fff" opacity=".12"/></svg>`;
  function stack(n) {
    const cols = ['#c0392b', '#2d6fd2', '#2f8f55', '#1b1b1b', '#d9a441'];
    const k = Math.max(1, Math.min(8, Math.ceil(Math.log2(n + 1)) + 1));
    let s = '';
    for (let i = 0; i < k; i++) s += `<g transform="translate(${(i % 3) * 3} ${-i * 4})"><ellipse cx="15" cy="24" rx="13" ry="5" fill="#0006"/><ellipse cx="15" cy="21" rx="13" ry="5" fill="${cols[i % cols.length]}"/><ellipse cx="15" cy="21" rx="13" ry="5" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="3 5"/></g>`;
    return `<svg viewBox="0 -30 40 60" width="40" height="60">${s}</svg>`;
  }
  // Night over the mesas, a saloon table, three cards and a shot called on the middle one.
  function scene() {
    const id = `s${uid++}`;
    const at = (svg, x, y, s, r = 0) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${strip(svg)}</g>`;
    return `<svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice"><defs>
      <linearGradient id="${id}k" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0f0c1f"/><stop offset=".6" stop-color="#3a2346"/><stop offset="1" stop-color="#a1503a"/></linearGradient>
      <radialGradient id="${id}f" cx=".5" cy="0" r="1"><stop offset="0" stop-color="#1f7a64"/><stop offset="1" stop-color="#0c3b30"/></radialGradient>
      <linearGradient id="${id}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a4a24"/><stop offset="1" stop-color="#3b220f"/></linearGradient></defs>
      <rect width="400" height="220" fill="url(#${id}k)"/>
      <g fill="#fff"><circle cx="30" cy="20" r="1.1"/><circle cx="90" cy="45" r=".8"/><circle cx="150" cy="14" r="1.2"/><circle cx="240" cy="30" r=".9"/><circle cx="380" cy="18" r="1.1"/><circle cx="200" cy="58" r=".7"/><circle cx="60" cy="70" r=".7"/></g>
      <circle cx="320" cy="48" r="22" fill="#f6e7c1"/><circle cx="312" cy="42" r="4" fill="#e3cf9f"/><circle cx="326" cy="56" r="3" fill="#e3cf9f"/>
      <path d="M0 120 L40 120 L48 96 L96 96 L104 120 L220 120 L226 104 L262 104 L270 120 L400 120 V150 H0Z" fill="#2a1a2c"/>
      <path d="M0 150 Q200 120 400 150 V220 H0Z" fill="url(#${id}w)"/>
      <path d="M14 160 Q200 132 386 160 V220 H14Z" fill="url(#${id}f)"/>
      ${at(card(7), 140, 150, 0.95, -14)}${at(card(9), 222, 140, 0.95, 12)}${at(card(8), 172, 132, 1.05, 0)}
      <g transform="translate(203 176)">${crossMark(0, 0, 26)}</g>
      <g transform="translate(70 170)">${strip(stack(12))}</g><g transform="translate(300 176)">${strip(stack(6))}</g>
      <g transform="translate(96 192)">${strip(chip('#2d6fd2', 20))}</g></svg>`;
  }
  $('heroArt').innerHTML = scene();
  const avatar = (seat, nm, px = 30) => `<span class="ava" style="--c:${PC[seat % PC.length]};width:${px}px;height:${px}px;font-size:${px * 0.5}px">${esc((nm || '?')[0].toUpperCase())}</span>`;

  // ---------- hands ----------
  const TYPES = [
    { id: 'high', name: 'High card', min: 1 }, { id: 'pair', name: 'Pair', min: 1 }, { id: 'twopair', name: 'Two pair', min: 2 },
    { id: 'trips', name: 'Three of a kind', min: 1 }, { id: 'straight', name: 'Straight', min: 5 }, { id: 'fullhouse', name: 'Full house', min: 1 }, { id: 'quads', name: 'Four of a kind', min: 1 },
  ];
  function label(type, n) {
    const s = n === 6 ? '6es' : `${n}s`;
    return { high: `${n} high`, pair: `Pair of ${s}`, twopair: `Two pair, ${s} up`, trips: `Three ${s}`, straight: `Straight to ${n}`, fullhouse: `Full house, ${s} full`, quads: `Four ${s}` }[type] || '?';
  }
  const shotText = (s) => (s && s !== 'pass' ? label(s.type, s.num) : 'Held fire');

  // ---------- lobby ----------
  const PRESETS = { quick: { startChips: 24, ante: 'rising', maxHands: 15 }, classic: { startChips: 60, ante: 'flat', maxHands: 0 }, deep: { startChips: 100, ante: 'rising', maxHands: 0 } };
  const parseOpt = (v) => (/^\d+$/.test(v) ? Number(v) : v);
  for (const s of document.querySelectorAll('#hostSettings select')) s.onchange = () => socket.emit('settings', { [s.dataset.opt]: parseOpt(s.value) });
  for (const b of document.querySelectorAll('#presets button')) b.onclick = () => socket.emit('settings', PRESETS[b.dataset.preset]);
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');
  const BOTS = ['Wren', 'Doc Holt', 'Marigold', 'Cass', 'Bishop'];
  const lineFor = (n, s) => (n > 2 ? Math.floor((n * s) / (n - 1)) : n * s);

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    const s = room.settings;
    const online = room.people.filter((p) => p.online);
    const humans = Math.min(6, online.length);
    const bots = Math.min(s.bots, 6 - humans);
    const k = humans + bots;
    let seat = 0;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => {
      const playing = p.online && seat < 6;
      const my = playing ? seat++ : -1;
      return `<li class="${p.online ? '' : 'off'}">${my >= 0 ? avatar(my, p.name, 26) : ''}${esc(p.name)}${i === room.me ? ' (you)' : ''}<span class="tag">${p.isHost ? 'Host · ' : ''}${my >= 0 ? 'Playing' : 'Watching'}</span></li>`;
    }).join('') + [...Array(bots)].map((_, b) => `<li>${avatar(humans + b, BOTS[b], 26)}${BOTS[b]}<span class="tag">Bot</span></li>`).join('');
    for (const sel of document.querySelectorAll('#hostSettings select')) { sel.value = String(s[sel.dataset.opt]); sel.disabled = !room.isHost; }
    for (const b of document.querySelectorAll('#presets button')) {
      const p = PRESETS[b.dataset.preset];
      b.classList.toggle('on', Object.keys(p).every((x) => p[x] === s[x]));
      b.disabled = !room.isHost;
    }
    if (!$('preview').firstChild) $('preview').innerHTML = scene();
    const end = s.goal === 'escape'
      ? `Reach <b>${lineFor(k, s.startChips)}</b> to escape; the last one left, or anyone who goes broke, is caught.`
      : 'Go broke and you\'re out; the last one with chips wins.';
    $('castBox').innerHTML = k < 2 ? 'Need 2 players: invite a friend or add a bot.'
      : `<b>${k} players</b> with <b>${s.startChips} chips</b> each. ${end} Shots are called <b>${s.shots === 'open' ? 'out loud, in turn' : 'sealed'}</b>.${s.maxHands ? ` The game stops after ${s.maxHands} hands.` : ''}`;
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = k < 2;
    $('startBtn').textContent = k < 2 ? 'Waiting for a second player (or add a bot)' : 'Start';
    $('waitHost').classList.toggle('hidden', room.isHost);
  }

  // ---------- game ----------
  const g = () => room && room.game;
  const serverNow = () => Date.now() + offset;
  const nm = (i) => (i === room.seat ? 'You' : g().players[i].name);
  const secsLeft = (t) => (t == null ? null : Math.max(0, Math.ceil((t - serverNow()) / 1000)));
  let raiseTo = null;
  let pick = { type: null, num: null };
  let pickHand = 0;

  function seatPos(i, n) {
    const me = room.seat >= 0 ? room.seat : 0;
    const k = (i - me + n) % n;
    const a = Math.PI / 2 + (k * 2 * Math.PI) / n;
    return { x: 50 + 41 * Math.cos(a), y: k === 0 ? 76 : 48 + 38 * Math.sin(a) };
  }

  function renderTable(st) {
    const n = st.players.length;
    const res = st.phase === 'result' || st.phase === 'over' ? st.result : null;
    const resRow = (i) => res && res.rows.find((r) => r.seat === i);
    $('seats').innerHTML = st.players.map((p, i) => {
      const { x, y } = seatPos(i, n);
      const rr = resRow(i);
      let cards = '';
      if (p.inHand) {
        const shown = rr && rr.cards ? rr.cards : p.cards;
        cards = p.folded ? '' : `<div class="hole">${(shown || [0, 0]).map((v) => card(v, { hit: rr && rr.hit })).join('')}</div>`;
      }
      const status = p.status === 'safe' ? '<span class="st safe">Escaped</span>' : p.status === 'out' ? '<span class="st out">Caught</span>'
        : p.folded ? '<span class="st">Folded</span>' : !p.inHand ? '' : '';
      const turn = st.turn === i && ['bet1', 'bet2', 'shots'].includes(st.phase);
      const waiting = st.phase === 'shots' && st.options.shots === 'sealed' && p.inHand && !p.folded;
      const t = turn && st.turnEnd ? `<span class="clock" data-end="${st.turnEnd}">${secsLeft(st.turnEnd)}</span>` : '';
      const bet = p.inHand && p.bet > 0 && ['bet1', 'bet2'].includes(st.phase) ? `<div class="bet">${chip(PC[i % PC.length], 16)}${p.bet}</div>` : '';
      let shot = '';
      if (p.shot) shot = `<div class="shot${p.shot === 'pass' ? ' pass' : ''}">${p.shot === 'pass' ? 'Held fire' : `${crosshair(14)} ${label(p.shot.type, p.shot.num)}`}</div>`;
      else if (waiting) shot = `<div class="shot pass">${p.shotReady ? 'Shot chosen' : 'Choosing…'}</div>`;
      const opener = st.dealer === i && st.phase !== 'over' ? '<span class="opener" title="Opens this hand">1st</span>' : '';
      const won = rr && rr.won ? `<div class="won">+${rr.won}</div>` : '';
      const lbl = rr && rr.label ? `<div class="hl${rr.hit ? ' hit' : ''}">${rr.label}${rr.hit ? ' · shot down' : ''}</div>` : '';
      return `<div class="seat${turn ? ' turn' : ''}${p.folded || p.status !== 'in' ? ' faded' : ''}${i === room.seat ? ' mine' : ''}" style="left:${x}%;top:${y}%;--c:${PC[i % PC.length]}">
        ${cards}<div class="plate">${avatar(i, p.name, 28)}<div class="who"><b>${esc(i === room.seat ? 'You' : p.name)}</b><span>${p.status === 'safe' ? 'safe' : `${p.chips} chips`}</span></div>${opener}${t}</div>
        ${status}${lbl}${shot}${bet}${won}</div>`;
    }).join('');
    const board = st.board || [];
    $('board').innerHTML = [0, 1, 2, 3].map((k) => (board[k] ? `<div class="slot">${card(board[k])}</div>` : '<div class="slot empty"></div>')).join('');
    const potNow = st.phase === 'result' && res ? res.pot : st.pot;
    $('pot').innerHTML = potNow ? `${stack(potNow)}<span>Pot <b>${potNow}</b>${st.phase === 'bet1' || st.phase === 'bet2' ? ` · cap ${st.cap}` : ''}</span>` : '';
    const shots = st.players.map((p, i) => ({ p, i })).filter(({ p }) => p.shot && p.shot !== 'pass');
    $('shotTags').innerHTML = st.phase === 'shots' || st.phase === 'result' ? shots.map(({ p, i }) => `<span class="tagshot" style="--c:${PC[i % PC.length]}">${crosshair(14)} ${label(p.shot.type, p.shot.num)}</span>`).join('') : '';

    // Result card.
    const showRes = st.phase === 'result' && res;
    $('resultBox').classList.toggle('hidden', !showRes);
    if (showRes) {
      const w = res.winners.map((i) => nm(i));
      let head;
      if (res.foldWin) head = `${w[0]} ${w[0] === 'You' ? 'take' : 'takes'} ${res.pot}: everyone else folded`;
      else if (res.allShot) head = `Every hand was shot down! Pot split.`;
      else head = res.winners.length > 1 ? `${w.join(' & ')} split ${res.pot}` : `${w[0]} ${w[0] === 'You' ? 'win' : 'wins'} ${res.pot}`;
      const rows = res.foldWin ? '' : `<div class="rows">${res.rows.map((r) => `<div class="rrow${r.hit ? ' hit' : ''}${r.won ? ' win' : ''}">${avatar(r.seat, st.players[r.seat].name, 22)}<span class="nm">${esc(nm(r.seat))}</span><span class="mini">${r.cards.map((v) => card(v)).join('')}</span><span class="lb">${r.hit ? crosshair(14) : ''}${r.label}</span><span class="wn">${r.won ? `+${r.won}` : ''}</span></div>`).join('')}</div>`;
      const evs = (res.events || []).map((e) => `<p class="ev ${e.kind}">${e.kind === 'safe' ? `${esc(nm(e.seat))} reached ${st.line} and escaped${e.surplus ? ` (${e.surplus} over shared out)` : ''}` : `${esc(nm(e.seat))} ${e.kind === 'caught' ? 'is the last one left: caught' : st.options.goal === 'escape' ? 'ran out of chips: caught' : 'ran out of chips'}`}</p>`).join('');
      const why = res.byCards ? '<p class="muted small">Same hand: the higher private card breaks the tie.</p>' : '';
      $('resultBox').innerHTML = `<h3>${esc(head)}</h3>${rows}${why}${evs}<p class="muted small">Next hand in <span class="clock" data-end="${st.phaseEnd}">${secsLeft(st.phaseEnd)}</span> s</p>`;
    }
  }

  function renderActions(st) {
    const me = st.me, box = $('actions');
    if (st.phase === 'over') { box.innerHTML = ''; box.className = 'actions'; return; }
    const mine = me && me.cards && me.cards.length && me.inHand ? `<div class="myhand"><span class="mini">${me.cards.map((v) => card(v)).join('')}</span><span>${me.folded ? 'You folded' : me.hand ? `You hold <b>${me.hand}</b>` : ''}</span></div>` : '';
    box.className = 'actions';
    if (!me) { box.innerHTML = '<p class="muted center">You are watching this game.</p>'; return; }
    if (me.status !== 'in') { box.innerHTML = `<p class="muted center">${me.status === 'safe' ? 'You escaped. Watch the rest play out.' : 'You are out of this game.'}</p>`; return; }
    if ((st.phase === 'bet1' || st.phase === 'bet2') && me.myTurn) {
      box.classList.add('live');
      const min = st.high + 1, max = st.maxBet;
      const canRaise = max >= min;
      if (raiseTo == null || raiseTo < min || raiseTo > max) raiseTo = Math.min(max, Math.max(min, st.high === 0 ? 1 : st.high * 2));
      const call = st.high > 0 ? `<button data-act="call" class="primary">Call ${me.toCall}</button>` : '';
      const quick = canRaise ? [['Min', min], ['½ pot', st.high + Math.ceil(st.pot / 2)], ['Pot', st.high + st.pot], ['All in', max]]
        .map(([t, v]) => `<button data-to="${Math.max(min, Math.min(max, v))}" class="q">${t}</button>`).join('') : '';
      const raise = canRaise ? `<div class="raise"><input id="raiseRange" type="range" min="${min}" max="${max}" value="${raiseTo}"><div class="row">${quick}</div><button data-act="raise" class="primary">${st.high === 0 ? 'Open with' : 'Raise to'} <b id="raiseVal">${raiseTo}</b></button></div>` : '<p class="muted small">Bets are at the cap: call or fold.</p>';
      box.innerHTML = `${mine}<div class="btns"><button data-act="fold" class="danger">Fold</button>${call}</div>${raise}<p class="muted small">${st.high === 0 ? 'No checking: open with at least 1 or fold.' : `Current bet ${st.high}. Nobody can bet more than ${max} this round.`}</p>`;
      const rng = $('raiseRange');
      if (rng) rng.oninput = () => { raiseTo = Number(rng.value); $('raiseVal').textContent = raiseTo; };
      for (const b of box.querySelectorAll('button[data-to]')) b.onclick = () => { raiseTo = Number(b.dataset.to); if (rng) rng.value = raiseTo; $('raiseVal').textContent = raiseTo; };
      for (const b of box.querySelectorAll('button[data-act]')) b.onclick = () => {
        const type = b.dataset.act;
        socket.emit('bet', type === 'raise' ? { type, to: raiseTo } : { type });
        raiseTo = null;
      };
      return;
    }
    if (st.phase === 'shots' && me.myTurn) {
      box.classList.add('live');
      if (pickHand !== st.hand) { pick = { type: null, num: null }; pickHand = st.hand; }
      const t = TYPES.find((x) => x.id === pick.type);
      if (pick.num != null && (!t || pick.num < t.min)) pick.num = null;
      const types = TYPES.slice().reverse().map((x) => `<button data-type="${x.id}" class="${pick.type === x.id ? 'on' : ''}">${x.name}</button>`).join('');
      const nums = [...Array(10)].map((_, k) => k + 1).map((v) => `<button data-num="${v}" class="${pick.num === v ? 'on' : ''}" ${!t || v < t.min ? 'disabled' : ''}>${v}</button>`).join('');
      const ready = pick.type && pick.num != null;
      box.innerHTML = `${mine}<h4>${crosshair(18)} Call your shot</h4><p class="muted small">Name a hand by its type and top number. Whoever holds exactly that hand is shot down.${st.options.shots === 'sealed' ? ' Sealed: nobody sees your shot until the showdown.' : ''}</p>
        <div class="types">${types}</div><div class="nums">${nums}</div>
        <div class="btns"><button data-shot="pass">Hold fire</button><button data-shot="fire" class="primary fire" ${ready ? '' : 'disabled'}>${ready ? `Fire: ${label(pick.type, pick.num)}` : 'Pick a hand'}</button></div>`;
      for (const b of box.querySelectorAll('[data-type]')) b.onclick = () => { pick.type = b.dataset.type; renderActions(g()); };
      for (const b of box.querySelectorAll('[data-num]')) b.onclick = () => { pick.num = Number(b.dataset.num); renderActions(g()); };
      box.querySelector('[data-shot="pass"]').onclick = () => socket.emit('shot', null);
      box.querySelector('[data-shot="fire"]').onclick = () => { if (ready) socket.emit('shot', { type: pick.type, num: pick.num }); };
      return;
    }
    let wait = '';
    if (st.phase === 'result') wait = '';
    else if (st.turn >= 0) wait = `Waiting for ${esc(st.players[st.turn].name)}…`;
    else if (st.phase === 'shots') wait = 'Waiting for the others to call their shots…';
    box.innerHTML = `${mine}${wait ? `<p class="muted center">${wait}</p>` : ''}`;
  }

  function renderGame() {
    const st = g();
    const phaseName = { bet1: 'Betting, round one', bet2: 'Betting, round two', shots: 'Calling shots', result: 'Showdown', over: 'Game over' }[st.phase] || '';
    const ante = st.ante ? ` · ante ${st.ante}` : '';
    $('banner').innerHTML = st.phase === 'over' ? 'Game over' : `Hand ${st.hand}${ante} · <b>${phaseName}</b>${st.options.maxHands ? ` · ${st.options.maxHands - st.hand} left after this` : ''}`;
    $('banner').classList.toggle('go', st.phase === 'shots');
    renderTable(st);
    // Side list.
    $('lineInfo').textContent = st.line ? `Escape line ${st.line}` : 'Last one standing';
    const order = st.players.map((p, i) => ({ p, i }));
    if (st.phase === 'over') order.sort((a, b) => (a.p.place ?? 99) - (b.p.place ?? 99));
    $('players').innerHTML = order.map(({ p, i }) => {
      const bar = st.line ? `<div class="bar"><i style="width:${Math.min(100, (100 * (p.status === 'safe' ? st.line : p.chips)) / st.line).toFixed(1)}%"></i></div>` : '';
      const tag = p.status === 'safe' ? '<span class="st safe">Escaped</span>' : p.status === 'out' ? `<span class="st out">${st.options.goal === 'escape' ? 'Caught' : 'Out'}</span>` : '';
      const place = p.place ? `<span class="place">#${p.place}</span>` : '';
      return `<div class="pl${i === room.seat ? ' me' : ''}${p.online ? '' : ' off'}" style="--c:${PC[i % PC.length]}">${avatar(i, p.name, 26)}<div class="name"><b>${esc(p.name)}${i === room.seat ? ' (you)' : ''}${p.bot ? ' <span class="muted small">bot</span>' : ''}</b>${bar}</div><div class="score">${place}${tag}${p.status === 'safe' ? '' : `${p.chips}${chip(PC[i % PC.length], 16)}`}</div></div>`;
    }).join('');
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<div class="l"><span class="h">${l.hand || ''}</span>${esc(l.text)}</div>`).join('');
    renderActions(st);
    const over = st.phase === 'over';
    $('overBox').classList.toggle('hidden', !over);
    if (over) {
      const tops = st.players.map((p, i) => ({ ...p, i })).filter((p) => p.place === 1);
      const caught = st.players.map((p, i) => ({ ...p, i })).filter((p) => p.status === 'out');
      let head;
      if (st.options.goal === 'escape') head = caught.length ? `${caught.map((p) => nm(p.i)).join(' & ')} ${caught.length === 1 && caught[0].i === room.seat ? 'were' : caught.length > 1 ? 'were' : 'was'} caught. ${tops.length ? `${tops.map((p) => nm(p.i)).join(' & ')} got out first.` : ''}` : 'Everyone escaped.';
      else head = tops.length > 1 ? `Shared win: ${tops.map((p) => nm(p.i)).join(' & ')}` : tops[0] ? (tops[0].i === room.seat ? 'You win!' : `${tops[0].name} wins`) : 'Game over';
      $('winner').textContent = head;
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

  // Tick the visible clocks.
  setInterval(() => { for (const c of document.querySelectorAll('.clock[data-end]')) c.textContent = secsLeft(Number(c.dataset.end)); }, 250);
})();
