'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/undertone');
  const KEY = 'undertone';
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
    clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add('hidden'), 3800);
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
    giveBack();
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
  const { dial, scene, emblem } = window.UndertoneArt;
  const PC = ['#c4472b', '#2f6fb5', '#2f8552', '#8347b0', '#96700f', '#147e7b', '#b83a78', '#66752f'];
  $('heroArt').innerHTML = scene();
  $('logo').innerHTML = emblem(28);
  $('preview').innerHTML = dial({ pct: 96.4, dots: [62, 81, 88], id: 'pv' });
  const avatar = (seat, name, px = 24) => `<span class="ava" style="--c:${PC[seat % PC.length]};width:${px}px;height:${px}px;font-size:${px * 0.5}px">${esc((name || '?')[0].toUpperCase())}</span>`;
  const MAXP = 8;

  // ---------- lobby ----------
  const PRESETS = {
    classic: { rounds: 2, deal: 'mixed', signals: 10, clear: 95, fallback: 'closest', spares: 2, prepSec: 90, sendSec: 120, guessSec: 60, finale: 'double', missed: 'hide' },
    quick: { rounds: 1, deal: 'everyday', signals: 5, clear: 95, fallback: 'closest', spares: 1, prepSec: 45, sendSec: 60, guessSec: 30, finale: 'same', missed: 'show' },
    full: { rounds: 2, deal: 'mixed', signals: 10, clear: 95, fallback: 'closest', spares: 2, prepSec: 300, sendSec: 900, guessSec: 300, finale: 'double', missed: 'hide' },
    own: { rounds: 2, deal: 'own', signals: 5, clear: 95, fallback: 'closest', spares: 2, prepSec: 90, sendSec: 120, guessSec: 60, finale: 'double', missed: 'show' },
  };
  const parseOpt = (v) => (/^\d+$/.test(v) ? Number(v) : v);
  for (const s of document.querySelectorAll('#hostSettings select')) s.onchange = () => socket.emit('settings', { [s.dataset.opt]: parseOpt(s.value) });
  for (const b of document.querySelectorAll('#presets button')) b.onclick = () => socket.emit('settings', PRESETS[b.dataset.preset]);
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');
  const BOTS = ['Static Stan', 'Dot Dash', 'Marconi Mo', 'Wavelength', 'Tuner Tess', 'Sir Hiss', 'Echo'];
  const DEALS = { everyday: 'everyday words', mixed: 'mixed words', tricky: 'ideas and double meanings', own: 'words you choose yourselves' };
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  function renderLobby() {
    $('lobbyCode').textContent = room.code;
    $('shareLink').value = `${location.origin}${location.pathname}?room=${room.code}`;
    const s = room.settings;
    const humans = Math.min(MAXP, room.people.filter((p) => p.online).length);
    const bots = Math.min(s.bots, MAXP - humans);
    const k = humans + bots;
    let seat = 0;
    $('lobbyPeople').innerHTML = room.people.map((p, i) => {
      const my = p.online && seat < MAXP ? seat++ : -1;
      return `<li class="${p.online ? '' : 'off'}">${my >= 0 ? avatar(my, p.name, 26) : ''}${esc(p.name)}${i === room.me ? ' (you)' : ''}<span class="tag">${p.isHost ? 'Host · ' : ''}${my >= 0 ? 'Playing' : 'Watching'}</span></li>`;
    }).join('') + BOTS.slice(0, bots).map((n, b) => `<li>${avatar(humans + b, n, 26)}${n}<span class="tag">Bot · ${s.skill}</span></li>`).join('');
    for (const sel of document.querySelectorAll('#hostSettings select')) { sel.value = String(s[sel.dataset.opt]); sel.disabled = !room.isHost; }
    for (const b of document.querySelectorAll('#presets button')) {
      const p = PRESETS[b.dataset.preset];
      b.classList.toggle('on', Object.keys(p).every((x) => p[x] === s[x]));
      b.disabled = !room.isHost;
    }
    $('castBox').innerHTML = k < 2 ? '<b>You need one more player.</b> Share the link, or add a bot below.'
      : `<b>${k} players, ${plural(s.rounds, 'round')}, ${plural(k * s.rounds, 'hidden word')}.</b> Playing with ${DEALS[s.deal]}. A signal of ${s.clear}% ends the sending.${s.finale === 'double' && s.rounds > 1 ? ' The last round counts double.' : ''}`;
    $('startBtn').disabled = k < 2;
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('waitHost').classList.toggle('hidden', room.isHost);
  }

  // ---------- game ----------
  const g = () => room && room.game;
  const serverNow = () => Date.now() + offset;
  const nm = (i) => (i === g().me ? 'You' : g().players[i].name);
  const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s); };
  const clock = (t) => (t ? `<span class="clock" data-end="${t}">${mmss(t - serverNow())}</span>` : '');
  const pctText = (p) => (p == null ? '' : `${p.toFixed(p === 100 ? 0 : 1)}%`);
  const andList = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

  // Inputs stay in the page between updates, so typing is never interrupted. A refused word is
  // put back to be corrected.
  let sent = null;
  function giveBack() {
    if (!sent) return;
    for (const [id, text] of sent) if (!$(id).value) $(id).value = text;
    const first = $(sent[0][0]);
    if (first.offsetParent) { first.focus(); first.select(); }
    sent = null;
  }
  function take(...ids) {
    sent = ids.map((id) => [id, $(id).value.trim()]);
    for (const id of ids) $(id).value = '';
    return sent.map((x) => x[1]);
  }

  // ---------- picking and testing ----------
  let tests = {}; // hidden word -> { signal: strength }
  let testing = null;
  $('ownForm').onsubmit = (e) => { e.preventDefault(); if ($('ownInput').value.trim()) socket.emit('pick', { word: take('ownInput')[0] }); };
  $('testForm').onsubmit = (e) => {
    e.preventDefault();
    const st = g();
    if (!st.myWord) return toast('Pick a word first');
    if (!$('testInput').value.trim()) return;
    socket.emit('test', { word: st.myWord, signal: take('testInput')[0] });
    $('testInput').focus();
  };
  socket.on('tested', (r) => {
    if (r.error) { toast(r.error); return giveBack(); }
    if (r.pct == null) return toast(`"${r.signal}" is too much like "${r.word}" to be a signal`);
    (tests[r.word] = tests[r.word] || {})[r.signal] = r.pct;
    testing = r.signal;
    if (g()) renderGame();
  });
  $('readyBtn').onclick = () => socket.emit('ready');
  const testList = (word) => Object.entries(tests[word] || {}).sort((a, b) => b[1] - a[1]);

  function renderPrep(st) {
    const on = st.phase === 'prep';
    $('prep').classList.toggle('hidden', !on);
    $('table').classList.toggle('hidden', on);
    if (!on) return;
    const me = st.players[st.me];
    const own = st.options.deal === 'own';
    $('prepHead').textContent = !me ? 'Players are picking their words' : me.ready ? `Your hidden word is "${st.myWord}"` : own ? 'Choose a word to hide' : 'Pick a word to hide';
    const waiting = st.players.filter((p) => !p.ready && p.online).map((p) => p.name);
    $('prepText').textContent = !me ? '' : me.ready ? `Waiting for ${andList(waiting)}.`
      : own ? 'Any common noun. Then test signals to see how strong they would be.'
        : `Each word can be used once${st.worth === 2 ? ', and this round counts double' : ''}. Test signals before you decide.`;
    $('hand').innerHTML = me && !own ? st.hand.map((h) => `<button class="wcard ${h.word === st.myWord ? 'on' : ''}" ${h.used || me.ready ? 'disabled' : ''} data-w="${h.word}" aria-pressed="${h.word === st.myWord}">${h.word}${h.used ? '<small>used</small>' : ''}</button>`).join('')
      : own && st.myWord ? `<span class="wcard on">${st.myWord}</span>` : '';
    for (const b of $('hand').querySelectorAll('button')) b.onclick = () => socket.emit('pick', { word: b.dataset.w });
    $('ownForm').classList.toggle('hidden', !me || !own || me.ready);
    $('tester').classList.toggle('hidden', !me || me.ready);
    $('readyBtn').classList.toggle('hidden', !me || me.ready);
    $('readyBtn').disabled = !st.myWord;
    $('testInput').placeholder = st.myWord ? `A signal for "${st.myWord}"` : 'Pick a word first';
    $('tests').innerHTML = st.myWord ? testList(st.myWord).map(([w, p]) => `<span class="chip ${p >= st.options.clear ? 'clear' : ''} ${w === testing ? 'new' : ''}">${w} <b>${pctText(p)}</b></span>`).join('') : '';
  }

  // ---------- the table ----------
  let spare = false;
  let turnKey = '';
  $('wordForm').onsubmit = (e) => {
    e.preventDefault();
    const st = g();
    if (st.phase === 'send') {
      if (!$('wordInput').value.trim()) return;
      socket.emit('signal', { word: take('wordInput')[0] });
    } else if (st.phase === 'guess') {
      const ids = spare ? ['wordInput', 'spareInput'] : ['wordInput'];
      if (ids.some((id) => !$(id).value.trim())) return toast(spare ? 'Type both guesses' : 'Type your guess');
      socket.emit('guess', { words: take(...ids) });
    }
    $('wordInput').focus();
  };
  $('spareBtn').onclick = () => { spare = !spare; $('spareInput').value = ''; renderGame(); if (spare) $('spareInput').focus(); };
  $('passBtn').onclick = () => {
    const st = g();
    if (st.phase === 'send') socket.emit('done');
    else if (st.phase === 'guess') socket.emit('guess', { words: [] });
    else socket.emit('next');
  };

  function banner(st) {
    const t = st.turn;
    if (st.phase === 'over') return ['go', 'Game over'];
    if (st.phase === 'prep') return ['', `Round ${st.roundNo} of ${st.options.rounds} · pick your word ${clock(st.phaseEnd)}`];
    const mine = t.sender === st.me;
    if (st.phase === 'send') return [mine ? 'go' : '', `${mine ? 'You are sending' : `${esc(nm(t.sender))} is sending`} ${clock(st.phaseEnd)}`];
    if (st.phase === 'guess') {
      const todo = !mine && st.me >= 0 && !t.locked.includes(st.me);
      return [todo ? 'hot' : '', `${todo ? 'What is the hidden word?' : 'Guesses are coming in'} ${clock(st.phaseEnd)}`];
    }
    return ['', `${t.over ? 'Next word' : 'Next stage'} in ${clock(st.phaseEnd)}`];
  }

  function renderSet(st) {
    const t = st.turn;
    const last = t.signals[t.signals.length - 1];
    $('plate').innerHTML = `<span class="small">${t.over ? 'The word was' : t.sender === st.me ? 'Your hidden word' : `${esc(nm(t.sender))}${t.sender === st.me ? '' : "'s"} hidden word`}</span><b class="${t.word ? '' : 'mystery'}">${t.word || '? ? ?'}</b>`;
    $('stages').innerHTML = [1, 2, 3].map((k) => `<span class="lamp ${k === t.stage && !t.over ? 'on' : k < t.stage ? 'past' : ''}">Stage ${k}<small>+${k * st.worth} to sender</small></span>`).join('');
    // Keep the needle element so that it swings to the next reading.
    const box = $('dial');
    const pct = last ? last.pct : 0;
    const tmp = document.createElement('div');
    tmp.innerHTML = dial({ pct, clear: st.options.clear, dots: t.signals.slice(0, -1).map((s) => s.pct) });
    const old = box.querySelector('.needle');
    const to = tmp.querySelector('.needle').getAttribute('style');
    if (old) tmp.querySelector('.needle').setAttribute('style', old.getAttribute('style'));
    box.innerHTML = tmp.innerHTML + `<div class="reading">${last ? `<b>${last.word}</b> ${pctText(last.pct)}` : 'Listening…'}</div>`;
    const needle = box.querySelector('.needle');
    needle.getBoundingClientRect();
    needle.setAttribute('style', to);
  }

  function renderSignals(st) {
    const t = st.turn;
    const lastKey = t.signals.length ? t.signals[t.signals.length - 1].word : '';
    const rows = t.signals.slice().sort((a, b) => b.pct - a.pct);
    $('signals').innerHTML = rows.map((s) => `<li class="${s.pct >= st.options.clear ? 'clear' : ''} ${s.word === lastKey ? 'last' : ''}"><span class="w">${s.word}${s.auto ? ' <em>given away</em>' : ''}</span><span class="bar"><i style="width:${s.pct}%"></i></span><b>${pctText(s.pct)}</b><span class="stg" title="Stage ${s.stage}">${s.stage}</span></li>`).join('') || '<li class="none muted">No signals yet.</li>';
    $('leftInfo').textContent = st.phase === 'send' ? `${t.left} left this stage` : 'strongest first';
    $('tried').innerHTML = t.tried.length ? `<span class="muted small">Not the word:</span>${t.tried.map((x) => `<span class="chip" title="${esc(nm(x.seat))}, stage ${x.stage}">${x.word}${x.pct == null ? '' : ` <b>${pctText(x.pct)}</b>`}</span>`).join('')}` : '';
  }

  function renderTray(st) {
    const t = st.turn;
    const mine = t.sender === st.me, playing = st.me >= 0;
    const sending = st.phase === 'send' && mine;
    const guessing = st.phase === 'guess' && playing && !mine && !t.myGuess;
    const canSpare = guessing && !t.spared && st.players[st.me].spares > 0;
    const revealing = st.phase === 'reveal' && playing;
    if (!canSpare) spare = false;
    $('tray').classList.toggle('hidden', st.phase === 'over');
    $('wordForm').classList.toggle('hidden', !sending && !guessing);
    $('wordInput').placeholder = sending ? 'Send a word' : 'Your guess';
    $('wordInput').setAttribute('aria-label', $('wordInput').placeholder);
    $('wordBtn').textContent = sending ? 'Send' : 'Lock in';
    $('spareInput').classList.toggle('hidden', !spare);
    $('spareBtn').classList.toggle('hidden', !canSpare);
    if (canSpare) $('spareBtn').textContent = spare ? 'Keep my extra guess' : `Add an extra guess (${st.players[st.me].spares} left)`;
    $('passBtn').classList.toggle('hidden', !sending && !guessing && !revealing);
    $('passBtn').disabled = revealing && t.next.includes(st.me);
    $('passBtn').textContent = sending ? 'Stop here' : guessing ? 'No guess' : t.next.includes(st.me) ? 'Waiting for the others' : 'Continue';
    const wait = st.players.map((_, i) => i).filter((i) => i !== t.sender && !t.locked.includes(i) && (st.players[i].online || st.players[i].bot)).map((i) => st.players[i].name);
    let text = '';
    if (sending) {
      const notes = testList(t.word).filter(([w]) => !t.signals.some((s) => s.word === w));
      text = `Get a signal to ${st.options.clear}% or more without giving the word away. ${st.options.fallback === 'closest' ? 'If you stop short, the closest word left is given away.' : ''}`
        + (notes.length ? `<span class="notes">From your tests: ${notes.slice(0, 14).map(([w, p]) => `<button type="button" class="chip" data-w="${w}">${w} <b>${pctText(p)}</b></button>`).join('')}</span>` : '');
    } else if (st.phase === 'send') text = playing ? `Wait for a clear signal, then you all guess. ${esc(nm(t.sender))} has ${plural(t.left, 'signal')} left.` : 'You are watching this game.';
    else if (guessing) text = 'Everyone guesses in secret. A right guess is worth ' + plural(st.worth, 'point') + '.';
    else if (st.phase === 'guess') text = `${t.myGuess ? (t.myGuess.length ? `You guessed <b>${t.myGuess.join('</b> and <b>')}</b>. ` : 'You sat this one out. ') : ''}Waiting for ${esc(andList(wait))}.`;
    $('trayText').innerHTML = text;
    $('trayText').classList.toggle('hidden', !text);
    for (const b of $('trayText').querySelectorAll('button')) b.onclick = () => { $('wordInput').value = b.dataset.w; $('wordInput').focus(); };
  }

  function renderResults(st) {
    const t = st.turn;
    const box = $('results');
    box.classList.toggle('hidden', !t.guesses);
    if (!t.guesses) return;
    const won = t.solvedBy.length > 0;
    box.classList.toggle('miss', !won);
    const k = st.worth;
    const head = won ? `${esc(andList(t.solvedBy.map(nm)))} got it: ${plural(k, 'point')}${t.solvedBy.length > 1 ? ' each' : ''}`
      : `Nobody got it. ${esc(nm(t.sender))} ${t.sender === st.me ? 'score' : 'scores'} ${plural(t.gain, 'point')}`;
    box.innerHTML = `<h4>${head}</h4><div class="guesses">${t.guesses.map((x) => `<div class="gs ${x.right ? 'right' : ''}">${avatar(x.seat, st.players[x.seat].name, 24)}<span><small>${esc(nm(x.seat))}</small>${x.words.length ? x.words.map((w) => `<b>${w.word}</b>${w.pct == null || w.pct === 100 ? '' : ` <i>${pctText(w.pct)}</i>`}`).join(' / ') : '<i>no guess</i>'}</span></div>`).join('')}</div>
      ${t.near ? `<p class="muted small">Closest to <b>${t.word}</b>: ${t.near.join(', ')}.</p>` : ''}`;
  }

  function renderScores(st) {
    const t = st.turn;
    const order = st.players.map((_, i) => i).sort((a, b) => st.players[b].points - st.players[a].points);
    $('roundInfo').textContent = `round ${st.roundNo} of ${st.options.rounds}${st.worth === 2 ? ' · double' : ''}`;
    $('scores').innerHTML = `<table class="scoretab">${order.map((i) => {
      const p = st.players[i];
      const tags = [p.bot && '<span class="tg">bot</span>', !p.online && '<span class="tg">away</span>', t && t.sender === i && !st.finished && '<span class="tg gold">sender</span>',
        st.phase === 'guess' && t.locked.includes(i) && '<span class="tg green">locked in</span>', st.phase === 'prep' && p.ready && '<span class="tg green">ready</span>'].filter(Boolean).join('');
      return `<tr class="${i === st.me ? 'me' : ''}"><td class="nm">${avatar(i, p.name, 22)}${esc(nm(i))}${tags}</td><td class="tot">${p.points}</td></tr>`;
    }).join('')}</table>`;
    $('pastBox').classList.toggle('hidden', !st.history.length);
    $('past').innerHTML = st.history.slice().reverse().map((h) => `<div><b>${h.word}</b><span class="muted">${esc(nm(h.sender))} · ${h.solvedBy.length ? `found in stage ${h.stage} by ${esc(andList(h.solvedBy.map(nm)))}` : 'never found'}</span></div>`).join('');
  }

  function renderOver(st) {
    $('overBox').classList.toggle('hidden', !st.finished);
    if (!st.finished) return;
    const w = st.winners;
    $('winner').textContent = w.length > 1 ? `Shared win: ${andList(w.map(nm))}` : w[0] === st.me ? 'You win!' : `${st.players[w[0]].name} wins`;
    $('standing').innerHTML = st.standing.map((i, k) => {
      const p = st.players[i];
      return `<div class="r"><span>${k + 1}.</span>${avatar(i, p.name, 22)}<span>${esc(nm(i))}</span><span>${plural(p.points, 'point')} · ${p.hits} guessed</span></div>`;
    }).join('');
    $('againBtn').classList.toggle('hidden', !room.isHost);
    $('toLobbyBtn').classList.toggle('hidden', !room.isHost);
    $('againWait').classList.toggle('hidden', room.isHost);
  }

  function renderGame() {
    const st = g();
    if (!st) return;
    const key = st.phase === 'prep' ? `prep${st.roundNo}` : `${st.roundNo}:${st.turn.no}:${st.turn.stage}:${st.phase}`;
    const fresh = key !== turnKey;
    if (fresh) {
      turnKey = key;
      sent = null; spare = false;
      $('toast').classList.add('hidden');
      $('wordInput').value = ''; $('spareInput').value = '';
      if (key === 'prep1') tests = {};
    }
    const [cls, html] = banner(st);
    $('banner').className = `banner ${cls}`;
    $('banner').innerHTML = html;
    renderPrep(st);
    if (st.phase !== 'prep') { renderSet(st); renderSignals(st); renderTray(st); renderResults(st); }
    renderScores(st);
    renderOver(st);
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<div><span class="h">R${l.round}</span>${esc(l.text)}</div>`).join('');
    if (fresh && !$('wordForm').classList.contains('hidden') && st.phase !== 'prep' && matchMedia('(pointer: fine)').matches) $('wordInput').focus();
  }

  setInterval(() => {
    for (const c of document.querySelectorAll('.clock[data-end]')) {
      const ms = Number(c.dataset.end) - serverNow();
      c.textContent = mmss(ms);
      c.classList.toggle('low', ms < 10000);
    }
  }, 200);

  socket.on('room', (r) => {
    room = r;
    offset = r.now - Date.now();
    $('roomTag').textContent = `Room ${r.code}`;
    $('roomTag').classList.remove('hidden');
    if (r.game) { show('gameScreen'); renderGame(); } else { show('lobby'); renderLobby(); }
  });
})();
