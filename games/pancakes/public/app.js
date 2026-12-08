'use strict';
(() => {
  const { $, esc, toast, dialog, sleep } = PZ;
  const P = PANCAKES;
  dialog('rules', 'rulesBtn');
  let start, stack, history, burnt, best, busy = false, hinted = null, helped = false, hover = -1;

  function fresh(keep) {
    burnt = $('burnt').checked;
    const n = Number($('size').value);
    if (!keep) start = P.scramble(n, burnt);
    stack = start.slice(); history = []; hinted = null; helped = false;
    best = P.solve(start, burnt).length;
    $('hints').innerHTML = '';
    say(burnt ? 'Sort the stack, smallest on top, every burnt side facing down.' : 'Sort the stack: smallest on top, biggest on the plate.');
    render();
  }
  function say(msg, kind = '') { $('banner').textContent = msg; $('banner').className = `banner ${kind}`; }

  // ---------- drawing ----------
  const H = 5.2, W = 100;
  function cake(v, n, x0, y) {
    const size = Math.abs(v), w = 26 + (60 * size) / n, x = (W - w) / 2;
    const up = v > 0; // golden side up
    const top = burnt && !up ? 'url(#pk-burnt)' : 'url(#pk-gold)';
    const edge = burnt ? (up ? '#5b3410' : '#e9b65a') : '#b97a22';
    return `<rect x="${x}" y="${y}" width="${w}" height="${H - 0.6}" rx="${H / 2}" fill="url(#pk-side)"/>
      <rect x="${x + 0.6}" y="${y}" width="${w - 1.2}" height="${H * 0.45}" rx="${H / 4}" fill="${top}"/>
      <rect x="${x + 1.5}" y="${y + H - 1.6}" width="${w - 3}" height="1" rx=".5" fill="${edge}" opacity=".85"/>
      ${burnt && !up ? `<path d="M${x + w * 0.3},${y + 0.9} l2,0.5 M${x + w * 0.55},${y + 1.1} l3,-0.4 M${x + w * 0.75},${y + 0.8} l1.5,0.6" stroke="#2a1606" stroke-width=".35" stroke-linecap="round"/>` : ''}
      <text x="${x + w - 3.6}" y="${y + H / 2 - 0.2}" class="num">${size}</text>`;
  }
  function render(flipK = 0) {
    const n = stack.length;
    const plateY = 16 + n * H;
    const hgt = plateY + 10;
    let h = `<defs>
      <linearGradient id="pk-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd884"/><stop offset="1" stop-color="#e7a93f"/></linearGradient>
      <linearGradient id="pk-side" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f0bf62"/><stop offset=".6" stop-color="#d9962f"/><stop offset="1" stop-color="#a86a1a"/></linearGradient>
      <linearGradient id="pk-burnt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6b3d14"/><stop offset="1" stop-color="#4a270b"/></linearGradient>
      <linearGradient id="pk-wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4e0"/><stop offset="1" stop-color="#f3dcc0"/></linearGradient>
      <pattern id="pk-tiles" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="url(#pk-wall)"/><path d="M8,0 V8 M0,8 H8" stroke="#e6cfae" stroke-width=".3"/></pattern>
      <radialGradient id="pk-plate" cx="50%" cy="30%" r="70%"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d9e3ea"/></radialGradient></defs>
      <rect width="${W}" height="${hgt}" fill="url(#pk-tiles)"/><rect y="${plateY + 3}" width="${W}" height="${hgt - plateY}" fill="#b98a5e"/>
      <ellipse cx="50" cy="${plateY + 2}" rx="46" ry="3.4" fill="url(#pk-plate)" stroke="#b9c6cf" stroke-width=".4"/>`;
    // Pancakes bottom-up so higher ones draw on top. Top k go in a flip group.
    const cakes = stack.map((v, i) => ({ v, i, y: plateY - (n - i) * H }));
    const body = (c) => `<g class="cake${hinted === c.i + 1 ? ' hint' : ''}" data-k="${c.i + 1}">${cake(c.v, n, 0, c.y)}
        <rect class="hl" x="2" y="${c.y + H - 0.8}" width="96" height="1.3" rx=".6" fill="#3a6fd8"/>
        <rect x="0" y="${c.y}" width="${W}" height="${H}" fill="transparent"/></g>`;
    const rest = cakes.filter((c) => c.i >= flipK).reverse().map(body).join('');
    const group = cakes.filter((c) => c.i < flipK).reverse().map(body).join('');
    h += rest + (flipK ? `<g class="flipper">${group}</g>` : '');
    // Spatula preview under the hovered / hinted pancake.
    $('kitchen').setAttribute('viewBox', `0 0 ${W} ${hgt}`);
    $('kitchen').innerHTML = h;
    $('flips').textContent = history.length;
    $('best').textContent = best;
    $('log').innerHTML = history.map((hh) => `<li>Flip the top ${hh.k}</li>`).join('') || '<li class="muted">No flips yet.</li>';
    $('undoBtn').disabled = busy || !history.length;
    for (const id of ['restartBtn', 'newBtn', 'hintBtn', 'revealBtn']) $(id).disabled = busy;
  }

  async function doFlip(k, fast) {
    if (busy || k < 1) return;
    if (!burnt && k === 1) return toast('Flipping just the top pancake changes nothing here');
    busy = true;
    render(k);
    await sleep(30);
    $('kitchen').querySelector('.flipper')?.classList.add('go');
    await sleep(fast ? 420 : 520);
    history.push({ k, before: stack });
    stack = P.flip(stack, k, burnt);
    hinted = null; busy = false;
    render();
    if (P.solved(stack)) {
      const n = history.length;
      if (helped) say(`Sorted in ${n} flips (with help). Try a new stack on your own.`, 'win');
      else if (n <= best) say(`Sorted in ${n} flips. That's the fewest possible!`, 'win');
      else say(`Sorted in ${n} flips. The fewest possible was ${best}. Start again to beat it?`, 'win');
    } else say(`${history.length} flip${history.length === 1 ? '' : 's'} so far.`);
  }
  $('kitchen').addEventListener('click', (e) => {
    const g = e.target.closest('.cake');
    if (!g || P.solved(stack)) return;
    doFlip(Number(g.dataset.k));
  });
  $('undoBtn').onclick = () => { const last = history.pop(); if (last) { stack = last.before; render(); say('Undone.'); } };
  $('restartBtn').onclick = () => fresh(true);
  $('newBtn').onclick = () => fresh(false);
  $('size').onchange = () => fresh(false);
  $('burnt').onchange = () => fresh(false);
  $('hintBtn').onclick = () => {
    if (P.solved(stack)) return toast('Already sorted!');
    const sol = P.solve(stack, burnt);
    helped = true;
    hinted = sol[0];
    render();
    $('hints').innerHTML = `<li>Best next flip: the top <b>${sol[0]}</b> pancake${sol[0] > 1 ? 's' : ''} (the highlighted spatula). From here the stack needs ${sol.length} more flip${sol.length > 1 ? 's' : ''}.</li>`;
  };
  $('revealBtn').onclick = async () => {
    if (P.solved(stack)) return toast('Already sorted!');
    helped = true;
    const sol = P.solve(stack, burnt);
    $('hints').innerHTML = `<li>Best from here: flip the top ${sol.map((k) => `<b>${k}</b>`).join(', then ')}.</li>`;
    for (const k of sol) { hinted = k; render(); await sleep(450); await doFlip(k, true); }
  };
  fresh(false);
})();
