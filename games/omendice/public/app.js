'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/omendice');
  const KEY = 'omd';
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
  const { die, moonCard, scene, emblem, MOON_TEXT } = window.OmenArt;
  const PC = ['#e4572e', '#3a8ee6', '#3fae6a', '#a463d6', '#e0b02c', '#1fb5b0'];
  $('heroArt').innerHTML = scene();
  $('logo').innerHTML = emblem(26);
  const avatar = (seat, nm, px = 30) => `<span class="ava" style="--c:${PC[seat % PC.length]};width:${px}px;height:${px}px;font-size:${px * 0.5}px">${esc((nm || '?')[0].toUpperCase())}</span>`;
  const fmt = (x) => (Number.isInteger(x) ? String(x) : String(Math.round(x * 100) / 100));
  const MOON_IDS = ['new', 'crescent', 'half', 'full'];
  const MOON_TEST = { new: (x) => x === 0, crescent: (x) => x > 0 && x < 7, half: (x) => x >= 7 && x <= 10, full: (x) => x > 10 };

  // Same ranking as the server, for the live preview of your pick.
  function evaluate(vals, wrap) {
    const v = [...vals].sort((a, b) => b - a);
    if (v[0] === v[2]) return { kind: 'triple', label: `Triple ${v[0]}s` };
    if (v[0] - v[1] === 1 && v[1] - v[2] === 1) return { kind: 'run', label: `Run to ${v[0]}` };
    if (wrap && v.join('') === '651') return { kind: 'run', label: 'Run 5-6-1' };
    if (wrap && v.join('') === '621') return { kind: 'run', label: 'Run 6-1-2' };
    if (v[0] === v[1] || v[1] === v[2]) return { kind: 'pair', label: `Pair of ${v[1]}s` };
    return { kind: 'single', label: `${v[0]} high` };
  }

  // ---------- lobby ----------
  const PRESETS = {
    quick: { rounds: 3, order: 'leader', veiled: 2, turnSec: 30 },
    classic: { rounds: 4, order: 'leader', veiled: 2, turnSec: 60 },
    sealed: { rounds: 4, order: 'sealed', veiled: 2, turnSec: 60 },
    long: { rounds: 6, order: 'leader', veiled: 2, turnSec: 90 },
  };
  const parseOpt = (v) => (/^\d+$/.test(v) ? Number(v) : v === 'true' ? true : v === 'false' ? false : v);
  for (const s of document.querySelectorAll('#hostSettings select')) s.onchange = () => socket.emit('settings', { [s.dataset.opt]: parseOpt(s.value) });
  for (const b of document.querySelectorAll('#presets button')) b.onclick = () => socket.emit('settings', PRESETS[b.dataset.preset]);
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');
  const BOTS = ['Sable', 'Old Mott', 'Juniper', 'Ivo', 'Madame Rue'];
  const LADDERS = { 2: [6, 0], 3: [6, 3, 0], 4: [6, 3, 1, 0], 5: [6, 3, 2, 1, 0], 6: [6, 4, 3, 2, 1, 0] };
  const autoBonus = (n) => (n <= 2 ? 20 : n === 3 ? 30 : 40);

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
    const bonus = s.bonus === 'auto' ? autoBonus(k) : s.bonus;
    const dice = 9 + s.veiled;
    $('castBox').innerHTML = k < 2 ? 'Need 2 players: invite a friend or add a bot.'
      : `<b>${k} players</b>, <b>${s.rounds} rounds</b> of three casts. Each player rolls <b>${dice} dice</b>${s.veiled ? ` (${s.veiled} veiled)` : ''}${dice > 9 ? `, so ${dice - 9} ${dice - 9 > 1 ? 'are' : 'is'} left over` : ''}. Places score <b>${(LADDERS[k] || []).join(' / ')}</b>. A right moon doubles the round; ${bonus ? `a right New Moon pays <b>${bonus}</b>` : 'a right New Moon pays nothing extra'}. Casts are <b>${s.order === 'leader' ? 'in turn, winner first' : 'sealed'}</b>.`;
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
  const clock = (t) => (t ? `<span class="clock" data-end="${t}">${secsLeft(t)}</span>` : '');
  let sel = [];
  let selKey = '';
  let lastRoundShown = 0;

  const placeName = (k) => ['1st', '2nd', '3rd', '4th', '5th', '6th'][k - 1];
  const diceRow = (dice, size, o = {}) => `<div class="drow">${dice.map((d, i) => {
    const cls = [d.used && !o.keepUsed ? 'used' : '', o.pick ? 'pick' : '', o.sel && o.sel.includes(i) ? 'sel' : ''].filter(Boolean).join(' ');
    return `<button class="dbtn ${cls}" data-i="${i}" ${o.pick && !d.used ? '' : 'disabled'} style="--s:${size}px" aria-label="${d.kind} die ${d.v ?? 'hidden'}">${die(d.v, d.kind)}</button>`;
  }).join('')}</div>`;
  const castDice = (p, c) => c.dice.map((i) => p.dice[i]);

  function banner(st) {
    const R = st.options.rounds;
    const head = `Round ${st.round} of ${R}`;
    const me = st.me >= 0 ? st.players[st.me] : null;
    switch (st.phase) {
      case 'moon': return { cls: me && !me.moonSet ? 'go' : '', html: `${head} · ${me && !me.moonSet ? `Foretell your round: pick a moon card ${clock(me.actAt)}` : 'Waiting for moon cards…'}` };
      case 'cast': {
        if (st.options.order === 'sealed') return { cls: me && !me.cast ? 'go' : '', html: `${head} · Cast ${st.castNo} of 3 · ${me && !me.cast ? `Pick three dice ${clock(me.actAt)}` : 'Everyone casts at once, sealed'}` };
        const mine = st.turn === st.me;
        return { cls: mine ? 'go' : '', html: `${head} · Cast ${st.castNo} of 3 · ${mine ? `Your turn: pick three dice ${clock(me.actAt)}` : `${esc(st.players[st.turn].name)} is casting… ${clock(st.players[st.turn].actAt)}`}` };
      }
      case 'reveal': return { cls: '', html: `${head} · Cast ${st.castNo} of 3 revealed` };
      case 'roundEnd': return { cls: '', html: `${head} is over: the moons are revealed` };
      case 'over': return { cls: 'go', html: 'The night is over' };
      default: return { cls: '', html: '' };
    }
  }

  // The altar: this cast's hands in casting order, or the last cast's result.
  function renderAltar(st) {
    const n = st.players.length;
    if (st.phase === 'moon') {
      $('altar').innerHTML = `<div class="altar-title">Moon cards</div><div class="slots">${st.players.map((p, i) => `<div class="slot moonslot${p.moonSet ? ' done' : ''}">
        <div class="who">${avatar(i, p.name, 22)}<b>${esc(nm(i))}</b></div>${moonCard(i === st.me ? p.moon : null, { cls: p.moonSet ? '' : 'ghost' })}<span class="muted small">${p.moonSet ? 'Foretold' : 'Choosing…'}</span></div>`).join('')}</div>`;
      return;
    }
    const done = st.castsDone.length ? st.castsDone[st.castsDone.length - 1] : null;
    const showDone = (st.phase === 'reveal' || st.phase === 'roundEnd' || st.phase === 'over') && done;
    let slots;
    if (showDone) {
      slots = done.order.map((seat) => {
        const r = done.rows.find((x) => x.seat === seat);
        return `<div class="slot rev k-${r.kind}${r.place === 1 ? ' first' : ''}" style="--c:${PC[seat % PC.length]}"><div class="who">${avatar(seat, st.players[seat].name, 22)}<b>${esc(nm(seat))}</b></div>
          <div class="trio">${r.dice.map((d) => die(d.v, d.kind)).join('')}</div>
          <div class="hand">${r.label}</div><div class="placepts"><span class="pl">${placeName(r.place)}${r.tied ? ' (tie)' : ''}</span><span class="pts">+${fmt(r.pts)}</span></div></div>`;
      }).join('');
    } else {
      slots = st.order.map((seat) => {
        const p = st.players[seat];
        const turn = st.turn === seat;
        let body;
        if (p.cast && p.cast.dice) body = `<div class="trio">${castDice(p, p.cast).map((d) => die(d.v, d.kind)).join('')}</div><div class="hand">${p.cast.dice.every((i) => p.dice[i].v != null) ? evaluate(castDice(p, p.cast).map((d) => d.v), st.options.wrap).label : 'Veiled until all cast'}</div>`;
        else if (p.cast) body = '<div class="trio sealed">Sealed</div><div class="hand muted">Cast is in</div>';
        else body = `<div class="trio empty">${[0, 1, 2].map(() => '<span class="hole"></span>').join('')}</div><div class="hand muted">${turn || st.options.order === 'sealed' ? 'Choosing…' : 'Waiting'}</div>`;
        return `<div class="slot${turn ? ' turn' : ''}" style="--c:${PC[seat % PC.length]}"><div class="who">${avatar(seat, p.name, 22)}<b>${esc(nm(seat))}</b></div>${body}</div>`;
      }).join('');
    }
    const past = st.castsDone.filter((c) => !(showDone && c === done));
    const pastHtml = past.length ? `<div class="past">${past.map((c) => `<span class="pc">Cast ${c.cast}: ${c.rows.filter((r) => r.place === 1).map((r) => `${esc(nm(r.seat))} (${r.label})`).join(' & ')}</span>`).join('')}</div>` : '';
    const pts = st.ladder.map((x, k) => `${placeName(k + 1)} ${x}`).join(' · ');
    $('altar').innerHTML = `<div class="altar-title">Cast ${st.castNo} of 3 <span class="muted small">${pts}</span></div><div class="slots n${n}">${slots}</div>${pastHtml}`;
  }

  // My own panel: moon choice or card, and the dice tray.
  function renderMine(st) {
    if (st.me < 0) { $('mine').innerHTML = '<p class="muted center">You are watching this game.</p>'; return; }
    const p = st.players[st.me];
    const key = `${st.round}:${st.castNo}:${st.phase}`;
    if (key !== selKey) { sel = []; selKey = key; }
    const myTurn = st.phase === 'cast' && !p.cast && (st.options.order === 'sealed' || st.turn === st.me);
    sel = sel.filter((i) => p.dice[i] && !p.dice[i].used);
    let moonHtml;
    if (st.phase === 'moon' && !p.moonSet) {
      moonHtml = `<div class="moonpick">${MOON_IDS.map((m) => `<button class="mbtn" data-moon="${m}" title="${MOON_TEXT[m][0]}: ${MOON_TEXT[m][1]}">${moonCard(m)}</button>`).join('')}</div>`;
    } else {
      const need = p.moon ? `${MOON_TEXT[p.moon][0]} needs ${MOON_TEXT[p.moon][1]}` : '';
      const on = p.moon && MOON_TEST[p.moon](p.pts);
      moonHtml = `<div class="mymoon">${moonCard(p.moon, { cls: 'big' })}<div class="mm"><div class="big-pts">${fmt(p.pts)}<span> pts this round</span></div><div class="muted small">${need}${st.phase !== 'moon' ? ` · ${on ? '<b class="ok">on track</b>' : '<b class="bad">not yet</b>'}` : ''}</div></div></div>`;
    }
    const left = p.dice.filter((d) => !d.used).length;
    let action = '';
    if (myTurn) {
      const vals = sel.map((i) => p.dice[i].v);
      const prev = sel.length === 3 ? evaluate(vals, st.options.wrap).label : `Pick ${3 - sel.length} more`;
      action = `<div class="castbar"><span class="preview">${prev}</span><button id="castBtn" class="primary"${sel.length === 3 ? '' : ' disabled'}>Cast</button></div>`;
    } else if (st.phase === 'cast' && p.cast) action = '<div class="castbar muted">Cast is in. Waiting for the others…</div>';
    $('mine').innerHTML = `<div class="mine-grid">${moonHtml}<div class="tray"><div class="row between"><b>Your dice</b><span class="muted small">${left} unused${p.dice.some((d) => d.kind !== 'bone') ? ' · ruby and sapphire are veiled from others' : ''}</span></div>${diceRow(p.dice, 46, { pick: myTurn, sel })}${action}</div></div>`;
    for (const b of document.querySelectorAll('#mine .mbtn')) b.onclick = () => socket.emit('moon', { moon: b.dataset.moon });
    for (const b of document.querySelectorAll('#mine .dbtn.pick')) b.onclick = () => {
      const i = Number(b.dataset.i);
      if (sel.includes(i)) sel = sel.filter((x) => x !== i);
      else if (sel.length < 3) sel.push(i);
      else { sel.shift(); sel.push(i); }
      renderMine(st);
    };
    const cb = $('castBtn');
    if (cb) cb.onclick = () => { socket.emit('cast', { dice: sel.slice() }); };
  }

  function renderSeats(st) {
    $('seats').innerHTML = st.players.map((p, i) => {
      if (i === st.me) return '';
      const open = st.phase === 'roundEnd' || st.phase === 'over';
      return `<div class="pseat${st.turn === i ? ' turn' : ''}${p.online ? '' : ' off'}" style="--c:${PC[i % PC.length]}">
        <div class="ph">${avatar(i, p.name, 28)}<div class="who"><b>${esc(p.name)}${p.bot ? ' <span class="muted small">bot</span>' : ''}</b><span>${fmt(p.total)} total · ${fmt(p.pts)} this round</span></div>
        <div class="mc">${p.moonSet || open ? moonCard(p.moon) : moonCard(null, { cls: 'ghost' })}</div></div>
        ${diceRow(p.dice, 26)}</div>`;
    }).join('');
  }

  function renderScores(st) {
    const R = st.options.rounds;
    const head = `<tr><th></th>${[...Array(R)].map((_, r) => `<th>R${r + 1}</th>`).join('')}<th>Total</th></tr>`;
    const order = st.players.map((p, i) => i).sort((a, b) => st.players[b].total - st.players[a].total);
    const rows = order.map((i) => {
      const p = st.players[i];
      const cells = [...Array(R)].map((_, r) => {
        const x = st.rounds[r] && st.rounds[r][i];
        if (!x) return '<td class="muted">·</td>';
        return `<td class="${x.hit ? 'hit' : ''}" title="${MOON_TEXT[x.moon][0]}, ${fmt(x.pts)} pts${x.hit ? ', foretold' : ''}"><span class="mdot m-${x.moon}"></span>${fmt(x.score)}</td>`;
      }).join('');
      return `<tr class="${i === st.me ? 'me' : ''}"><td class="nm">${avatar(i, p.name, 20)}${esc(nm(i))}</td>${cells}<td class="tot">${fmt(p.total)}</td></tr>`;
    }).join('');
    $('scores').innerHTML = `<table class="scoretab">${head}${rows}</table>`;
    $('ladderInfo').textContent = `${st.ladder.join('/')} · New Moon ${st.bonus}`;
  }

  function renderRoundBox(st) {
    const rr = st.roundResult;
    const showIt = (st.phase === 'roundEnd' || (st.phase === 'over' && lastRoundShown !== -1)) && rr;
    $('roundBox').classList.toggle('hidden', !showIt);
    if (!showIt) return;
    const rows = rr.rows.slice().sort((a, b) => b.score - a.score).map((r) => `<div class="rrow${r.hit ? ' hit' : ''}">${avatar(r.seat, st.players[r.seat].name, 22)}<span class="nm">${esc(nm(r.seat))}</span>
      <span class="mini">${moonCard(r.moon)}</span><span>${fmt(r.pts)} pts</span><span class="verdict">${r.hit ? (r.moon === 'new' ? `Jackpot! +${r.score}` : `Foretold! ×2 = ${fmt(r.score)}`) : `Missed: +${fmt(r.score)}`}</span><span class="tot">${fmt(r.total)}</span></div>`).join('');
    const foot = st.phase === 'over' ? '<button id="closeRound">See final scores</button>' : `<p class="muted small">${st.round < st.options.rounds ? 'Next round' : 'Final scores'} in ${clock(st.phaseEnd)} s</p>`;
    $('roundBox').innerHTML = `<div class="rb"><h3>Round ${rr.round}: the moons</h3><div class="rows">${rows}</div>${foot}</div>`;
    const c = $('closeRound');
    if (c) c.onclick = () => { lastRoundShown = -1; renderGame(); };
  }

  function renderGame() {
    const st = g();
    if (st.phase !== 'over') lastRoundShown = 0;
    const b = banner(st);
    $('banner').className = `banner ${b.cls}`;
    $('banner').innerHTML = b.html;
    renderAltar(st);
    renderMine(st);
    renderSeats(st);
    renderScores(st);
    renderRoundBox(st);
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<div class="l"><span class="h">R${l.round}</span>${esc(l.text)}</div>`).join('');
    const over = st.phase === 'over';
    $('overBox').classList.toggle('hidden', !over);
    if (over) {
      const w = st.winners || [];
      $('winner').textContent = w.length > 1 ? `Shared win: ${w.map(nm).join(' & ')}` : w[0] === st.me ? 'You win!' : `${st.players[w[0]].name} wins`;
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
