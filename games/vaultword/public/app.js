'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/vaultword');
  const KEY = 'vaultword';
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
  const { token, emblem, scene } = window.VaultArt;
  const LG = window.VaultLogic;
  const PC = ['#c4472b', '#2f6fb5', '#2f8552', '#8347b0', '#96700f', '#147e7b', '#b83a78', '#66752f'];
  $('heroArt').innerHTML = scene();
  $('logo').innerHTML = emblem(26);
  const avatar = (seat, name, px = 24) => `<span class="ava" style="--c:${PC[seat % PC.length]};width:${px}px;height:${px}px;font-size:${px * 0.5}px">${esc((name || '?')[0].toUpperCase())}</span>`;
  const inner = (c) => `<span class="let">${c.l}</span>${token(c.s, c.c, c.n)}`;
  const MAXP = 8;

  // ---------- lobby ----------
  const PRESETS = {
    escape: { mode: 'escape', level: 'normal', numbers: 26, roundSec: 300, answerSec: 10 },
    race: { mode: 'race', target: 5, level: 'normal', numbers: 26, roundSec: 300, answerSec: 10, wrong: 'lock' },
    warmup: { mode: 'race', target: 3, level: 'easy', numbers: 26, roundSec: 180, answerSec: 20, wrong: 'lock' },
    master: { mode: 'race', target: 3, level: 'hard', numbers: 40, roundSec: 0, answerSec: 10, wrong: 'minus' },
  };
  const parseOpt = (v) => (/^\d+$/.test(v) ? Number(v) : v);
  for (const s of document.querySelectorAll('#hostSettings select')) s.onchange = () => socket.emit('settings', { [s.dataset.opt]: parseOpt(s.value) });
  for (const b of document.querySelectorAll('#presets button')) b.onclick = () => socket.emit('settings', PRESETS[b.dataset.preset]);
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');
  const BOTS = ['Brass Betty', 'Mr. Tumbler', 'Safecracker Sal', 'Dial', 'Agent Quoin', 'Latchkey', 'Penny Bolt'];
  const SKILLS = { easy: 'slow', normal: 'steady', sharp: 'quick' };
  const LEVELS = { easy: 'direct', normal: 'classic', hard: 'cryptic' };
  $('preview').innerHTML = `<div class="board">${[[7, 'pink', 'star'], [22, 'blue', 'circle'], [3, 'green', 'square'], [15, 'amber', 'triangle'], [26, 'blue', 'star'], [11, 'pink', 'square'], [18, 'green', 'circle']]
    .map(([n, c, s], i) => `<div class="plate">${inner({ l: LG.LETTERS[i], n, c, s })}</div>`).join('')}</div>`;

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
    }).join('') + BOTS.slice(0, bots).map((n, b) => `<li>${avatar(humans + b, n, 26)}${n}<span class="tag">Bot · ${SKILLS[s.skill]}</span></li>`).join('');
    for (const sel of document.querySelectorAll('#hostSettings select')) { sel.value = String(s[sel.dataset.opt]); sel.disabled = !room.isHost; }
    const race = s.mode === 'race' || k < 3;
    for (const l of document.querySelectorAll('#hostSettings label[data-for]')) l.classList.toggle('hidden', !race);
    for (const b of document.querySelectorAll('#presets button')) {
      const p = PRESETS[b.dataset.preset];
      b.classList.toggle('on', Object.keys(p).every((x) => p[x] === s[x]));
      b.disabled = !room.isHost;
    }
    const rest = `<b>${LEVELS[s.level]} clues</b>, numbers up to ${s.numbers}, ${s.roundSec ? `${s.roundSec / 60} minutes per vault` : 'no time limit'}, ${s.answerSec} seconds to answer.`;
    const need = s.mode === 'escape' && race ? ' Escape needs 3 or more players: add bots or invite friends.' : '';
    $('castBox').innerHTML = k === 1 ? `<b>Solo practice:</b> ${s.target} vaults, ${rest}${need}`
      : race ? `<b>${k} players, first to ${s.target} codes.</b> ${rest[0].toUpperCase()}${rest.slice(1)}${s.wrong === 'minus' ? ' A wrong code costs a point.' : ''}${need}`
        : `<b>${k} players, one vault at a time.</b> Crack a code and you escape; the last one left is trapped. With ${rest}`;
    $('startBtn').textContent = k === 1 ? 'Start practice' : 'Start';
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('waitHost').classList.toggle('hidden', room.isHost);
  }

  // ---------- game ----------
  const g = () => room && room.game;
  const serverNow = () => Date.now() + offset;
  const nm = (i) => (i === g().me ? 'You' : g().players[i].name);
  const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s); };
  const clock = (t) => (t ? `<span class="clock" data-end="${t}">${mmss(t - serverNow())}</span>` : '');
  const word = (four) => four.map((i) => LG.LETTERS[i]).join(' ');

  // Your private marks for the current vault.
  let marks = { key: '', sel: [], cross: new Set(), clues: new Set() };
  let crossing = false;

  const inHunt = (st) => st.me >= 0 && !st.escaped.includes(st.me) && !st.out[st.me];
  const myAnswer = (st) => st.phase === 'answer' && st.answering === st.me;
  const canMark = (st) => (st.phase === 'play' || st.phase === 'answer') && inHunt(st);

  function banner(st) {
    const head = `Vault ${st.roundNo}`;
    const mine = inHunt(st);
    switch (st.phase) {
      case 'ready': return ['', `${head} · opens in ${clock(st.phaseEnd)}`];
      case 'play': {
        const text = mine ? 'Find the four cards' : st.me < 0 ? 'Players are hunting for the code' : st.escaped.includes(st.me) ? "You're out safely. Watch the rest" : "You're shut out of this vault";
        return [mine ? 'go' : '', `${head} · ${text} ${clock(st.phaseEnd)}`];
      }
      case 'answer': return ['hot', `${myAnswer(st) ? 'You buzzed! Enter the code' : `${esc(nm(st.answering))} buzzed in`} ${clock(st.phaseEnd)}`];
      case 'reveal': return ['', `${head} · next vault in ${clock(st.phaseEnd)}`];
      default: return ['go', 'Game over'];
    }
  }

  function renderClues(st) {
    const res = st.result;
    $('clues').innerHTML = st.clues.map((c, i) => `<li><button class="clue ${!res && marks.clues.has(i) ? 'done' : ''}" data-i="${i}"><span>${esc(c)}${res ? `<span class="why">${esc(res.why[i])}</span>` : ''}</span></button></li>`).join('');
    for (const b of $('clues').querySelectorAll('button')) b.onclick = () => {
      const i = Number(b.dataset.i);
      if (!marks.clues.delete(i)) marks.clues.add(i);
      renderGame();
    };
  }

  function renderBoard(st) {
    if (!st.cards) { $('board').innerHTML = [...Array(26)].map(() => '<div class="plate blank"></div>').join(''); return; }
    const res = st.result;
    $('board').innerHTML = st.cards.map((c, i) => {
      const cls = res ? (res.code.includes(i) ? 'hit' : 'dim') : `${marks.sel.includes(i) ? 'sel' : ''} ${marks.cross.has(i) ? 'crossed' : ''}`;
      return `<button class="plate ${cls}" data-i="${i}" aria-pressed="${marks.sel.includes(i)}" aria-label="${c.l}: ${c.n}, ${c.c} ${c.s}" title="${c.l}: ${c.n}, ${c.c} ${c.s}">${inner(c)}</button>`;
    }).join('');
    for (const b of $('board').querySelectorAll('button')) {
      const i = Number(b.dataset.i);
      b.onclick = () => (crossing ? cross(i) : choose(i));
      b.oncontextmenu = (e) => { e.preventDefault(); cross(i); };
    }
  }

  function choose(i) {
    if (!canMark(g())) return;
    if (marks.sel.includes(i)) marks.sel = marks.sel.filter((x) => x !== i);
    else if (marks.sel.length === 4) return toast('A code has four letters: take one out first');
    else { marks.sel = [...marks.sel, i].sort((a, b) => a - b); marks.cross.delete(i); }
    renderGame();
  }
  function cross(i) {
    if (!canMark(g())) return;
    if (!marks.cross.delete(i)) { marks.cross.add(i); marks.sel = marks.sel.filter((x) => x !== i); }
    renderGame();
  }
  const buzz = () => socket.emit('buzz');
  const confirm = () => { if (marks.sel.length === 4) socket.emit('answer', { cards: marks.sel }); else toast('Pick four letters'); };

  function renderTray(st) {
    const tray = $('tray');
    if (!canMark(st) && st.phase !== 'ready') {
      const msg = st.phase === 'play' || st.phase === 'answer' ? (st.me < 0 ? 'You are watching this game.' : st.escaped.includes(st.me) ? 'You escaped. Sit back and watch.' : 'Shut out until the next vault.') : '';
      tray.classList.toggle('hidden', !msg);
      tray.innerHTML = `<span class="muted">${msg}</span>`;
      return;
    }
    tray.classList.remove('hidden');
    if (st.phase === 'ready') { tray.innerHTML = '<span class="muted">Get ready…</span>'; return; }
    const mine = myAnswer(st);
    const slots = [0, 1, 2, 3].map((k) => { const i = marks.sel[k]; return i == null ? '<span class="slot"></span>' : `<button class="slot on" data-i="${i}" title="Take ${LG.LETTERS[i]} out" aria-label="Take ${LG.LETTERS[i]} out">${LG.LETTERS[i]}</button>`; }).join('');
    tray.innerHTML = `<div class="slots">${slots}</div><div class="buttons">
      <button id="crossBtn" class="tool ${crossing ? 'on' : ''}" aria-pressed="${crossing}">Cross out</button>
      <button id="clearBtn">Clear</button>
      ${mine ? '' : `<button id="passBtn" ${st.phase === 'play' ? '' : 'disabled'}>Give up</button>`}
      ${mine ? `<button id="confirmBtn" class="buzz confirm" ${marks.sel.length === 4 ? '' : 'disabled'}>Confirm</button>` : `<button id="buzzBtn" class="buzz" ${st.phase === 'play' ? '' : 'disabled'}>Buzz</button>`}</div>`;
    const on = (id, fn) => { if ($(id)) $(id).onclick = fn; };
    for (const b of tray.querySelectorAll('.slot.on')) b.onclick = () => choose(Number(b.dataset.i));
    on('crossBtn', () => { crossing = !crossing; renderGame(); });
    on('clearBtn', () => { marks.sel = []; marks.cross.clear(); marks.clues.clear(); renderGame(); });
    on('passBtn', () => socket.emit('pass'));
    on('buzzBtn', buzz);
    on('confirmBtn', confirm);
  }

  document.addEventListener('keydown', (e) => {
    const st = g();
    if (!st || $('gameScreen').classList.contains('hidden') || rules.open || !canMark(st)) return;
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (/^[a-z]$/i.test(e.key)) choose(LG.LETTERS.indexOf(e.key.toUpperCase()));
    else if (e.key === 'Backspace' && marks.sel.length) { marks.sel = marks.sel.slice(0, -1); renderGame(); }
    else if (e.key === ' ' && st.phase === 'play' && !e.repeat) buzz();
    else if (e.key === 'Enter' && myAnswer(st)) confirm();
    else return;
    e.preventDefault();
  });

  function renderResults(st) {
    const box = $('results');
    const res = st.result;
    const tries = st.tries.map((t) => `<span>${esc(nm(t.seat))} said ${word(t.cards)}</span>`).join('');
    box.classList.toggle('hidden', !res && !tries);
    box.classList.toggle('miss', !res || res.seat == null);
    if (!res) { box.innerHTML = tries ? `<div class="tries">${tries}</div>` : ''; return; }
    const head = res.seat == null ? (res.how === 'time' ? 'Time is up. Nobody opened it' : 'Nobody opened it')
      : `${esc(nm(res.seat))} opened it in ${(res.ms / 1000).toFixed(1)}s`;
    const me = st.me >= 0 && !st.finished;
    const waiting = st.next.includes(st.me);
    box.innerHTML = `<div><h4>${head}</h4><p class="muted">The code was <b>${word(res.code)}</b>. Each clue below shows how it fits.</p></div>
      <div class="mini">${res.code.map((i) => `<div class="plate">${inner(st.cards[i])}</div>`).join('')}</div>
      ${me ? `<button id="nextBtn" class="primary" ${waiting ? 'disabled' : ''}>${waiting ? 'Waiting for the others' : 'Next vault'}</button>` : ''}
      ${tries ? `<div class="tries">${tries}</div>` : ''}`;
    if ($('nextBtn')) $('nextBtn').onclick = () => socket.emit('next');
  }

  function renderScores(st) {
    const esca = st.options.mode === 'escape';
    const seats = st.players.map((_, i) => i);
    const order = esca ? [...st.escaped, ...seats.filter((i) => !st.escaped.includes(i))] : seats.sort((a, b) => st.players[b].points - st.players[a].points);
    $('scoreHead').textContent = esca ? 'Who is out' : st.solo ? 'Practice' : 'Scores';
    $('roundInfo').textContent = esca ? `${st.escaped.length} of ${st.players.length - 1} escaped` : st.solo ? `vault ${st.roundNo} of ${st.maxRounds}` : `first to ${st.options.target}`;
    $('scores').innerHTML = `<table class="scoretab">${order.map((i) => {
      const p = st.players[i];
      const at = st.escaped.indexOf(i);
      const out = st.out[i] && at < 0 && !st.finished;
      const tags = [p.bot && '<span class="tg">bot</span>', !p.online && '<span class="tg">away</span>', st.answering === i && '<span class="tg gold">answering</span>',
        out && `<span class="tg red">${st.out[i] === 'pass' ? 'gave up' : 'shut out'}</span>`].filter(Boolean).join('');
      const right = !esca ? p.points : at >= 0 ? `<span class="tg green">escaped #${at + 1}</span>` : st.trapped && st.trapped.includes(i) ? '<span class="tg red">trapped</span>' : '<span class="tg">inside</span>';
      return `<tr class="${i === st.me ? 'me' : ''} ${at >= 0 ? 'gone' : ''}"><td class="nm">${avatar(i, p.name, 22)}${esc(nm(i))}${tags}</td><td class="tot">${right}</td></tr>`;
    }).join('')}</table>`;
  }

  function renderOver(st) {
    $('overBox').classList.toggle('hidden', !st.finished);
    if (!st.finished) return;
    const w = st.winners;
    const esca = st.options.mode === 'escape';
    $('winner').textContent = st.solo ? `${st.players[0].solved} of ${st.roundNo} vaults opened`
      : !w.length ? 'Nobody escaped'
        : esca ? `${nm(w[0])} escaped first`
          : w.length > 1 ? `Shared win: ${w.map(nm).join(' & ')}` : w[0] === st.me ? 'You win!' : `${st.players[w[0]].name} wins`;
    $('standing').innerHTML = st.standing.map((i, k) => {
      const p = st.players[i];
      const best = p.best == null ? '' : ` · best ${(p.best / 1000).toFixed(1)}s`;
      const info = esca ? (st.trapped.includes(i) ? 'trapped' : `escaped${best}`) : `${p.points} point${p.points === 1 ? '' : 's'}${best}`;
      return `<div class="r"><span>${k + 1}.</span>${avatar(i, p.name, 22)}<span>${esc(nm(i))}</span><span>${info}</span></div>`;
    }).join('');
    $('againBtn').classList.toggle('hidden', !room.isHost);
    $('toLobbyBtn').classList.toggle('hidden', !room.isHost);
    $('againWait').classList.toggle('hidden', room.isHost);
  }

  function renderGame() {
    const st = g();
    if (!st) return;
    // The first cards tell two games in one room apart.
    const key = st.cards ? `${st.roundNo}:${st.cards.map((c) => c.n).join()}` : '';
    if (marks.key !== key) { marks = { key, sel: [], cross: new Set(), clues: new Set() }; crossing = false; }
    const [cls, html] = banner(st);
    $('banner').className = `banner ${cls}`;
    $('banner').innerHTML = html;
    renderClues(st);
    renderBoard(st);
    renderTray(st);
    renderResults(st);
    renderScores(st);
    renderOver(st);
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<div><span class="h">#${l.round}</span>${esc(l.text)}</div>`).join('');
  }

  setInterval(() => {
    for (const c of document.querySelectorAll('.clock[data-end]')) {
      const ms = Number(c.dataset.end) - serverNow();
      c.textContent = mmss(ms);
      c.classList.toggle('low', ms < 6000);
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
