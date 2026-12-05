(() => {
  const $ = (id) => document.getElementById(id);
  let games = [];
  let activeTag = 'All';

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function card(g) {
    const cover = g.cover
      ? `<img src="${esc(g.cover)}" alt="" loading="lazy">`
      : `<span class="initial">${esc(g.title[0] || '?')}</span>`;
    const meta = [g.players && `${esc(g.players)} players`, g.minutes && `${esc(g.minutes)} min`].filter(Boolean).join(' · ');
    const body = `
      <div class="cover" style="--c:${esc(g.color)}">${cover}${g.comingSoon ? '<span class="badge">Coming soon</span>' : ''}</div>
      <div class="info">
        <h2>${esc(g.title)}</h2>
        <p class="tagline">${esc(g.tagline)}</p>
        <p class="desc muted">${esc(g.description)}</p>
        <p class="meta muted">${meta}</p>
        <div class="chips">${g.tags.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>
        <span class="play">${g.comingSoon ? 'Not playable yet' : 'Play now →'}</span>
      </div>`;
    return g.comingSoon
      ? `<article class="card soon">${body}</article>`
      : `<a class="card" href="${esc(g.url)}">${body}</a>`;
  }

  function placeholder() {
    return `<div class="card ghost"><div class="ghost-inner"><span class="plus">+</span><p>More games coming soon</p></div></div>`;
  }

  function render() {
    const q = $('search').value.trim().toLowerCase();
    const shown = games.filter((g) =>
      (activeTag === 'All' || g.tags.includes(activeTag)) &&
      (!q || [g.title, g.tagline, g.description, ...g.tags].join(' ').toLowerCase().includes(q)));
    $('grid').innerHTML = shown.map(card).join('') + (!q && activeTag === 'All' ? placeholder() : '');
    $('empty').classList.toggle('hidden', shown.length > 0 || (!q && activeTag === 'All'));
  }

  function renderTags() {
    const tags = ['All', ...new Set(games.flatMap((g) => g.tags))];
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
    const playable = games.filter((g) => !g.comingSoon).length;
    $('count').textContent = `${playable} game${playable === 1 ? '' : 's'}`;
    renderTags(); render();
  }).catch(() => { $('grid').innerHTML = '<p class="muted">Could not load the games list. Try refreshing.</p>'; });
})();
