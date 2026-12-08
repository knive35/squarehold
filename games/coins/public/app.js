'use strict';
(() => {
  const { $, esc, toast, dialog, sleep } = PZ;
  const C = COINS;
  dialog('rules', 'rulesBtn');
  const sol = dialog('solution');
  let v, hyps, secret, left, right, log, pan = 'left', angle = 0, done, hintsShown, helped;

  $('variant').innerHTML = Object.entries(C.VARIANTS).map(([k, x]) => `<option value="${k}">${x.name}</option>`).join('');
  function fresh() {
    v = C.VARIANTS[$('variant').value];
    hyps = C.allHyps(v);
    secret = hyps[Math.floor(Math.random() * hyps.length)];
    left = []; right = []; log = []; done = false; hintsShown = 0; helped = false;
    $('hints').innerHTML = '';
    $('ansCoin').innerHTML = [...Array(v.n).keys()].map((c) => `<option value="${c}">coin ${c + 1}</option>`).join('');
    $('ansLight').classList.toggle('hidden', v.heavyOnly);
    $('ansHeavy').textContent = v.heavyOnly ? 'That\'s the fake' : '…and heavier';
    document.title = v.n === 12 ? 'Twelve Coins' : `${v.n} Coins`;
    animateTo(0);
    say(`${v.n} coins, one fake${v.heavyOnly ? ' (heavier)' : ' (heavier or lighter)'}. You have ${v.weighings} weighings.`);
    render();
  }
  function say(msg, kind = '') { $('banner').textContent = msg; $('banner').className = `banner ${kind}`; }

  // ---------- scale ----------
  function coinG(c, x, y, r) {
    return `<g class="pc" data-c="${c}"><circle cx="${x}" cy="${y + 0.25}" r="${r}" fill="#0003"/><circle cx="${x}" cy="${y}" r="${r}" fill="url(#gold)" stroke="#a8851f" stroke-width=".25"/><text x="${x}" y="${y + 0.1}" class="cn" style="font-size:${r * 1.25}px">${c + 1}</text></g>`;
  }
  function panCoins(list, cx, py) {
    const per = list.length > 10 ? 7 : 5, r = list.length > 10 ? 1.55 : 1.9;
    return list.map((c, i) => {
      const row = Math.floor(i / per), col = i % per, inRow = Math.min(per, list.length - row * per);
      return coinG(c, cx + (col - (inRow - 1) / 2) * r * 2.1, py - r - 0.4 - row * r * 1.9, r);
    }).join('');
  }
  function drawScale() {
    const a = (angle * Math.PI) / 180, px = 50, py = 15, L = 30;
    const lx = px - L * Math.cos(a), ly = py - L * Math.sin(a), rx = px + L * Math.cos(a), ry = py + L * Math.sin(a);
    const drop = 24;
    const pan = (x, y) => `<line x1="${x}" y1="${y}" x2="${x - 11}" y2="${y + drop}" stroke="#7a6a4a" stroke-width=".3"/><line x1="${x}" y1="${y}" x2="${x + 11}" y2="${y + drop}" stroke="#7a6a4a" stroke-width=".3"/>
      <path d="M${x - 13},${y + drop} Q${x},${y + drop + 7} ${x + 13},${y + drop} Z" fill="url(#brass)" stroke="#8a6a20" stroke-width=".3"/>`;
    $('scale').innerHTML = `<defs>
      <radialGradient id="gold" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#fff1b3"/><stop offset=".55" stop-color="#e6bd3a"/><stop offset="1" stop-color="#b08a1c"/></radialGradient>
      <linearGradient id="brass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3d27a"/><stop offset="1" stop-color="#b5892c"/></linearGradient>
      <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2e3a4f"/><stop offset="1" stop-color="#1f2838"/></linearGradient>
      <linearGradient id="wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8b5a2b"/><stop offset="1" stop-color="#5e3a19"/></linearGradient></defs>
      <rect width="100" height="62" fill="url(#wall)"/><rect y="52" width="100" height="10" fill="url(#wood)"/>
      <path d="M44,52 L56,52 L53,48 L47,48 Z" fill="url(#brass)"/><rect x="49.2" y="${py}" width="1.6" height="33" fill="url(#brass)"/>
      <line x1="${lx}" y1="${ly}" x2="${rx}" y2="${ry}" stroke="url(#brass)" stroke-width="1.4" stroke-linecap="round"/>
      <circle cx="${px}" cy="${py}" r="1.6" fill="#f3d27a" stroke="#8a6a20" stroke-width=".3"/>
      <path d="M${px},${py - 1.5} l-1,-4 h2 z" fill="#f3d27a"/>
      ${pan(lx, ly)}${pan(rx, ry)}
      ${panCoins(left, lx, ly + drop)}${panCoins(right, rx, ry + drop)}
      <text x="${lx}" y="${ly + drop + 6}" class="cn" style="fill:#cfd6e3;font-size:2.6px">LEFT</text><text x="${rx}" y="${ry + drop + 6}" class="cn" style="fill:#cfd6e3;font-size:2.6px">RIGHT</text>`;
  }
  function animateTo(target) {
    const from = angle, t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 700), e = 1 - Math.pow(1 - k, 3);
      angle = from + (target - from) * e;
      drawScale();
      if (k < 1) requestAnimationFrame(step); else { angle = target; drawScale(); }
    };
    requestAnimationFrame(step);
  }

  // ---------- coins ----------
  function render() {
    const st = $('track').checked ? C.coinStatus(hyps, v.n) : null;
    const label = { genuine: 'real', heavy: 'heavy?', light: 'light?', either: '?' };
    $('tray').innerHTML = [...Array(v.n).keys()].filter((c) => !left.includes(c) && !right.includes(c))
      .map((c) => `<button class="coin${st && st[c] === 'genuine' ? ' genuine' : ''}" data-c="${c}">${c + 1}${st && !(v.heavyOnly && st[c] === 'heavy' && hyps.length === v.n) ? `<span class="mk ${st[c]}">${v.heavyOnly && st[c] === 'heavy' ? 'maybe' : label[st[c]]}</span>` : ''}</button>`).join('') || '<span class="muted small">All coins are on the scale.</span>';
    $('toLeft').classList.toggle('on', pan === 'left');
    $('toRight').classList.toggle('on', pan === 'right');
    $('left').textContent = v.weighings - log.length;
    $('poss').textContent = $('track').checked || done ? hyps.length : '?';
    $('weighBtn').disabled = done || !left.length || left.length !== right.length || log.length >= v.weighings;
    $('weighBtn').textContent = log.length >= v.weighings ? 'No weighings left' : left.length !== right.length ? `Weigh (${left.length} vs ${right.length}: make them equal)` : `Weigh ${left.length} vs ${right.length}`;
    $('log').innerHTML = log.map((w) => `<li>${w.l.map((c) => c + 1).join(' ')} <b>vs</b> ${w.r.map((c) => c + 1).join(' ')} → ${w.res === 'even' ? 'balance' : `${w.res} side heavier`}</li>`).join('') || '<li class="muted">No weighings yet.</li>';
    for (const id of ['ansHeavy', 'ansLight']) $(id).disabled = done;
    drawScale();
  }
  $('tray').addEventListener('click', (e) => {
    const b = e.target.closest('.coin');
    if (!b || done) return;
    const c = Number(b.dataset.c);
    (pan === 'left' ? left : right).push(c);
    if (angle) animateTo(0);
    render();
  });
  $('scale').addEventListener('click', (e) => {
    const g = e.target.closest('.pc');
    if (!g || done) return;
    const c = Number(g.dataset.c);
    left = left.filter((x) => x !== c); right = right.filter((x) => x !== c);
    if (angle) animateTo(0);
    render();
  });
  $('toLeft').onclick = () => { pan = 'left'; render(); };
  $('toRight').onclick = () => { pan = 'right'; render(); };
  $('clearBtn').onclick = () => { left = []; right = []; animateTo(0); render(); };
  $('weighBtn').onclick = () => {
    if ($('weighBtn').disabled) return;
    let res;
    if ($('tricky').checked) { res = C.trickyOutcome(hyps, left, right); hyps = C.consistent(hyps, left, right, res); secret = hyps[Math.floor(Math.random() * hyps.length)]; }
    else { res = C.outcome(secret, left, right); hyps = C.consistent(hyps, left, right, res); }
    log.push({ l: left.slice(), r: right.slice(), res });
    animateTo(res === 'left' ? -11 : res === 'right' ? 11 : 0);
    const leftN = v.weighings - log.length;
    say(`${res === 'even' ? 'The pans balance.' : `The ${res} pan goes down.`} ${leftN ? `${leftN} weighing${leftN > 1 ? 's' : ''} left.` : 'That was your last weighing. Name the fake.'}`);
    render();
  };
  $('tricky').onchange = fresh;
  $('track').onchange = () => { if ($('track').checked) helped = true; render(); };
  $('variant').onchange = fresh;
  $('newBtn').onclick = fresh;

  // ---------- answer ----------
  function answer(d) {
    if (done) return;
    const g = { c: Number($('ansCoin').value), d };
    const name = `coin ${g.c + 1}${v.heavyOnly ? '' : d > 0 ? ' (heavier)' : ' (lighter)'}`;
    const match = (h) => h.c === g.c && h.d === g.d;
    if (!hyps.some(match)) {
      if (log.length < v.weighings) return say(`Your weighings already rule out ${name}. Look at them again.`, 'warn');
      done = true;
      const s = hyps.length === 1 ? hyps[0] : secret;
      say(`Not quite: the fake was coin ${s.c + 1}${v.heavyOnly ? '' : s.d > 0 ? ', heavier' : ', lighter'}. Try new coins?`, 'warn');
      return render();
    }
    if (hyps.length > 1) {
      if (log.length < v.weighings) return say(`Not proven yet: ${hyps.length} possibilities are still open. Use another weighing.`, 'warn');
      done = true;
      const real = $('tricky').checked ? hyps.find((h) => !match(h)) : secret;
      if (match(real)) say(`Right, it's ${name}, but that was a lucky guess: ${hyps.length} possibilities were still open.`, 'warn');
      else say(`Unlucky: it was coin ${real.c + 1}${v.heavyOnly ? '' : real.d > 0 ? ', heavier' : ', lighter'}. Your weighings couldn't tell it apart from ${name}.`, 'warn');
      return render();
    }
    done = true;
    say(`Proven: it's ${name}, found in ${log.length} weighing${log.length > 1 ? 's' : ''}.${helped ? '' : ' Nicely done!'}`, 'win');
    render();
  }
  $('ansHeavy').onclick = () => answer(1);
  $('ansLight').onclick = () => answer(-1);

  // ---------- help ----------
  const HINTS = {
    twelve: [
      'A weighing has 3 outcomes (left, right, balance), so 3 weighings can tell apart at most 27 cases. There are 24 here (12 coins × heavier or lighter). Every weighing has to split what\'s left into three nearly equal groups.',
      'Start with 4 coins against 4.',
      'If they balance, all 8 are real. The fake is in the other 4, and you can use real coins to fill a pan.',
      'If they tip, mix things up for the second weighing: leave some coins where they are, move some to the other pan, take some off, and add a real coin. Each group then gives a different result.',
    ],
    nine: [
      'A weighing has 3 outcomes, so split the coins into three groups.',
      'Weigh 3 against 3. The heavier side has the fake. If they balance, it\'s one of the other 3.',
      'With 3 suspects left, weigh 1 against 1.',
    ],
    twentyseven: [
      'A weighing has 3 outcomes, so split the coins into three equal groups every time.',
      'Weigh 9 against 9. The heavier pan has the fake, or the 9 left off if they balance.',
      'Then 3 against 3, then 1 against 1.',
    ],
  };
  const SOL = {
    twelve: `<ol>
      <li><b>Weigh 1 2 3 4 against 5 6 7 8.</b></li>
      <li><b>If they balance:</b> the fake is 9, 10, 11 or 12. Weigh 9 10 11 against 1 2 3 (real coins).
        <ul><li>Balance: it's 12. Weigh 12 against 1 to see heavier or lighter.</li>
        <li>9 10 11 heavier: one of them is heavy. Weigh 9 against 10: the heavier one is fake, or 11 if they balance.</li>
        <li>9 10 11 lighter: same, but look for the lighter one.</li></ul></li>
      <li><b>If 1 2 3 4 is heavier:</b> either one of 1 to 4 is heavy, or one of 5 to 8 is light. Weigh 1 2 5 against 3 6 9.
        <ul><li>Balance: it's 4 (heavy), 7 or 8 (light). Weigh 7 against 8: the lighter is fake, or 4 is heavy if they balance.</li>
        <li>Left heavier: it's 1 or 2 (heavy) or 6 (light). Weigh 1 against 2: the heavier is fake, or 6 is light if they balance.</li>
        <li>Right heavier: it's 3 (heavy) or 5 (light). Weigh 3 against 9: if 3 is heavier it's the fake, otherwise 5 is light.</li></ul></li>
      <li><b>If 5 6 7 8 is heavier:</b> the same steps with the two groups' roles swapped.</li></ol>`,
    nine: `<ol><li><b>Weigh 1 2 3 against 4 5 6.</b> The heavier pan holds the fake. If they balance, it's 7, 8 or 9.</li>
      <li><b>Take the 3 suspects and weigh one against another.</b> The heavier is the fake. If they balance, it's the third.</li></ol>`,
    twentyseven: `<ol><li><b>Weigh 9 against 9.</b> Keep the heavier group, or the 9 left off if they balance.</li>
      <li><b>Weigh 3 against 3</b> from those 9, the same way.</li><li><b>Weigh 1 against 1</b> from the last 3.</li></ol>
      <p class="muted">Each weighing cuts the suspects to a third: 27, 9, 3, 1.</p>`,
  };
  $('hintBtn').onclick = () => {
    const key = $('variant').value, list = HINTS[key];
    if (hintsShown >= list.length) return toast('That\'s all the hints. Try the solution.');
    helped = true;
    $('hints').insertAdjacentHTML('beforeend', `<li>${esc(list[hintsShown++])}</li>`);
  };
  $('revealBtn').onclick = () => { helped = true; $('solText').innerHTML = SOL[$('variant').value]; sol.open(); };

  fresh();
})();
