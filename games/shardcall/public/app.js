'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io('/shardcall');
  const KEY = 'shc';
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
  const { card, gem, coin, lens, scene, emblem, GLASS } = window.ShardArt;
  const COLORS = ['ember', 'amber', 'moss', 'tide', 'dusk'];
  const PC = ['#e4572e', '#3a8ee6', '#3fae6a', '#a463d6', '#e0b02c', '#1fb5b0', '#e85d9a', '#8d9aa8'];
  $('heroArt').innerHTML = scene();
  $('logo').innerHTML = emblem(26);
  const avatar = (seat, nm, px = 30) => `<span class="ava" style="--c:${PC[seat % PC.length]};width:${px}px;height:${px}px;font-size:${px * 0.5}px">${esc((nm || '?')[0].toUpperCase())}</span>`;
  const cname = (c) => (c === 'prism' ? 'Prism' : GLASS[c].name);
  const units = (s) => (s ? s.c + s.l : 0);
  const purse = (c, l) => `<span class="purse"><span>${coin(15)}${c}</span><span>${lens(15)}${l}</span></span>`;
  const stakeHtml = (s) => `<span class="stk">${s.c ? `${coin(14)}${s.c}` : ''}${s.l ? `${lens(14)}${s.l}` : ''}</span>`;
  const countIn = (hand, c) => hand.filter((x) => x === c || x === 'prism').length;

  // ---------- lobby ----------
  const PRESETS = {
    quick: { coins: 5, lenses: 4, prism: 10, limit: 12, toll: true, turnSec: 30 },
    classic: { coins: 8, lenses: 5, prism: 10, limit: 20, toll: true, turnSec: 60 },
    survival: { coins: 8, lenses: 5, prism: 10, limit: 0, toll: true, turnSec: 60 },
    wild: { coins: 8, lenses: 5, prism: 15, limit: 20, toll: true, turnSec: 60 },
  };
  const parseOpt = (v) => (/^\d+$/.test(v) ? Number(v) : v === 'true' ? true : v === 'false' ? false : v);
  for (const s of document.querySelectorAll('#hostSettings select')) s.onchange = () => socket.emit('settings', { [s.dataset.opt]: parseOpt(s.value) });
  for (const b of document.querySelectorAll('#presets button')) b.onclick = () => socket.emit('settings', PRESETS[b.dataset.preset]);
  $('startBtn').onclick = () => socket.emit('start');
  $('againBtn').onclick = () => socket.emit('start');
  $('toLobbyBtn').onclick = () => socket.emit('lobby');
  const BOTS = ['Vesper', 'Old Gilly', 'Marrow', 'Quill', 'Sister Fen', 'Brask', 'Lumen'];
  const autoFinish = (n) => (n >= 6 ? 3 : n >= 4 ? 2 : 1);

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
      return `<li class="${p.online ? '' : 'off'}">${my >= 0 ? avatar(my, p.name, 26) : ''}${esc(p.name)}${i === room.me ? ' (you)' : ''}<span class="tag">${p.isHost ? 'Host · ' : ''}${my >= 0 ? 'Playing' : 'Watching'}</span></li>`;
    }).join('') + [...Array(bots)].map((_, b) => `<li>${avatar(humans + b, BOTS[b], 26)}${BOTS[b]}<span class="tag">Bot</span></li>`).join('');
    for (const sel of document.querySelectorAll('#hostSettings select')) { sel.value = String(s[sel.dataset.opt]); sel.disabled = !room.isHost; }
    for (const b of document.querySelectorAll('#presets button')) {
      const p = PRESETS[b.dataset.preset];
      b.classList.toggle('on', Object.keys(p).every((x) => p[x] === s[x]));
      b.disabled = !room.isHost;
    }
    $('preview').innerHTML = `<div class="fan">${[...COLORS, 'prism'].map((c) => card(c)).join('')}</div>`;
    const stop = s.finish === 'auto' ? autoFinish(k) : Math.min(s.finish, Math.max(1, k - 1));
    const deck = 50 + s.prism;
    $('castBox').innerHTML = k < 2 ? 'Need 2 players: invite a friend or add a bot.'
      : `<b>${k} players</b>, each with <b>${s.coins} coins</b> and <b>${s.lenses} lenses</b>, so <b>${k * s.lenses} of ${deck} shards</b> are out each round (${s.prism} are Prism). Play ${stop > 1 ? `until <b>${stop} players</b> are left` : 'until <b>one player</b> is left'}${s.limit ? ` or <b>${s.limit} rounds</b>` : ''}${s.toll ? ', with a toll from round 10' : ''}.`;
    $('startBtn').classList.toggle('hidden', !room.isHost);
    $('startBtn').disabled = k < 2;
    $('startBtn').textContent = k < 2 ? 'Waiting for a second player (or add a bot)' : 'Start';
    $('waitHost').classList.toggle('hidden', room.isHost);
  }

  // ---------- game ----------
  const g = () => room && room.game;
  const serverNow = () => Date.now() + offset;
  const nm = (i) => (i === g().me ? 'You' : g().players[i].name);
  const secsLeft = (t) => (t == null ? null : Math.max(0, Math.ceil((t - serverNow()) / 1000)));
  const clock = (t) => (t ? `<span class="clock" data-end="${t}">${secsLeft(t)}</span>` : '');
  // What I'm putting together for my move. Reset whenever the situation changes.
  let draft = null;
  let draftKey = '';

  function stateKey(st) { return `${st.round}:${st.phase}:${st.trail.length}:${st.duel ? st.duel.steps.length : 0}:${st.turn}`; }

  function freshDraft(st) {
    const me = st.players[st.me];
    const hand = me.hand || [];
    const best = COLORS.slice().sort((a, b) => countIn(hand, b) - countIn(hand, a))[0];
    const min = st.claim ? st.claim.count + 1 : 1;
    const color = st.claim && countIn(hand, st.claim.color) >= countIn(hand, best) ? st.claim.color : best;
    const freeL = Math.max(0, me.lenses - 1);
    const need = st.claim ? units(st.claim.stake) : 1;
    const dc = Math.min(need, me.coins);
    const d = { color, count: Math.min(min, st.totalCards), c: me.coins ? 1 : 0, l: me.coins ? 0 : Math.min(1, freeL), dc, dl: Math.min(need - dc, freeL), rc: 1, rl: 0 };
    if (st.duel) {
      const side = st.duel.toAct, other = side === 'dec' ? 'dbt' : 'dec';
      const gap = units(st.duel.stake[other]) - units(st.duel.stake[side]);
      const add = gap + 1;
      d.rc = Math.min(add, me.coins); d.rl = Math.max(0, Math.min(add - d.rc, freeL));
    }
    return d;
  }

  function banner(st) {
    const head = `Round ${st.round}${st.options.limit ? ` of ${st.options.limit}` : ''}`;
    const me = st.me >= 0 ? st.players[st.me] : null;
    const mine = st.turn === st.me && me && me.alive;
    const who = st.turn >= 0 ? esc(st.players[st.turn].name) : '';
    const t = st.turn >= 0 ? clock(st.players[st.turn].actAt) : '';
    switch (st.phase) {
      case 'claim':
        if (!st.claim) return { cls: mine ? 'go' : '', html: `${head} · ${mine ? `You open: make the first claim ${t}` : `${who} is opening… ${t}`}` };
        return { cls: mine ? 'go' : '', html: `${head} · ${mine ? `Trust and claim higher, or doubt ${t}` : `${who} is deciding: trust or doubt… ${t}`}` };
      case 'duel': {
        const d = st.duel;
        return { cls: mine ? 'go' : '', html: `${head} · Duel: ${esc(nm(d.dbt))} doubts ${esc(nm(d.dec))} · ${mine ? `Your move: call, raise or fold ${t}` : `${who} to act… ${t}`}` };
      }
      case 'reveal': return { cls: '', html: `${head} · ${st.result.kind === 'fold' ? 'A fold: the shards stay hidden' : 'Showdown: every shard is shown'} · next round in ${clock(st.phaseEnd)}` };
      case 'over': return { cls: 'go', html: 'The kiln is cold: game over' };
      default: return { cls: '', html: '' };
    }
  }

  const trailHtml = (st) => (st.trail.length ? `<div class="trail">${st.trail.map((t, i) => {
    const last = i === st.trail.length - 1;
    const tag = t.trusted ? 'trusted' : t.doubted ? 'doubted' : last ? 'standing' : '';
    return `<span class="tc ${tag}">${avatar(t.seat, st.players[t.seat].name, 16)}${t.count}+ ${gem(t.color, 14)}<span class="muted">${tag === 'trusted' ? '✓' : tag === 'doubted' ? '?!' : ''}</span></span>`;
  }).join('<span class="arrow">›</span>')}</div>` : '');

  // The centre of the table: the standing claim, the duel, or the showdown.
  function renderTable(st) {
    const cl = st.claim;
    let body;
    if ((st.phase === 'reveal' || st.phase === 'over') && st.result) {
      const r = st.result;
      const holds = r.winner === r.dec;
      const verdict = r.kind === 'fold'
        ? `<div class="verdict">${esc(nm(r.loser))} folded</div><div class="muted">No shards are shown.</div>`
        : `<div class="count-big"><span class="n">${r.actual}</span>${gem(r.color, 34)}<span class="of">out, claim was <b>${r.count}+</b></span></div><div class="verdict ${holds ? 'ok' : 'bad'}">${holds ? 'The claim holds' : 'The claim fails'}</div>`;
      body = `${verdict}<div class="pot">${avatar(r.winner, st.players[r.winner].name, 24)}<b>${esc(nm(r.winner))}</b> win${r.winner === st.me ? '' : 's'} ${stakeHtml(r.won)} from ${esc(nm(r.loser))}${r.won.l ? ' <span class="muted small">(lenses paid as coins)</span>' : ''}</div>`;
    } else if (cl) {
      const d = st.duel;
      const claimLine = `<div class="claim"><div class="claim-card">${card(cl.color, { glow: true })}</div><div class="claim-text"><div class="small muted">${avatar(cl.seat, st.players[cl.seat].name, 18)} ${esc(nm(cl.seat))} claim${cl.seat === st.me ? '' : 's'}</div>
        <div class="claim-big">at least <b>${cl.count}</b> ${cname(cl.color)}</div><div class="muted small">across all ${st.totalCards} shards, Prisms count</div>${d ? '' : `<div class="small">Stake ${stakeHtml(cl.stake)}</div>`}</div></div>`;
      const duelLine = d ? `<div class="duel"><div class="side ${d.toAct === 'dec' ? 'act' : ''}">${avatar(d.dec, st.players[d.dec].name, 26)}<b>${esc(nm(d.dec))}</b><span class="muted small">claimer</span>${stakeHtml(d.stake.dec)}<span class="tot">${units(d.stake.dec)}</span></div>
        <div class="vs">VS</div><div class="side ${d.toAct === 'dbt' ? 'act' : ''}">${avatar(d.dbt, st.players[d.dbt].name, 26)}<b>${esc(nm(d.dbt))}</b><span class="muted small">doubter</span>${stakeHtml(d.stake.dbt)}<span class="tot">${units(d.stake.dbt)}</span></div></div>` : '';
      body = claimLine + duelLine;
    } else {
      body = `<div class="claim empty"><div class="claim-card">${card(null)}</div><div class="claim-text"><div class="claim-big">No claim yet</div><div class="muted small">${st.totalCards} shards are out this round. ${st.turn >= 0 ? `${esc(nm(st.turn))} open${st.turn === st.me ? '' : 's'}.` : ''}</div></div></div>`;
    }
    $('table').innerHTML = `${body}${trailHtml(st)}`;
  }

  const stepper = (k, val, min, max, icon) => `<span class="stepper">${icon}<button data-k="${k}" data-d="-1" ${val <= min ? 'disabled' : ''}>−</button><b>${val}</b><button data-k="${k}" data-d="1" ${val >= max ? 'disabled' : ''}>+</button></span>`;

  function renderMine(st) {
    if (st.me < 0) { $('mine').innerHTML = '<p class="muted center">You are watching this game.</p>'; return; }
    const me = st.players[st.me];
    if (!me.alive) { $('mine').innerHTML = `<p class="muted center">You're out of coins (round ${me.outRound}). Watch the rest of the game.</p>`; return; }
    const k = stateKey(st);
    if (k !== draftKey) { draft = freshDraft(st); draftKey = k; }
    const d = draft;
    const hand = me.hand || [];
    const cl = st.claim;
    const hl = (st.phase === 'reveal' || st.phase === 'over') && st.result ? st.result.color : cl ? cl.color : d.color;
    const cards = hand.map((c) => card(c, { cls: hl && (c === hl || c === 'prism') ? 'match' : '' })).join('');
    const freeL = Math.max(0, me.lenses - 1);
    const canBuy = st.options.buy && me.lenses < st.options.lenses && me.coins >= 2 && !st.finished;
    let act = '';
    const myTurn = st.turn === st.me;
    if (myTurn && st.phase === 'claim') {
      const min = cl ? cl.count + 1 : 1;
      const canClaim = min <= st.totalCards;
      d.count = Math.max(min, Math.min(d.count, st.totalCards));
      const sc = { c: d.c, l: d.l };
      const okClaim = canClaim && units(sc) >= 1;
      const claimBox = canClaim ? `<div class="actbox"><h4>${cl ? 'Trust and claim higher' : 'Open the round'}</h4>
        <div class="colors">${COLORS.map((c) => `<button class="cbtn${d.color === c ? ' on' : ''}" data-color="${c}" title="${cname(c)}">${gem(c, 26)}<span>${cname(c)}</span><i>${countIn(hand, c)} in hand</i></button>`).join('')}</div>
        <div class="row wrap">At least ${stepper('count', d.count, min, st.totalCards, '')} <span class="muted small">of ${st.totalCards}</span></div>
        <div class="row wrap">Stake ${stepper('c', d.c, 0, me.coins, coin(16))}${stepper('l', d.l, 0, freeL, lens(16))}</div>
        <button id="claimBtn" class="primary" ${okClaim ? '' : 'disabled'}>Claim ${d.count}+ ${cname(d.color)}${cl ? ` (${esc(nm(cl.seat))} gets the stake back)` : ''}</button></div>`
        : '<div class="actbox"><h4>No higher claim is possible</h4><p class="muted small">Every shard is already claimed: you must doubt.</p></div>';
      let doubtBox = '';
      if (cl) {
        const need = units(cl.stake), tot = d.dc + d.dl, all = me.coins + freeL, cap = st.doubtCap;
        const ok = tot >= 1 && (tot >= need || tot === all) && (tot <= need || tot <= cap);
        const label = tot < need ? `Doubt all in (${tot})` : tot === need ? `Doubt and call ${need}` : `Doubt and raise to ${tot}`;
        doubtBox = `<div class="actbox doubt"><h4>Doubt ${esc(nm(cl.seat))}</h4><p class="muted small">You hold ${countIn(hand, cl.color)} that count as ${cname(cl.color)}. Match their stake of ${need}${cap > need ? `, or raise up to ${cap}` : ''}.</p>
          <div class="row wrap">Stake ${stepper('dc', d.dc, 0, me.coins, coin(16))}${stepper('dl', d.dl, 0, freeL, lens(16))}</div>
          <button id="doubtBtn" class="danger" ${ok ? '' : 'disabled'}>${label}</button></div>`;
      }
      act = `<div class="acts">${claimBox}${doubtBox}</div>`;
    } else if (myTurn && st.phase === 'duel') {
      const du = st.duel, side = du.toAct, other = side === 'dec' ? 'dbt' : 'dec';
      const mine = units(du.stake[side]), theirs = units(du.stake[other]);
      const all = me.coins + freeL;
      const callAmt = Math.min(theirs - mine, all);
      const to = mine + d.rc + d.rl;
      const okRaise = to > theirs && to <= du.cap;
      act = `<div class="acts"><div class="actbox"><h4>${side === 'dec' ? `${esc(nm(du.dbt))} raised your claim` : `${esc(nm(du.dec))} raised back`}</h4>
        <p class="muted small">You have ${mine} in, they have ${theirs}. You hold ${countIn(hand, cl.color)} that count as ${cname(cl.color)}.</p>
        <div class="row wrap"><button id="callBtn" class="primary">${callAmt < theirs - mine ? `Call all in (+${callAmt})` : `Call (+${callAmt})`}</button><button id="foldBtn">Fold (lose ${mine})</button></div>
        ${du.cap > theirs ? `<div class="row wrap">Add ${stepper('rc', d.rc, 0, me.coins, coin(16))}${stepper('rl', d.rl, 0, freeL, lens(16))}<button id="raiseBtn" ${okRaise ? '' : 'disabled'}>Raise to ${to}</button><span class="muted small">max ${du.cap}</span></div>` : ''}</div></div>`;
    } else if (st.phase === 'claim' || st.phase === 'duel') {
      act = `<p class="muted small">Waiting for ${esc(nm(st.turn))}…</p>`;
    }
    $('mine').innerHTML = `<div class="mine-head"><div class="row">${avatar(st.me, me.name, 28)}<b>Your shards</b><span class="muted small">${hand.length} lens${hand.length === 1 ? '' : 'es'} this round</span></div>
      <div class="row">${purse(me.coins, me.lenses)}${st.options.buy ? `<button id="buyBtn" class="small-btn" ${canBuy ? '' : 'disabled'} title="Pay 1 coin for a lens (holds a shard from next round)">Buy lens</button>` : ''}</div></div>
      <div class="hand">${cards}</div>${act}`;
    for (const b of document.querySelectorAll('#mine .cbtn')) b.onclick = () => { draft.color = b.dataset.color; renderMine(st); };
    for (const b of document.querySelectorAll('#mine .stepper button')) b.onclick = () => { draft[b.dataset.k] += Number(b.dataset.d); renderMine(st); };
    const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
    on('claimBtn', () => socket.emit('declare', { color: d.color, count: d.count, c: d.c, l: d.l }));
    on('doubtBtn', () => socket.emit('doubt', { c: d.dc, l: d.dl }));
    on('callBtn', () => socket.emit('respond', { act: 'call' }));
    on('foldBtn', () => socket.emit('respond', { act: 'fold' }));
    on('raiseBtn', () => socket.emit('respond', { act: 'raise', c: d.rc, l: d.rl }));
    on('buyBtn', () => socket.emit('buy'));
  }

  function renderSeats(st) {
    const showing = (st.phase === 'reveal' || st.phase === 'over') && st.result;
    const hl = showing ? st.result.color : st.claim ? st.claim.color : null;
    $('seats').innerHTML = st.players.map((p, i) => {
      if (i === st.me) return '';
      const tags = [];
      if (!p.alive) tags.push('<span class="tg out">Out</span>');
      if (st.duel && st.duel.dec === i) tags.push('<span class="tg">Claimer</span>');
      if (st.duel && st.duel.dbt === i) tags.push('<span class="tg red">Doubter</span>');
      if (!st.duel && st.claim && st.claim.seat === i && st.phase === 'claim') tags.push(`<span class="tg">Claims ${st.claim.count}+ ${gem(st.claim.color, 12)}</span>`);
      if (showing && st.result.winner === i) tags.push('<span class="tg gold">Won</span>');
      const hand = p.hand ? p.hand.map((c) => card(c, { cls: hl && (c === hl || c === 'prism') ? 'match' : 'dim', label: false })).join('')
        : [...Array(p.handSize)].map(() => card(null)).join('');
      return `<div class="pseat${st.turn === i ? ' turn' : ''}${p.online ? '' : ' off'}${p.alive ? '' : ' gone'}" style="--c:${PC[i % PC.length]}">
        <div class="ph">${avatar(i, p.name, 28)}<div class="who"><b>${esc(p.name)}${p.bot ? ' <span class="muted small">bot</span>' : ''}</b>${purse(p.coins, p.lenses)}</div>${st.turn === i ? clock(p.actAt) : ''}</div>
        ${tags.length ? `<div class="tags">${tags.join('')}</div>` : ''}
        ${p.alive ? `<div class="mini-hand">${hand}</div>` : ''}</div>`;
    }).join('');
  }

  function renderScores(st) {
    const order = st.players.map((p, i) => i).sort((a, b) => {
      const A = st.players[a], B = st.players[b];
      if (A.alive !== B.alive) return A.alive ? -1 : 1;
      return (B.coins + B.lenses) - (A.coins + A.lenses);
    });
    $('scores').innerHTML = `<table class="scoretab"><tr><th></th><th>${coin(14)}</th><th>${lens(14)}</th><th>Total</th><th>W–L</th></tr>${order.map((i) => {
      const p = st.players[i];
      return `<tr class="${i === st.me ? 'me' : ''}${p.alive ? '' : ' gone'}"><td class="nm">${avatar(i, p.name, 20)}${esc(nm(i))}</td><td>${p.alive ? p.coins : '–'}</td><td>${p.alive ? p.lenses : '–'}</td><td class="tot">${p.alive ? p.coins + p.lenses : `out R${p.outRound}`}</td><td class="muted">${p.wins}–${p.losses}</td></tr>`;
    }).join('')}</table>`;
    const left = st.players.filter((p) => p.alive).length;
    $('roundInfo').textContent = `${left} in · ends at ${st.stopAt}${st.tollNext ? ` · toll R${st.tollNext}` : ''}`;
  }

  function renderGame() {
    const st = g();
    const b = banner(st);
    $('banner').className = `banner ${b.cls}`;
    $('banner').innerHTML = b.html;
    renderTable(st);
    renderMine(st);
    renderSeats(st);
    renderScores(st);
    $('log').innerHTML = st.log.slice().reverse().map((l) => `<div class="l"><span class="h">R${l.round}</span>${esc(l.text)}</div>`).join('');
    const over = st.phase === 'over';
    $('overBox').classList.toggle('hidden', !over);
    if (over) {
      const w = st.winners || [];
      $('winner').textContent = w.length > 1 ? `Shared win: ${w.map(nm).join(' & ')}` : w[0] === st.me ? 'You win!' : `${st.players[w[0]].name} wins`;
      $('standing').innerHTML = st.standing.map((i, k) => {
        const p = st.players[i];
        return `<div class="srow${w.includes(i) ? ' win' : ''}"><span class="pl">${k + 1}</span>${avatar(i, p.name, 22)}<span class="nm">${esc(nm(i))}</span><span>${p.alive ? `${p.coins + p.lenses} (${p.coins} + ${p.lenses})` : `out in round ${p.outRound}`}</span></div>`;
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

  // Tick the visible clocks.
  setInterval(() => { for (const c of document.querySelectorAll('.clock[data-end]')) c.textContent = secsLeft(Number(c.dataset.end)); }, 250);
})();
