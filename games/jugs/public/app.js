'use strict';
(() => {
  const { $, esc, toast, dialog, sleep, store } = PZ;
  const J = JUGS;
  dialog('rules', 'rulesBtn');
  const saved = store('pz-jugs');
  let li = 0, lv, s, shown = null, history, sel = null, best, busy = false, helped, hint = null;

  function goalText(l) {
    return l.goal.any !== undefined ? `Get exactly ${l.goal.any} litre${l.goal.any > 1 ? 's' : ''} in any jug.`
      : `Share it out so the jugs hold exactly ${l.goal.split.filter((x) => x).join(' and ')} litres.`;
  }
  function load(i) {
    li = i; lv = J.LEVELS[i]; shown = null;
    s = lv.start.slice(); history = []; sel = null; helped = false; hint = null;
    best = J.solve(lv, s).length;
    $('hints').innerHTML = '';
    say(`Level ${i + 1}: ${lv.name}. ${goalText(lv)}`);
    $('howTxt').textContent = lv.tap ? 'Tap a jug, then another to pour. Fill and Empty use the tap and the sink.' : 'No tap here: you can only pour from one jug into another.';
    render();
  }
  function say(msg, kind = '') { $('banner').textContent = msg; $('banner').className = `banner ${kind}`; }
  const mtxt = (m) => (m.t === 'fill' ? `Fill the ${lv.caps[m.i]} L jug` : m.t === 'empty' ? `Empty the ${lv.caps[m.i]} L jug` : `Pour the ${lv.caps[m.i]} L jug into the ${lv.caps[m.j]} L jug`);

  function render() {
    const done = saved.get({});
    $('levels').innerHTML = J.LEVELS.map((l, i) => `<button class="${i === li ? 'on' : ''}${done[i] ? ' done' : ''}" data-i="${i}" title="${esc(l.name)}">Level ${i + 1}</button>`).join('');
    const n = lv.caps.length, maxC = Math.max(...lv.caps);
    const colW = 34, W = n * colW + 8, base = 62;
    let h = `<defs><linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6fc3ff"/><stop offset="1" stop-color="#1f6fc0"/></linearGradient>
      <linearGradient id="glass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffffff" stop-opacity=".55"/><stop offset=".3" stop-color="#ffffff" stop-opacity=".15"/><stop offset="1" stop-color="#ffffff" stop-opacity=".4"/></linearGradient></defs>
      <rect x="0" y="${base + 1}" width="${W}" height="6" rx="1" fill="#9b7653"/>`;
    if (lv.tap) h += `<path d="M2,4 h10 v3 h-4 v3 h-2 v-3 h-4 z" fill="#8a96a3"/><text x="13" y="7" class="cap" text-anchor="start" style="text-anchor:start">tap</text>`;
    lv.caps.forEach((cap, i) => {
      const jh = 16 + (40 * cap) / maxC, w = 22, x = 6 + i * colW + (colW - w) / 2 - 2, y = base - jh;
      const fh = (v) => (v / cap) * (jh - 2.5);
      const fillH = fh(s[i]), fromH = fh(shown && shown.length === n ? shown[i] : s[i]);
      h += `<g class="jug${sel === i ? ' sel' : ''}${hint && (hint.i === i || hint.j === i) ? ' hint' : ''}" data-i="${i}">
        <clipPath id="clip${i}"><rect x="${x + 0.8}" y="${y}" width="${w - 1.6}" height="${jh - 0.8}" rx="2.5"/></clipPath>
        <rect x="${x}" y="${y - 6}" width="${w}" height="${jh + 6}" fill="transparent"/>
        <rect class="water" clip-path="url(#clip${i})" x="${x}" width="${w}" style="y:${base - 0.8 - fromH}px;height:${fromH}px" data-y="${base - 0.8 - fillH}" data-h="${fillH}" fill="url(#water)"/>
        <rect class="glass" x="${x}" y="${y}" width="${w}" height="${jh}" rx="3" fill="url(#glass)" stroke="#5b7d9c" stroke-width=".7"/>
        <path d="M${x + w},${y + 4} q6,0 6,${jh * 0.3} t-6,${jh * 0.3}" fill="none" stroke="#5b7d9c" stroke-width="1.4"/>
        <text x="${x + w / 2}" y="${y - 2.5}" class="cap">${cap} L jug</text>
        <text x="${x + w / 2}" y="${base - jh / 2}" class="amt">${s[i]}</text></g>`;
    });
    $('jugs').setAttribute('viewBox', `0 0 ${W} ${base + 8}`);
    $('jugs').innerHTML = h;
    shown = s.slice();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      for (const r of $('jugs').querySelectorAll('.water')) { r.style.y = `${r.dataset.y}px`; r.style.height = `${r.dataset.h}px`; }
    }));
    $('jugBtns').style.gridTemplateColumns = `repeat(${n}, 1fr)`;
    $('jugBtns').style.padding = `0 ${(4 / W) * 100}%`;
    $('jugBtns').innerHTML = lv.tap ? lv.caps.map((c, i) => `<div class="cell"><button data-a="fill" data-i="${i}" ${s[i] === c || busy ? 'disabled' : ''}>Fill</button><button data-a="empty" data-i="${i}" ${!s[i] || busy ? 'disabled' : ''}>Empty</button></div>`).join('') : '';
    $('moves').textContent = history.length;
    $('best').textContent = best;
    $('mine').textContent = saved.get({})[li] ?? '–';
    $('log').innerHTML = history.map((x) => `<li>${esc(mtxt(x.m))} → ${x.after.join(' · ')}</li>`).join('') || '<li class="muted">No moves yet.</li>';
    $('undoBtn').disabled = busy || !history.length;
    for (const id of ['restartBtn', 'hintBtn', 'revealBtn']) $(id).disabled = busy;
  }

  function play(m) {
    if (J.done(lv, s)) return;
    const after = J.apply(lv, s, m);
    if (after.join() === s.join()) return toast('That wouldn\'t change anything');
    history.push({ m, before: s, after });
    s = after; sel = null; hint = null;
    render();
    if (J.done(lv, s)) {
      const n = history.length;
      if (!helped) { const d = saved.get({}); if (!d[li] || n < d[li]) { d[li] = n; saved.set(d); } }
      say(helped ? `Solved in ${n} moves (with help). Try it again on your own?` : n <= best ? `Solved in ${n} moves. That's the fewest possible!` : `Solved in ${n} moves. It can be done in ${best}.`, 'win');
      render();
    } else say(`Level ${li + 1}: ${goalText(lv)}`);
  }
  $('jugs').addEventListener('click', (e) => {
    const g = e.target.closest('.jug');
    if (!g || busy) return;
    const i = Number(g.dataset.i);
    if (sel === null) { if (!s[i]) return toast('That jug is empty. Pick one with water to pour from.'); sel = i; render(); return; }
    if (sel === i) { sel = null; render(); return; }
    if (s[i] === lv.caps[i]) return toast('That jug is already full');
    play({ t: 'pour', i: sel, j: i });
  });
  $('jugBtns').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-a]');
    if (b && !busy) play({ t: b.dataset.a, i: Number(b.dataset.i) });
  });
  $('levels').addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (b && !busy) load(Number(b.dataset.i)); });
  $('undoBtn').onclick = () => { const x = history.pop(); if (x) { s = x.before; sel = null; render(); say(`Level ${li + 1}: ${goalText(lv)}`); } };
  $('restartBtn').onclick = () => load(li);
  $('hintBtn').onclick = () => {
    if (J.done(lv, s)) return toast('Already solved!');
    const sol = J.solve(lv, s);
    helped = true; hint = sol[0];
    $('hints').innerHTML = `<li>Next: <b>${esc(mtxt(sol[0]))}</b>. From here it takes ${sol.length} move${sol.length > 1 ? 's' : ''}.</li>`;
    render();
  };
  $('revealBtn').onclick = async () => {
    if (J.done(lv, s)) return toast('Already solved!');
    helped = true;
    const sol = J.solve(lv, s);
    $('hints').innerHTML = `<li>${sol.map((m, k) => esc(k ? mtxt(m)[0].toLowerCase() + mtxt(m).slice(1) : mtxt(m))).join(', then ')}.</li>`;
    busy = true;
    for (const m of sol) { hint = m; render(); await sleep(500); busy = false; play(m); busy = true; await sleep(650); }
    busy = false; render();
  };
  load(0);
})();
