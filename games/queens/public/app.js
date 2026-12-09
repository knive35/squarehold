'use strict';
(() => {
  const { $, esc, toast, dialog, store } = PZ;
  const Q = QUEENS;
  dialog('rules', 'rulesBtn');
  const saved = store('pz-queens');
  const totals = {};
  let n, qs, mark = null, shownKeys;

  function load() {
    n = Number($('size').value);
    totals[n] ??= Q.count(n);
    qs = []; mark = null;
    shownKeys = new Set();
    $('hints').innerHTML = '';
    say(`Place ${n} queens so that none of them attack each other.`);
    render();
  }
  const say = (msg, kind = '') => { $('banner').textContent = msg; $('banner').className = `banner ${kind}`; };
  const found = () => saved.get({})[n] || [];

  // A queen glyph (crown on a base), drawn in a 1 x 1 cell.
  const queen = (fill, stroke) => `<g pointer-events="none"><ellipse cx=".5" cy=".84" rx=".27" ry=".06" fill="#0004"/>
    <path d="M.24,.78 L.2,.4 L.33,.56 L.37,.28 L.46,.52 L.5,.22 L.54,.52 L.63,.28 L.67,.56 L.8,.4 L.76,.78 Z" fill="${fill}" stroke="${stroke}" stroke-width=".03" stroke-linejoin="round"/>
    <rect x=".22" y=".74" width=".56" height=".08" rx=".03" fill="${fill}" stroke="${stroke}" stroke-width=".03"/>
    ${[0.2, 0.37, 0.5, 0.63, 0.8].map((x, i) => `<circle cx="${x}" cy="${[0.4, 0.28, 0.22, 0.28, 0.4][i]}" r=".04" fill="${fill}" stroke="${stroke}" stroke-width=".02"/>`).join('')}</g>`;

  function render() {
    const bad = new Set(Q.conflicts(qs).flat());
    const att = $('showAtt').checked ? Q.attacked(qs, n) : new Set();
    let h = `<rect x="-.35" y="-.35" width="${n + 0.7}" height="${n + 0.7}" rx=".2" fill="#4a2c17"/>`;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const dark = (r + c) % 2 === 1;
      const has = qs.some((q) => q.r === r && q.c === c);
      h += `<rect class="sq" data-r="${r}" data-c="${c}" x="${c}" y="${r}" width="1" height="1" fill="${dark ? '#9c6b43' : '#f0d9b5'}"/>`;
      if (att.has(r * n + c) && !has) h += `<rect x="${c}" y="${r}" width="1" height="1" fill="#c0392b" opacity=".22" pointer-events="none"/>`;
    }
    for (let k = 0; k < n; k++) h += `<text x="${k + 0.5}" y="${n + 0.18}" class="lbl">${'abcdefghij'[k]}</text><text x="-.18" y="${k + 0.5}" class="lbl">${n - k}</text>`;
    qs.forEach((q, i) => { h += `<g transform="translate(${q.c} ${q.r})">${queen(bad.has(i) ? '#e74c3c' : '#fbf7ff', bad.has(i) ? '#7b1d14' : '#3b2266')}</g>`; });
    if (mark) h += `<rect class="ring" x="${mark.c + 0.05}" y="${mark.r + 0.05}" width=".9" height=".9" rx=".1" fill="none" stroke="${mark.kind === 'remove' ? '#e74c3c' : '#2f8f55'}" stroke-width=".09" pointer-events="none"/>`;
    $('board').setAttribute('viewBox', `-.4 -.4 ${n + 0.8} ${n + 0.8}`);
    $('board').innerHTML = h;
    $('placed').textContent = `${qs.length}/${n}`;
    const f = found();
    $('found').textContent = `${f.length}/${totals[n]}`;
    $('gallery').innerHTML = f.map((k) => mini(k)).join('') || '<span class="muted small">None yet.</span>';
  }
  function mini(k) {
    const cols = k.split(',').map(Number);
    let h = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) h += `<rect x="${c}" y="${r}" width="1" height="1" fill="${(r + c) % 2 ? '#9c6b43' : '#f0d9b5'}"/>`;
    cols.forEach((c, r) => { h += `<circle cx="${c + 0.5}" cy="${r + 0.5}" r=".33" fill="#3b2266"/>`; });
    return `<svg viewBox="0 0 ${n} ${n}" data-k="${k}" class="${shownKeys.has(k) ? 'shown' : ''}" title="Load this solution">${h}</svg>`;
  }
  $('gallery').addEventListener('click', (e) => {
    const s = e.target.closest('svg[data-k]');
    if (!s) return;
    qs = s.dataset.k.split(',').map((c, r) => ({ r, c: Number(c) }));
    mark = null; render(); say('One of your saved solutions.');
  });

  function check() {
    const bad = Q.conflicts(qs);
    if (qs.length === n && !bad.length) {
      const k = Q.key(qs, n), all = saved.get({}), list = all[n] || [];
      if (list.includes(k)) say('That\'s a solution, but you already found it. Look for a different one!', 'warn');
      else {
        list.push(k); all[n] = list; saved.set(all);
        say(list.length === totals[n] ? `You found all ${totals[n]} solutions for ${n} × ${n}. Amazing!` : `Solved! New solution: ${list.length} of ${totals[n]} found.`, 'win');
      }
    } else if (bad.length) say(`${bad.length === 1 ? 'Two queens attack' : 'Some queens attack'} each other (in red).`, 'warn');
    else say(`${qs.length} of ${n} queens placed.`);
  }
  $('board').addEventListener('click', (e) => {
    const sq = e.target.closest('.sq');
    if (!sq) return;
    const r = Number(sq.dataset.r), c = Number(sq.dataset.c);
    const i = qs.findIndex((q) => q.r === r && q.c === c);
    if (i >= 0) qs.splice(i, 1);
    else if (qs.length >= n) return toast(`${n} queens is all you need. Remove one first.`);
    else qs.push({ r, c });
    mark = null;
    check(); render();
  });
  $('clearBtn').onclick = () => { qs = []; mark = null; render(); say(`Place ${n} queens so that none of them attack each other.`); };
  $('size').onchange = load;
  $('showAtt').onchange = render;

  $('hintBtn').onclick = () => {
    const bad = Q.conflicts(qs);
    let msg;
    if (bad.length) { const q = qs[bad[0][1]]; mark = { ...q, kind: 'remove' }; msg = 'The queens in red attack each other. Move the circled one.'; }
    else if (qs.length === n) { msg = 'This board is already solved. Clear it and look for another!'; mark = null; }
    else {
      const sol = Q.complete(qs, n, new Set(found()));
      const any = sol || Q.complete(qs, n);
      if (any) {
        const r = any.findIndex((c, row) => !qs.some((q) => q.r === row));
        mark = { r, c: any[r], kind: 'place' };
        msg = `Try a queen on the circled square. Every row needs exactly one queen.${sol ? '' : ' (It leads to a solution you already have.)'}`;
      } else {
        // Find a queen whose removal makes the board completable.
        const idx = qs.findIndex((_, i) => Q.complete(qs.filter((__, j) => j !== i), n));
        mark = idx >= 0 ? { ...qs[idx], kind: 'remove' } : null;
        msg = idx >= 0 ? 'No solution keeps all of these queens. Moving the circled one opens one up.' : 'No solution keeps these queens. Try clearing a few.';
      }
    }
    $('hints').innerHTML = `<li>${esc(msg)}</li>`;
    render();
  };
  $('revealBtn').onclick = () => {
    const sol = Q.complete([], n, new Set(found())) || Q.complete([], n);
    qs = sol.map((c, r) => ({ r, c }));
    mark = null;
    shownKeys.add(sol.join(','));
    render();
    say('Here is a solution you hadn\'t found yet. It\'s not added to your collection.', 'warn');
  };
  load();
})();
