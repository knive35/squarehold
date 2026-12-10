'use strict';
(() => {
  const { $, esc, toast, dialog, store } = PZ;
  const S = SHIKAKU;
  dialog('rules', 'rulesBtn');
  const saved = store('pz-shikaku');
  const prefs = store('pz-shikaku-prefs');

  // Fabric colours and weaves for the patches.
  const COLORS = ['#e07a5f', '#3d8b85', '#f2b84b', '#81a4cd', '#b56576', '#8cb369', '#e09f3e', '#6d597a', '#5fa8d3', '#d17b88', '#7aa095', '#c9a227'];
  const WEAVES = ['dots', 'stripes', 'gingham', 'cross', 'plain', 'waves'];
  const defs = () => COLORS.map((col, i) => {
    const k = WEAVES[i % WEAVES.length], id = `f${i}`, lite = '#ffffff55', dark = '#00000018';
    const body = {
      dots: `<circle cx=".125" cy=".125" r=".04" fill="${lite}"/><circle cx=".375" cy=".375" r=".04" fill="${lite}"/>`,
      stripes: `<path d="M0,.5 L.5,0" stroke="${lite}" stroke-width=".08"/><path d="M-.1,.1 L.1,-.1 M.4,.6 L.6,.4" stroke="${lite}" stroke-width=".08"/>`,
      gingham: `<rect width=".25" height=".5" fill="${lite}"/><rect width=".5" height=".25" fill="${dark}"/>`,
      cross: `<path d="M.18,.18 l.14,.14 M.32,.18 l-.14,.14" stroke="${lite}" stroke-width=".035"/>`,
      plain: `<circle cx=".1" cy=".3" r=".015" fill="${dark}"/><circle cx=".38" cy=".12" r=".015" fill="${lite}"/>`,
      waves: `<path d="M0,.25 q.125,-.12 .25,0 t.25,0" fill="none" stroke="${lite}" stroke-width=".05"/>`,
    }[k];
    return `<pattern id="${id}" width=".5" height=".5" patternUnits="userSpaceOnUse"><rect width=".5" height=".5" fill="${col}"/>${body}</pattern>`;
  }).join('') + `<pattern id="bad" width=".3" height=".3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width=".3" height=".3" fill="#f6d6cf"/><rect width=".12" height=".3" fill="#d9553f" opacity=".45"/></pattern>
    <pattern id="raw" width=".5" height=".5" patternUnits="userSpaceOnUse"><rect width=".5" height=".5" fill="#ddd2bb"/><path d="M0,.25 H.5 M.25,0 V.5" stroke="#ffffff40" stroke-width=".03"/></pattern>
    <pattern id="linen" width=".2" height=".2" patternUnits="userSpaceOnUse"><rect width=".2" height=".2" fill="#f6efdf"/><path d="M0,.1 H.2" stroke="#e7dcc4" stroke-width=".02"/><path d="M.1,0 V.2" stroke="#efe5d0" stroke-width=".02"/></pattern>`;

  let p, rects, past, future, drag = null, mark = null, startAt, elapsed, solved, hintsUsed, revealed, tick;

  const opt = () => ({ mistakes: $('optMistakes').checked, fade: $('optFade').checked, guide: $('optGuide').checked, timer: $('optTimer').checked });
  const say = (msg, kind = '') => { $('banner').textContent = msg; $('banner').className = `banner ${kind}`; };
  const fmt = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const key = () => `${p.size}${p.level[0].toUpperCase()}`;
  const now = () => elapsed + (startAt && !solved ? Date.now() - startAt : 0);

  function start(puz, resume) {
    p = puz;
    rects = resume?.rects || []; past = []; future = [];
    elapsed = resume?.elapsed || 0; startAt = Date.now();
    solved = false; hintsUsed = resume?.hints || 0; revealed = !!resume?.revealed; mark = null;
    $('hints').innerHTML = '';
    $('size').value = p.size; $('level').value = p.level;
    $('code').textContent = p.code;
    say(`Split the grid into rectangles. Each one holds one number: its area.`);
    update(true);
  }
  function load(size, level, seed) {
    try { start(S.generate(size, level, seed)); } catch { toast('That puzzle could not be built. Try another.'); }
  }
  const newSeed = () => Math.floor(Math.random() * 1e6);

  function persist() {
    const all = saved.get({});
    all.current = { code: p.code, rects, elapsed: now(), hints: hintsUsed, revealed, solved };
    saved.set(all);
  }

  // Draw the board.
  function render() {
    const o = opt(), res = S.check(p, rects), W = p.w, H = p.h;
    const goodClue = new Set(res.info.filter((x) => x.good).map((x) => x.clue));
    let h = `<defs>${defs()}</defs><rect x="0" y="0" width="${W}" height="${H}" fill="url(#linen)"/>`;
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) h += `<rect class="cell" data-r="${r}" data-c="${c}" x="${c}" y="${r}" width="1" height="1" fill="transparent"/>`;
    // Grid: dotted guide lines.
    let lines = '';
    for (let c = 1; c < W; c++) lines += `M${c},0 V${H} `;
    for (let r = 1; r < H; r++) lines += `M0,${r} H${W} `;
    h += `<path d="${lines}" stroke="#c9b993" stroke-width=".025" stroke-dasharray=".06 .06" pointer-events="none"/>`;
    h += `<g class="${solved ? 'win' : ''}">`;
    rects.forEach((q, i) => {
      const inf = res.info[i];
      const fill = inf.good ? `url(#f${inf.clue % COLORS.length})` : o.mistakes ? 'url(#bad)' : 'url(#raw)';
      const ox = q.c + q.w / 2, oy = q.r + q.h / 2;
      h += `<g class="patch" data-i="${i}" style="transform-origin:${ox}px ${oy}px">
        <rect x="${q.c + 0.05}" y="${q.r + 0.05}" width="${q.w - 0.1}" height="${q.h - 0.1}" rx=".14" fill="${fill}" stroke="#00000030" stroke-width=".03"/>
        <rect x="${q.c + 0.15}" y="${q.r + 0.15}" width="${q.w - 0.3}" height="${q.h - 0.3}" rx=".08" fill="none" stroke="${inf.good ? '#fffaf0' : o.mistakes ? '#a33a2a' : '#8d7f63'}" stroke-opacity=".85" stroke-width=".035" stroke-dasharray=".11 .07"/></g>`;
    });
    h += '</g>';
    // Numbers sit on little buttons.
    p.clues.forEach((k, i) => {
      const done = o.fade && goodClue.has(i);
      const sz = k.n >= 10 ? 0.36 : 0.44;
      h += `<g pointer-events="none" opacity="${done ? 0.55 : 1}"><circle cx="${k.c + 0.5}" cy="${k.r + 0.52}" r=".34" fill="#0002"/>
        <circle cx="${k.c + 0.5}" cy="${k.r + 0.5}" r=".33" fill="#fffaf0" stroke="${done ? '#8d7f63' : '#3b2f22'}" stroke-width=".04"/>
        <text class="num" x="${k.c + 0.5}" y="${k.r + 0.53}" font-size="${sz}" fill="#2b231a">${k.n}</text></g>`;
    });
    if (drag) {
      const q = S.norm(drag.r0, drag.c0, drag.r1, drag.c1);
      const inner = p.clues.filter((k) => S.inside(q, k.r, k.c));
      const fits = inner.length === 1 && inner[0].n === S.area(q);
      const col = !o.guide ? '#3b2f22' : fits ? '#2f8f55' : inner.length > 1 || (inner[0] && S.area(q) > inner[0].n) ? '#c0392b' : '#3b2f22';
      h += `<rect x="${q.c + 0.04}" y="${q.r + 0.04}" width="${q.w - 0.08}" height="${q.h - 0.08}" rx=".12" fill="${col}" fill-opacity=".14" stroke="${col}" stroke-width=".07" stroke-dasharray=".18 .1" pointer-events="none"/>`;
      if (o.guide) {
        const label = `${q.w} × ${q.h} = ${S.area(q)}`, tw = label.length * 0.2 + 0.3;
        let lx = q.c + q.w / 2, ly = q.r - 0.4;
        if (ly < 0.35) ly = q.r + q.h + 0.4;
        if (ly > H - 0.35) ly = q.r + q.h / 2;
        lx = Math.min(Math.max(lx, tw / 2), W - tw / 2);
        h += `<g pointer-events="none"><rect x="${lx - tw / 2}" y="${ly - 0.3}" width="${tw}" height=".6" rx=".3" fill="${col}"/>
          <text class="num" x="${lx}" y="${ly + 0.02}" font-size=".34" fill="#fff">${label}</text></g>`;
      }
    }
    if (mark) {
      const q = mark.rect, col = mark.kind === 'remove' ? '#c0392b' : '#2f8f55';
      h += `<rect class="ring" x="${q.c + 0.03}" y="${q.r + 0.03}" width="${q.w - 0.06}" height="${q.h - 0.06}" rx=".14" fill="none" stroke="${col}" stroke-width=".12"/>`;
    }
    $('board').setAttribute('viewBox', `0 0 ${W} ${H}`);
    $('board').parentNode.style.maxWidth = `calc(74vh * ${W / H} + 24px)`;
    $('board').innerHTML = h;
    $('filled').textContent = `${Math.round(res.covered * 100 / (W * H))}%`;
    $('undoBtn').disabled = !past.length; $('redoBtn').disabled = !future.length;
    return res;
  }

  function update(fresh) {
    const res = render();
    if (res.solved && !solved) win();
    else if (!fresh && !solved) {
      const bad = res.info.filter((x) => !x.good).length;
      if (bad && opt().mistakes) say(`${bad} rectangle${bad > 1 ? 's' : ''} can't be right (hatched red).`, 'warn');
      else if (res.covered === p.w * p.h) say('The grid is full, but something is off.', 'warn');
      else say(`${p.clues.length - res.info.filter((x) => x.good).length} numbers still need a rectangle.`);
    }
    showBest(); persist();
  }

  function win() {
    elapsed = now(); startAt = null;
    solved = true;
    const all = saved.get({});
    all.best ??= {}; all.count ??= {};
    let extra = '';
    if (!revealed) {
      all.count[key()] = (all.count[key()] || 0) + 1;
      const fair = hintsUsed === 0;
      if (fair && (!all.best[key()] || elapsed < all.best[key()])) { all.best[key()] = elapsed; extra = ' New best time!'; }
      if (!fair) extra = ` (${hintsUsed} hint${hintsUsed > 1 ? 's' : ''}, so it doesn't count for best time.)`;
    }
    saved.set(all);
    mark = null; $('hints').innerHTML = ''; render();
    say(revealed ? 'Here is the solution.' : `Solved in ${fmt(elapsed)}!${extra}`, 'win');
    showBest(); persist();
  }
  function showBest() {
    const all = saved.get({}), b = all.best?.[key()];
    $('best').textContent = b ? fmt(b) : '–';
    const sizes = ['5', '7', '10', '12', '15', '10x15'], lv = ['E', 'M', 'H'];
    const cell = (k) => { const n = all.count?.[k]; return n ? `<b>${n}</b>${all.best?.[k] ? ` · ${fmt(all.best[k])}` : ''}` : '–'; };
    $('record').innerHTML = `<div class="rec"><span></span><span>Easy</span><span>Medium</span><span>Hard</span>
      ${sizes.map((s) => `<span>${esc(s.replace('x', ' × '))}${s.includes('x') ? '' : ` × ${s}`}</span>${lv.map((l) => `<span>${cell(s + l)}</span>`).join('')}`).join('')}</div>`;
  }
  setInterval(() => { if (p && !solved) $('time').textContent = fmt(now()); else if (p) $('time').textContent = fmt(elapsed); }, 500);
  // Pause the clock while the tab is hidden.
  document.addEventListener('visibilitychange', () => {
    if (!p || solved) return;
    if (document.hidden) { elapsed = now(); startAt = null; persist(); } else startAt = Date.now();
  });

  function commit(next) {
    past.push(rects); future = []; rects = next; mark = null; update();
  }

  // Drawing with mouse or touch.
  const svg = $('board');
  function cellAt(e) {
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const m = svg.getScreenCTM(); if (!m) return null;
    const q = pt.matrixTransform(m.inverse());
    return { r: Math.min(p.h - 1, Math.max(0, Math.floor(q.y))), c: Math.min(p.w - 1, Math.max(0, Math.floor(q.x))) };
  }
  svg.addEventListener('pointerdown', (e) => {
    if (solved || e.button > 0) return;
    const at = cellAt(e); if (!at) return;
    svg.setPointerCapture(e.pointerId);
    drag = { r0: at.r, c0: at.c, r1: at.r, c1: at.c, moved: false };
    render();
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const at = cellAt(e); if (!at || (at.r === drag.r1 && at.c === drag.c1)) return;
    drag.r1 = at.r; drag.c1 = at.c; drag.moved = true;
    render();
  });
  const finish = () => {
    if (!drag) return;
    const d = drag; drag = null;
    const q = S.norm(d.r0, d.c0, d.r1, d.c1);
    const hit = rects.findIndex((x) => S.inside(x, d.r0, d.c0));
    // A tap on a patch removes it; a tap on empty linen makes a 1 x 1.
    if (!d.moved && hit >= 0) commit(rects.filter((_, i) => i !== hit));
    else if (d.moved || S.area(q) === 1) commit(S.place(rects, q));
    else render();
  };
  svg.addEventListener('pointerup', finish);
  svg.addEventListener('pointercancel', () => { drag = null; render(); });

  $('undoBtn').onclick = () => { if (!past.length || solved) return; future.push(rects); rects = past.pop(); mark = null; update(); };
  $('redoBtn').onclick = () => { if (!future.length || solved) return; past.push(rects); rects = future.pop(); mark = null; update(); };
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.target.tagName === 'INPUT') return;
    if (e.key === 'z' && !e.shiftKey) { e.preventDefault(); $('undoBtn').click(); }
    if (e.key === 'y' || (e.key === 'Z' && e.shiftKey)) { e.preventDefault(); $('redoBtn').click(); }
  });
  $('restartBtn').onclick = () => {
    if (!rects.length) return;
    if (solved) { start(p); return; }
    commit([]); say('Fresh grid. Undo brings your rectangles back.');
  };
  $('newBtn').onclick = () => load($('size').value, $('level').value, newSeed());
  $('dailyBtn').onclick = () => { load($('size').value, $('level').value, S.dailySeed()); toast(`Puzzle of the day for ${$('size').selectedOptions[0].text}, ${$('level').value}.`); };
  $('codeForm').onsubmit = (e) => {
    e.preventDefault();
    const c = S.parseCode($('codeIn').value);
    if (!c) return toast('Codes look like 10H-4821: size, E/M/H, then a number.');
    load(c.size, c.level, c.seed); $('codeIn').value = '';
  };
  $('code').onclick = () => { navigator.clipboard?.writeText(p.code).then(() => toast('Puzzle code copied.'), () => {}); };
  ['optMistakes', 'optFade', 'optGuide', 'optTimer'].forEach((id) => {
    const pr = prefs.get({});
    if (id in pr) $(id).checked = pr[id];
    $(id).onchange = () => { prefs.set({ ...prefs.get({}), [id]: $(id).checked }); document.body.classList.toggle('timer-off', !opt().timer); if (!solved) update(true); else render(); };
  });
  document.body.classList.toggle('timer-off', !opt().timer);

  $('hintBtn').onclick = () => {
    if (solved) return;
    const hnt = S.hint(p, rects);
    if (!hnt) return;
    hintsUsed++;
    mark = hnt;
    let msg;
    if (hnt.kind === 'remove') msg = 'The circled rectangle is not part of the solution. Remove it (tap it).';
    else {
      const k = p.clues[hnt.clue];
      msg = hnt.kind === 'forced'
        ? `Look at the ${k.n}: with what's on the board now, it only fits one way, shown in green.`
        : `The ${k.n} belongs in the green rectangle. It had ${hnt.options} possible spots left.`;
    }
    $('hints').innerHTML = `<li>${esc(msg)}</li>`;
    render(); persist();
  };
  $('revealBtn').onclick = () => {
    if (solved) return;
    revealed = true; past.push(rects); rects = p.solution.slice(); mark = null;
    update();
  };

  // Resume the last puzzle if there is one in progress.
  const cur = saved.get({}).current, c = cur && S.parseCode(cur.code);
  if (c && !cur.solved) { try { start(S.generate(c.size, c.level, c.seed), cur); } catch { load('10', 'medium', newSeed()); } }
  else load(prefs.get({}).size || '10', prefs.get({}).level || 'medium', newSeed());
  $('size').addEventListener('change', () => prefs.set({ ...prefs.get({}), size: $('size').value }));
  $('level').addEventListener('change', () => prefs.set({ ...prefs.get({}), level: $('level').value }));
})();
