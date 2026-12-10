(() => {
  // Old links to the puzzles section now go to the puzzles page.
  const toPuzzles = () => { if (location.pathname === '/' && location.hash === '#puzzles') { location.replace('/puzzles/'); return true; } return false; };
  if (toPuzzles()) return;
  window.addEventListener('hashchange', toPuzzles);
  const $ = (id) => document.getElementById(id);
  let games = [];
  let activeTag = 'All';

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function card(g) {
    const cover = g.cover
      ? `<img src="${esc(g.cover)}" alt="" loading="lazy">`
      : `<span class="initial">${esc(g.title[0] || '?')}</span>`;
    const meta = [g.players && (g.kind === 'puzzle' ? esc(g.players) : `${esc(g.players)} players`), g.minutes && `${esc(g.minutes)} min`].filter(Boolean).join(' · ');
    const body = `
      <div class="cover" style="--c:${esc(g.color)}">${cover}${g.comingSoon ? '<span class="badge">Coming soon</span>' : ''}</div>
      <div class="info">
        <h2>${esc(g.title)}</h2>
        <p class="tagline">${esc(g.tagline)}</p>
        <p class="desc muted">${esc(g.description)}</p>
        <p class="meta muted">${meta}</p>
        <div class="chips">${g.tags.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>
        <span class="play">${g.comingSoon ? 'Not playable yet' : g.play || (g.kind === 'puzzle' ? 'Solve it →' : 'Play now →')}</span>
      </div>`;
    return g.comingSoon
      ? `<article class="card soon">${body}</article>`
      : `<a class="card" href="${esc(g.url)}">${body}</a>`;
  }

  function placeholder() {
    return `<div class="card ghost"><div class="ghost-inner"><span class="plus">+</span><p>More games coming soon</p></div></div>`;
  }

  // The gallery shows one "Puzzles" card that opens /puzzles/, where every puzzle is listed.
  const page = document.body.dataset.page || 'gallery';
  const matches = (g, q) => (activeTag === 'All' || g.tags.includes(activeTag)) &&
    (!q || [g.title, g.tagline, g.description, ...g.tags].join(' ').toLowerCase().includes(q));
  function puzzleCard(list, hits) {
    const names = list.map((g) => g.title);
    return card({
      title: 'Puzzles', url: '/puzzles/', cover: '/puzzles/cover.svg', color: '#b5532a', kind: 'puzzle',
      tagline: `${list.length} brain teasers to solve on your own.`,
      description: hits && hits.length < list.length ? `Matches: ${hits.map((g) => g.title).join(', ')}.` : `${names.join(', ')}. Hints and best solutions included.`,
      players: 'Solo', minutes: '', tags: ['Puzzle'], play: 'Open puzzles →',
    });
  }
  function render() {
    const q = $('search').value.trim().toLowerCase();
    const all = !q && activeTag === 'All';
    if (page === 'puzzles') {
      const shown = puzzles().filter((g) => matches(g, q));
      $('grid').innerHTML = shown.map(card).join('');
      $('empty').classList.toggle('hidden', shown.length > 0);
      return;
    }
    const multi = games.filter((g) => g.kind !== 'puzzle' && matches(g, q));
    const pz = puzzles(), hits = pz.filter((g) => matches(g, q)) ;
    const showPz = pz.length && (all || hits.length || (activeTag === 'Puzzle' && !q));
    $('grid').innerHTML = multi.map(card).join('') + (showPz ? puzzleCard(pz, all ? null : hits) : '') + (all ? placeholder() : '');
    $('empty').classList.toggle('hidden', multi.length > 0 || showPz || all);
  }
  const puzzles = () => games.filter((g) => g.kind === 'puzzle');

  function renderTags() {
    const pool = page === 'puzzles' ? puzzles() : games.filter((g) => g.kind !== 'puzzle').concat(puzzles().length ? [{ tags: ['Puzzle'] }] : []);
    const tags = ['All', ...new Set(pool.flatMap((g) => g.tags))];
    $('tags').innerHTML = tags.map((t) =>
      `<button class="tag${t === activeTag ? ' on' : ''}" aria-pressed="${t === activeTag}" data-tag="${esc(t)}">${esc(t)}</button>`).join('');
  }

  $('tags').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tag]');
    if (!b) return;
    activeTag = b.dataset.tag;
    renderTags(); render();
  });
  $('search').addEventListener('input', render);

  fetch('/api/games').then((r) => r.json()).then((list) => {
    games = list;
    const n = puzzles().filter((g) => !g.comingSoon).length;
    if ($('countPuzzles')) $('countPuzzles').textContent = n;
    renderTags(); render();
  }).catch(() => { $('grid').innerHTML = '<p class="muted">Could not load the games list. Try refreshing.</p>'; });
})();
