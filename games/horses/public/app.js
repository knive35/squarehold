'use strict';
(() => {
  const { $, esc, toast, dialog, sleep } = PZ;
  const H = HORSES;
  const rules = dialog('rules', 'rulesBtn');
  const sol = dialog('solution');
  let rank, races, picks, revealed, solved, busy, hintsShown;

  const color = (h) => `hsl(${Math.round((h * 137.508) % 360)} 58% 40%)`;
  const coat = (h) => ['#6b3e1f', '#3b2416', '#8a5a2b', '#a0703d', '#2b2b2b', '#c9b18f'][h % 6];
  // Side-view galloping horse in a 64 x 40 box, facing right.
  const HORSE = 'M6,22 C10,16 16,14 24,15 L40,14 C44,10 48,6 52,4 L56,2 L57,6 L62,10 L60,13 L55,12 C53,16 50,19 46,20 L46,26 L52,34 L49,36 L42,28 L30,28 L22,36 L19,34 L24,26 C18,26 12,24 8,26 L2,30 L4,24 Z';
  const horseSvg = (h) => `<path d="${HORSE}" fill="${coat(h)}"/><path d="M52,4 C50,8 47,11 44,13 L42,12 C45,9 48,6 52,4 Z" fill="#1a120b" opacity=".7"/><rect x="26" y="15" width="14" height="10" rx="2" fill="${color(h)}" stroke="#fff" stroke-width="1"/><text x="33" y="20.5" font-size="7.5" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="central">${h + 1}</text><circle cx="55" cy="7" r="1" fill="#fff"/>`;
  const tag = (h) => `<span class="h" style="background:${color(h)}">${h + 1}</span>`;

  function reset(keepField) {
    if (!keepField) rank = H.newField();
    races = []; picks = []; revealed = false; solved = false; busy = false; hintsShown = 0;
    $('hints').innerHTML = '';
    for (let i = 0; i < 3; i++) $(`a${i}`).value = '';
    drawTrack([], null);
    render();
    say('Pick up to 5 horses and race them.');
  }
  function say(msg, kind = '') { $('banner').textContent = msg; $('banner').className = `banner ${kind}`; }

  // ---------- track ----------
  function drawTrack(ids, order) {
    let h = `<defs><pattern id="chk" width="2" height="2" patternUnits="userSpaceOnUse"><rect width="2" height="2" fill="#fff"/><rect width="1" height="1" fill="#222"/><rect x="1" y="1" width="1" height="1" fill="#222"/></pattern>
      <linearGradient id="dirt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c99560"/><stop offset="1" stop-color="#b07c48"/></linearGradient></defs>
      <rect width="100" height="58" fill="#4f8a3c"/><rect y="0" width="100" height="3" fill="#3f7430"/><rect y="55" width="100" height="3" fill="#3f7430"/>
      <rect x="0" y="3.5" width="100" height="51" fill="url(#dirt)"/>`;
    for (let l = 0; l <= 5; l++) h += `<line x1="0" x2="100" y1="${3.5 + l * 10.2}" y2="${3.5 + l * 10.2}" stroke="#fff" stroke-width=".35" opacity=".8"/>`;
    h += `<rect x="88" y="3.5" width="2" height="51" fill="url(#chk)"/><rect x="5" y="3.5" width=".8" height="51" fill="#fff" opacity=".6"/>`;
    for (let l = 0; l < 5; l++) h += `<text x="2.5" y="${8.6 + l * 10.2}" class="lbl" fill="#fff" opacity=".8">${l + 1}</text>`;
    ids.forEach((id, l) => {
      const y = 4.4 + l * 10.2;
      h += `<g transform="translate(0 ${y})"><g class="runner" data-h="${id}" style="transform: translateX(0px)"><g transform="translate(6 .4) scale(.21)">${horseSvg(id)}</g></g></g>`;
      if (order) {
        const p = order.indexOf(id);
        h += `<g class="placebox hidden" data-p="${p}"><rect x="91" y="${y + 1.6}" width="8" height="5.6" rx="1.2" fill="${['#d4a017', '#9aa3ad', '#b0703a', '#555', '#555'][p]}"/><text x="95" y="${y + 4.4}" class="lbl">${['1st', '2nd', '3rd', '4th', '5th'][p]}</text></g>`;
      }
    });
    if (!ids.length) h += `<text x="50" y="30" class="lbl" font-size="4">Pick horses below, then press Race!</text>`;
    $('track').innerHTML = h;
  }
  async function runRace(ids, fast) {
    const order = H.race(rank, ids);
    drawTrack(ids, order);
    await sleep(60);
    const base = fast ? 0.9 : 2.1, step = fast ? 0.18 : 0.38;
    let longest = 0;
    for (const el of $('track').querySelectorAll('.runner')) {
      const p = order.indexOf(Number(el.dataset.h));
      const d = base + p * step + Math.random() * step * 0.4;
      longest = Math.max(longest, d);
      el.style.transitionDuration = `${d}s`;
      el.style.transform = 'translateX(70px)';
    }
    for (let p = 0; p < order.length; p++) {
      await sleep(((base + p * step) * 1000) | 0);
      $('track').querySelector(`.placebox[data-p="${p}"]`)?.classList.remove('hidden');
    }
    races.push(order);
    return order;
  }

  // ---------- stable ----------
  function render() {
    const cand = new Set(H.candidates(races));
    const grey = $('greyOut').checked;
    const raced = new Map();
    races.forEach((r, i) => r.forEach((h) => raced.set(h, (raced.get(h) || 0) + 1)));
    $('stable').innerHTML = [...Array(H.N).keys()].map((h) => `<button class="horse${picks.includes(h) ? ' on' : ''}${grey && !cand.has(h) ? ' out' : ''}" data-h="${h}" aria-pressed="${picks.includes(h)}"><svg viewBox="0 0 64 40" aria-hidden="true">${horseSvg(h)}</svg><span class="num">${h + 1}</span>${raced.get(h) ? `<span class="note">×${raced.get(h)}</span>` : ''}</button>`).join('');
    $('pickTxt').textContent = `${picks.length} of 5 picked`;
    $('raceBtn').disabled = busy || picks.length < 2;
    $('raceBtn').textContent = picks.length < 2 ? 'Pick at least 2 horses' : `Race these ${picks.length}!`;
    $('raceCount').textContent = races.length;
    $('log').innerHTML = races.map((r) => `<li>${r.map(tag).join(' › ')}</li>`).join('') || '<li class="muted">No races yet.</li>';
    const opts = '<option value="">—</option>' + [...Array(H.N).keys()].map((h) => `<option value="${h}">No. ${h + 1}</option>`).join('');
    for (let i = 0; i < 3; i++) { const s = $(`a${i}`), v = s.value; s.innerHTML = opts; s.value = v; }
    for (const id of ['clearBtn', 'submitBtn', 'hintBtn', 'revealBtn', 'newBtn']) $(id).disabled = busy;
  }
  $('stable').addEventListener('click', (e) => {
    const b = e.target.closest('.horse');
    if (!b || busy) return;
    const h = Number(b.dataset.h);
    if (picks.includes(h)) picks = picks.filter((x) => x !== h);
    else if (picks.length >= H.LANES) return toast('Only 5 lanes: unpick a horse first');
    else picks.push(h);
    render();
  });
  $('clearBtn').onclick = () => { picks = []; render(); };
  $('raceBtn').onclick = async () => {
    if (picks.length < 2 || busy) return;
    busy = true; render();
    say(`Race ${races.length + 1}: they're off!`);
    const order = await runRace(picks, false);
    picks = []; busy = false;
    say(`Race ${races.length}: horse ${order[0] + 1} wins. ${H.proven(races) ? 'Your races now prove the top 3. Enter your answer.' : 'Pick the next race.'}`);
    render();
  };
  $('greyOut').onchange = render;

  // ---------- answer ----------
  $('submitBtn').onclick = () => {
    const ans = [0, 1, 2].map((i) => $(`a${i}`).value);
    if (ans.some((v) => v === '')) return toast('Pick a horse for 1st, 2nd and 3rd');
    const a = ans.map(Number);
    if (new Set(a).size < 3) return toast('Pick three different horses');
    const p = H.proven(races);
    if (!p) {
      const left = H.candidates(races).length;
      return say(`Not proven yet: your races still allow another top 3 (${left} horses could still be top 3). Keep racing.`, 'warn');
    }
    if (p.join() !== a.join()) return say('Your races show a different order. Look at the results again.', 'warn');
    solved = true;
    const n = races.length;
    if (revealed) say(`That's it: ${a.map((h) => h + 1).join(', ')}. Try a fresh set of horses on your own next.`, 'win');
    else if (n <= H.BEST) say(`Solved in ${n} races. That's the best possible!`, 'win');
    else say(`Solved in ${n} races. The best possible is 7. Can you do it in fewer?`, 'win');
  };

  // ---------- hints and solution ----------
  const HINTS = [
    'Every horse has to race at least once, or it could secretly be the fastest. Five races of five cover all 25.',
    'After five heats, race the five heat winners together. The winner of that race is the fastest horse overall.',
    'A horse with 3 or more horses known to be faster than it can\'t be top 3. Tick the grey-out box to see which horses are still in the running.',
    'After those 6 races only 5 horses can still be 2nd or 3rd. Race exactly those 5.',
  ];
  $('hintBtn').onclick = () => {
    if (hintsShown >= HINTS.length) return toast('That\'s all the hints. Try the full solution.');
    $('hints').insertAdjacentHTML('beforeend', `<li>${esc(HINTS[hintsShown++])}</li>`);
  };
  $('revealBtn').onclick = sol.open;
  $('autoBtn').onclick = async () => {
    sol.close();
    revealed = true; races = []; picks = []; busy = true; render();
    let r;
    while ((r = H.nextOptimalRace(races))) {
      say(`Solution, race ${races.length + 1} of 7`);
      picks = r; render();
      await sleep(500);
      await runRace(r, true);
      picks = []; render();
      await sleep(600);
    }
    const p = H.proven(races);
    p.forEach((h, i) => { $(`a${i}`).value = String(h); });
    busy = false;
    say(`Done in 7 races: the top 3 are horses ${p.map((h) => h + 1).join(', ')}. Press "New horses" to try it yourself.`, 'win');
    render();
  };
  $('newBtn').onclick = () => reset(false);

  reset(false);
})();
