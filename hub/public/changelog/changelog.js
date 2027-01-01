(() => {
  const root = document.getElementById('releases');
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  // Dates are plain days, so format them in UTC to keep the same day everywhere.
  const day = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

  fetch('/api/changelog').then((r) => r.json()).then((releases) => {
    for (const r of releases) {
      const item = el('article', 'release');
      const when = el('p', 'when muted');
      when.append(el('span', 'chip', `v${r.version}`), ` ${day(r.date)}`);
      const list = el('ul');
      // Pull request numbers are for the changelog file, not for players.
      for (const c of r.changes) list.append(el('li', '', c.replace(/ \(#\d+\)$/, '')));
      item.append(when, el('h2', '', r.title), list);
      root.append(item);
    }
  }).catch(() => { root.append(el('p', 'muted', 'Could not load the release list. Try refreshing.')); });
})();
