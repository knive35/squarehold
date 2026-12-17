'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/sumstone');
  const KEY = 'sums';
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
  const { stone, scene, emblem, KIN } = window.SumArt;
  const LG = window.SumLogic;
  const PC = ['#e4572e', '#3a8ee6', '#3fae6a', '#a463d6', '#e0b02c', '#1fb5b0'];
  $('heroArt').innerHTML = scene();
  $('logo').innerHTML = emblem(26);
  const avatar = (seat, nm, px = 30) => `<span class="ava" style="--c:${PC[seat % PC.length]};width:${px}px;height:${px}px;font-size:${px * 0.5}px">${esc((nm || '?')[0].toUpperCase())}</span>`;
  const ROWS = [[0], [1, 2], [3, 4, 5], [6, 7, 8, 9]];
  const SHOW = LG.SHOW;

  // ---------- lobby ----------
  const PRESETS = {
    duel: { rounds: 10, roundSec: 120, answerSec: 10, ops: 'all', order: 'rules', answers: 'some', clue: 'hidden', kin: false },
    quick: { rounds: 5, roundSec: 90, answerSec: 15, ops: 'nodiv', order: 'rules', answers: 'many', clue: 'count', kin: false },
    scholar: { rounds: 8, roundSec: 180, answerSec: 10, ops: 'all', order: 'rules', answers: 'few', clue: 'hidden', kin: false },
    kin: { rounds: 8, roundSec: 120, answerSec: 15, ops: 'all', order: 'rules', answers: 'some', clue: 'hidden', kin: true },
  };
  const parseOpt = (v) => (/^\d+$/.test(v) ? Number(v) : v === 'true' ? true : v === 'false' ? false : v);
  for (const s of document.querySelectorAll('#hostSettings select')) s.onchange = () => socket.emit('settings', { [s.dataset.opt]: parseOpt(s.value) });
  for (const b of document.querySelectorAll('#presets button')) b.onclick = () => socket.emit('settings', PRESETS[b.dataset.preset]);
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');
  const BOTS = ['Scribe Ota', 'Tallykeeper', 'Old Abacus', 'Ninefold', 'Reckoner'];
  const SAMPLE = [{ op: '*', n: 4, kin: 'sun' }, { op: '+', n: 5, kin: 'moon' }, { op: '*', n: 3, kin: 'earth' }, { op: '-', n: 2, kin: 'sun' }, { op: '/', n: 2, kin: 'moon' },
    { op: '+', n: 7, kin: 'sun' }, { op: '*', n: 6, kin: 'earth' }, { op: '-', n: 9, kin: 'moon' }, { op: '+', n: 1, kin: 'earth' }, { op: '/', n: 3, kin: 'sun' }];

  function pyramidHtml(tiles, o = {}) {
    return ROWS.map((row) => `<div class="prow">${row.map((i) => {
      const t = tiles ? tiles[i] : null;
      const pick = o.picks ? o.picks.indexOf(i) + 1 : 0;
      const cls = [pick ? 'picked' : '', o.cls ? o.cls(i) : ''].join(' ');
      return `<button class="sbtn ${cls}" data-i="${i}" ${o.click ? '' : 'disabled'} aria-label="Stone ${LG.LETTERS[i]}${t ? ` ${SHOW[t.op]}${t.n}` : ''}">${stone(t, { letter: LG.LETTERS[i], kin: o.kin, pick, first: pick === 1 })}</button>`;
    }).join('')}</div>`).join('');
  }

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
    }).join('') + [...Array(bots)].map((_, b) => `<li>${avatar(humans + b, BOTS[b], 26)}${BOTS[b]}<span class="tag">Bot · ${s.skill}</span></li>`).join('');
    for (const sel of document.querySelectorAll('#hostSettings select')) { sel.value = String(s[sel.dataset.opt]); sel.disabled = !room.isHost; }
    for (const b of document.querySelectorAll('#presets button')) {
      const p = PRESETS[b.dataset.preset];
      b.classList.toggle('on', Object.keys(p).every((x) => p[x] === s[x]));
      b.disabled = !room.isHost;
    }
    const sample = SAMPLE.map((t) => (s.ops === 'nodiv' && t.op === '/' ? { ...t, op: '+' } : t));
    $('preview').innerHTML = `<div class="pyramid">${pyramidHtml(sample, { kin: s.kin })}</div>`;
    const band = { few: '1 or 2', some: '3 to 5', many: '6 to 12' }[s.answers];
    const mins = (x) => (x % 60 ? `${Math.floor(x / 60)}½ min` : `${x / 60} min`);
    $('castBox').innerHTML = k < 1 ? 'Nobody is playing yet.'
      : `<b>${k} player${k > 1 ? 's' : ''}</b>${k === 1 ? ' (solo practice)' : ''}, <b>${s.rounds} rounds</b> of <b>${mins(s.roundSec)}</b>. Each target can be made by <b>${band} sets</b>; ${s.clue === 'count' ? 'the number left is shown' : 'the number left is <b>hidden</b>, so the Seal call is on'}. ${s.order === 'left' ? 'Sums run strictly left to right.' : '× and ÷ go before + and −.'}${s.kin ? ' Kin stones: all one kin or all different.' : ''}`;
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = k < 1;
    $('startBtn').textContent = k === 1 ? 'Start solo practice' : 'Start';
    $('waitHost').classList.toggle('hidden', room.isHost);
  }

  // ---------- game ----------
  const g = () => room && room.game;
  const serverNow = () => Date.now() + offset;
  const nm = (i) => (i === g().me ? 'You' : g().players[i].name);
  const secsLeft = (t) => (t == null ? null : Math.max(0, Math.ceil((t - serverNow()) / 1000)));
  const clock = (t) => (t ? `<span class="clock" data-end="${t}">${secsLeft(t)}</span>` : '');
  const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  let picks = [];
  let pickRound = 0;
  let shownEvent = 0;

  function banner(st) {
    const head = `Round ${st.round} of ${st.rounds}`;
    const h = st.holder;
    switch (st.phase) {
      case 'ready': return { cls: '', html: `${head} · The stones are turning… ${clock(st.phaseEnd)}` };
      case 'play': {
        const rc = st.roundEnd ? `<span class="clock" data-end="${st.roundEnd}" data-fmt="mm">${mmss(st.roundEnd - serverNow())}</span>` : `<span class="clock paused">${mmss(st.paused || 0)}</span>`;
        if (h) return { cls: h.seat === st.me ? 'go' : '', html: `${head} ${rc} · ${h.seat === st.me ? `You buzzed: pick three stones and answer ${clock(h.until)}` : `${esc(st.players[h.seat].name)} is answering… ${clock(h.until)}`}` };
        const me = st.players[st.me];
        return { cls: '', html: `${head} ${rc} · ${me && me.benched ? 'You are sitting out the rest of this round' : 'Find three stones that make the target'}` };
      }
      case 'reveal': return { cls: '', html: `${head} · ${st.endWhy === 'sealed' ? 'Sealed' : st.endWhy === 'all' ? 'Every set found' : 'Time'} · next round in ${clock(st.phaseEnd)}` };
      case 'over': return { cls: 'go', html: 'The sun has set: game over' };
      default: return { cls: '', html: '' };
    }
  }

  const EVT = {
    right: (e, st) => `${esc(nm(e.seat))}: ${esc(e.text)} = ${st.target} · +1`,
    wrong: (e, st) => `${esc(nm(e.seat))}: ${esc(e.text)} doesn't make ${st.target} · −1`,
    dup: (e) => `${esc(nm(e.seat))}: ${esc(e.text)} was already found · −1`,
    kin: (e) => `${esc(nm(e.seat))}: ${esc(e.text)} mixes kins (two alike) · −1`,
    timeout: (e) => `${esc(nm(e.seat))} ran out of time · −1`,
    sealRight: (e) => `${esc(nm(e.seat))} sealed the pyramid: nothing left · +2`,
    sealWrong: (e) => `${esc(nm(e.seat))} sealed too soon · −1, sits out this round`,
  };

  function renderEvent(st) {
    const e = st.event;
    const box = $('event');
    if (!e || st.phase === 'ready' || serverNow() - e.at > 6000) { box.classList.add('hidden'); return; }
    const good = e.kind === 'right' || e.kind === 'sealRight';
    box.className = `event ${good ? 'good' : 'bad'}`;
    box.innerHTML = EVT[e.kind](e, st);
    clearTimeout(renderEvent.h);
    renderEvent.h = setTimeout(() => box.classList.add('hidden'), Math.max(0, 6000 - (serverNow() - e.at)));
  }

  function canPick(st) {
    const me = st.players[st.me];
    if (st.me < 0 || st.phase !== 'play' || !me || me.benched) return false;
    return !st.holder || st.holder.seat === st.me;
  }

  function renderTemple(st) {
    const waiting = !st.tiles;
    $('plaque').className = `plaque${waiting ? ' wait' : ''}`;
    $('plaque').innerHTML = `<span class="lbl">Make</span><span class="tgt">${waiting ? '?' : st.target}</span>`;
    const e = st.event;
    const fresh = e && e.tiles && serverNow() - e.at < 2500;
    const flash = fresh ? (i) => (e.tiles.includes(i) ? (e.kind === 'right' ? 'flash-good' : 'flash-bad') : '') : null;
    const click = canPick(st);
    $('pyramid').innerHTML = pyramidHtml(st.tiles, { kin: st.options.kin, picks: click ? picks : [], click, cls: flash });
    for (const b of document.querySelectorAll('#pyramid .sbtn')) b.onclick = () => {
      const i = Number(b.dataset.i);
      const at = picks.indexOf(i);
      if (at >= 0) picks.splice(at, 1);
      else if (picks.length < 3) picks.push(i);
      else picks = [picks[0], picks[1], i];
      renderGame();
    };
  }

  function renderTray(st) {
    if (st.me < 0) { $('tray').innerHTML = '<p class="muted center">You are watching this game.</p>'; return; }
    if (st.phase === 'reveal' || st.phase === 'over' || st.phase === 'ready' || !st.tiles) { $('tray').innerHTML = `<p class="muted center">${st.phase === 'ready' ? 'Get ready…' : 'Every set for this target is listed below.'}</p>`; return; }
    const me = st.players[st.me];
    const mine = st.holder && st.holder.seat === st.me;
    const slots = [0, 1, 2].map((k) => {
      const i = picks[k];
      if (i == null) return '<span class="slot">&nbsp;</span>';
      const t = st.tiles[i];
      return `<span class="slot on"><small>${LG.LETTERS[i]}</small>${k ? `${SHOW[t.op]} ` : ''}${t.n}</span>`;
    }).join('');
    const ready = picks.length === 3;
    const others = st.holder && !mine;
    let btns;
    if (me.benched) btns = '<p class="muted small">You sealed too soon, so you sit out the rest of this round.</p>';
    else if (mine) btns = `<button id="answerBtn" class="buzz" ${ready ? '' : 'disabled'}>Answer</button><button id="clearBtn">Clear</button>`;
    else btns = `<button id="buzzBtn" class="buzz" ${others ? 'disabled' : ''}>${ready ? 'Buzz & answer' : 'Buzz'}</button>${st.options.clue === 'hidden' ? `<button id="sealBtn" class="seal" ${others ? 'disabled' : ''} title="Say every set has been found: +2 if right, −1 and sit out if wrong">Seal</button>` : ''}<button id="clearBtn" ${picks.length ? '' : 'disabled'}>Clear</button>`;
    $('tray').innerHTML = `<div class="formula">${slots}<span class="eq">= ${st.target}?</span></div><div class="buttons">${btns}</div>`;
    const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
    on('buzzBtn', () => socket.emit('buzz', ready ? { tiles: picks } : {}));
    on('answerBtn', () => socket.emit('answer', { tiles: picks }));
    on('sealBtn', () => { if (confirmSeal()) socket.emit('buzz', { kind: 'seal' }); });
    on('clearBtn', () => { picks = []; renderGame(); });
  }
  // A two-tap guard so a stray tap can't seal by accident.
  let sealArmed = 0;
  function confirmSeal() {
    if (Date.now() - sealArmed < 3000) { sealArmed = 0; return true; }
    sealArmed = Date.now();
    toast('Tap Seal again to say no sets are left');
    return false;
  }

  function renderFound(st) {
    const chip = (f, missed) => `<span class="chip${missed ? ' missed' : ''}">${missed ? '' : avatar(f.seat, st.players[f.seat].name, 18)}${esc(f.text)}<span class="k">${f.key}</span></span>`;
    const head = st.total != null ? `${st.found.length} of ${st.total} found` : `${st.found.length} found · more may hide`;
    const missed = st.missed && st.missed.length ? `<h4>Missed</h4><div class="chips">${st.missed.map((m) => chip(m, true)).join('')}</div>` : '';
    $('foundBox').innerHTML = `<h4>Sets for ${st.target ?? '…'} <span class="muted small">${st.tiles ? head : ''}</span></h4><div class="chips">${st.found.map((f) => chip(f)).join('') || '<span class="muted small">None yet.</span>'}</div>${missed}`;
  }

  function renderScores(st) {
    const order = st.players.map((p, i) => i).sort((a, b) => st.players[b].score - st.players[a].score);
    $('scores').innerHTML = `<table class="scoretab"><tr><th></th><th>Right</th><th>Wrong</th><th>Points</th></tr>${order.map((i) => {
      const p = st.players[i];
      const tags = `${p.bot ? '<span class="tg">bot</span>' : ''}${p.benched ? '<span class="tg red">out</span>' : ''}${st.holder && st.holder.seat === i ? '<span class="tg gold">buzz</span>' : ''}${p.online ? '' : '<span class="tg">away</span>'}`;
      return `<tr class="${i === st.me ? 'me' : ''}${st.holder && st.holder.seat === i ? ' buzzing' : ''}"><td class="nm">${avatar(i, p.name, 20)}${esc(nm(i))}${tags}</td><td>${p.right}</td><td class="muted">${p.wrong}</td><td class="tot">${p.score}</td></tr>`;
    }).join('')}</table>`;
    const o = st.options;
    $('roundInfo').textContent = `${o.order === 'left' ? 'left to right' : '× ÷ first'}${o.kin ? ' · kin' : ''}`;
  }

  function renderGame() {
    const st = g();
    if (!st) return;
    if (st.phase !== 'play' || pickRound !== st.round) picks = [];
    pickRound = st.round;
    const b = banner(st);
    $('banner').className = `banner ${b.cls}`;
    $('banner').innerHTML = b.html;
    if (st.event && st.event.at !== shownEvent) {
      shownEvent = st.event.at;
      // My answer was judged: clear my picks.
      if (st.event.seat === st.me) picks = [];
    }
    renderEvent(st);
    renderTemple(st);
    renderTray(st);
    renderFound(st);
    renderScores(st);
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<div class="l"><span class="h">R${l.round}</span>${esc(l.text)}</div>`).join('');
    const over = st.phase === 'over';
    $('overBox').classList.toggle('hidden', !over);
    if (over) {
      const w = st.winners || [];
      $('winner').textContent = w.length > 1 ? `Shared win: ${w.map(nm).join(' & ')}` : w[0] === st.me ? 'You win!' : `${st.players[w[0]].name} wins`;
      $('standing').innerHTML = st.standing.map((i, k) => {
        const p = st.players[i];
        return `<div class="srow${w.includes(i) ? ' win' : ''}"><span class="pl">${k + 1}</span>${avatar(i, p.name, 22)}<span class="nm">${esc(nm(i))}</span><span>${p.score} pts · ${p.right} right, ${p.wrong} wrong</span></div>`;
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

  // Keyboard: letters pick stones, Space buzzes, Enter answers.
  document.addEventListener('keydown', (e) => {
    const st = g();
    if (!st || $('gameScreen').classList.contains('hidden') || e.target.tagName === 'INPUT') return;
    const k = e.key.toUpperCase();
    const i = LG.LETTERS.indexOf(k);
    if (i >= 0 && k.length === 1 && canPick(st)) { const b = document.querySelector(`#pyramid .sbtn[data-i="${i}"]`); if (b) b.click(); }
    else if (e.key === ' ' || e.key === 'Enter') { const b = $('answerBtn') || $('buzzBtn'); if (b && !b.disabled) { e.preventDefault(); b.click(); } }
    else if (e.key === 'Backspace' && picks.length) { picks.pop(); renderGame(); }
  });

  // Tick the visible clocks.
  setInterval(() => {
    for (const c of document.querySelectorAll('.clock[data-end]')) {
      const end = Number(c.dataset.end);
      c.textContent = c.dataset.fmt === 'mm' ? mmss(end - serverNow()) : secsLeft(end);
    }
  }, 250);
})();
