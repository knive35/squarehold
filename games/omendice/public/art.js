'use strict';
// Omen Dice art: hand-made SVG dice, moon cards and the fortune-teller scene.
// Works in the browser (window.OmenArt) and in Node (to export cover.svg).
(function (root) {
  let uid = 0;
  const strip = (s) => s.replace(/<\/?svg[^>]*>/g, '');

  const PIPS = [null, [[.5, .5]], [[.27, .27], [.73, .73]], [[.27, .27], [.5, .5], [.73, .73]],
    [[.27, .27], [.73, .27], [.27, .73], [.73, .73]], [[.27, .27], [.73, .27], [.5, .5], [.27, .73], [.73, .73]],
    [[.27, .25], [.73, .25], [.27, .5], [.73, .5], [.27, .75], [.73, .75]]];

  const LOOK = {
    bone: { a: '#fffaf0', b: '#e9d9b8', edge: '#8a7350', pip: '#2a1e3d', one: '#9b2335' },
    ruby: { a: '#ff7a8a', b: '#a3122c', edge: '#5c0716', pip: '#fff4f0', one: '#fff4f0' },
    sapphire: { a: '#79b4ff', b: '#1d3f9e', edge: '#0d1f57', pip: '#f2f7ff', one: '#f2f7ff' },
  };

  // A die in a 40 x 40 box. v = null shows a veiled die (a glowing eye instead of pips).
  function die(v, kind = 'bone', o = {}) {
    const id = `d${uid++}`, L = LOOK[kind] || LOOK.bone;
    const glass = kind !== 'bone';
    let face;
    if (v == null) {
      face = `<path d="M9 20 Q20 9 31 20 Q20 31 9 20Z" fill="none" stroke="${L.pip}" stroke-width="2" opacity=".9"/><circle cx="20" cy="20" r="4.2" fill="${L.pip}" opacity=".9"/><circle cx="21.4" cy="18.6" r="1.3" fill="${L.b}"/>`;
    } else {
      face = PIPS[v].map(([x, y]) => `<circle cx="${(4 + x * 32).toFixed(1)}" cy="${(4 + y * 32).toFixed(1)}" r="${v === 1 ? 5 : 3.3}" fill="${v === 1 ? L.one : L.pip}"/>`).join('');
    }
    return `<svg viewBox="0 0 40 40" class="die ${kind}${o.cls ? ` ${o.cls}` : ''}"${o.size ? ` width="${o.size}" height="${o.size}"` : ''}><defs>
      <linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${L.a}"/><stop offset="1" stop-color="${L.b}"/></linearGradient></defs>
      <rect x="2" y="3.5" width="36" height="36" rx="8" fill="${L.edge}" opacity=".55"/>
      <rect x="2" y="1.5" width="36" height="36" rx="8" fill="url(#${id})" stroke="${L.edge}" stroke-width="1.3"/>
      ${glass ? '<path d="M7 8 Q14 4 22 5" stroke="#fff" stroke-width="2.2" stroke-linecap="round" fill="none" opacity=".55"/>' : '<path d="M7 7 Q12 4.5 18 5" stroke="#fff" stroke-width="1.6" stroke-linecap="round" fill="none" opacity=".7"/>'}
      ${face}</svg>`;
  }

  // The moon drawn for each card, centred at (cx, cy) with radius r.
  function moonShape(phase, cx, cy, r, id) {
    const lit = '#f7e7b4', dark = '#1a1638';
    const rim = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#e9c86a" stroke-width="1.2"/>`;
    const glow = `<circle cx="${cx}" cy="${cy}" r="${r * 1.45}" fill="url(#${id}g)"/>`;
    const craters = `<circle cx="${cx - r * .3}" cy="${cy - r * .25}" r="${r * .16}" fill="#e2cc8c"/><circle cx="${cx + r * .25}" cy="${cy + r * .3}" r="${r * .12}" fill="#e2cc8c"/><circle cx="${cx + r * .35}" cy="${cy - r * .35}" r="${r * .08}" fill="#e2cc8c"/>`;
    if (phase === 'new') return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${dark}"/>${rim}<circle cx="${cx - r * .3}" cy="${cy - r * .25}" r="${r * .16}" fill="#26214d"/>`;
    if (phase === 'full') return `${glow}<circle cx="${cx}" cy="${cy}" r="${r}" fill="${lit}"/>${craters}${rim}`;
    if (phase === 'half') return `${glow}<circle cx="${cx}" cy="${cy}" r="${r}" fill="${dark}"/><path d="M${cx} ${cy - r} A${r} ${r} 0 0 1 ${cx} ${cy + r}Z" fill="${lit}"/>${rim}`;
    // crescent
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${dark}"/><path d="M${cx} ${cy - r} A${r} ${r} 0 0 1 ${cx} ${cy + r} A${r * .55} ${r} 0 0 0 ${cx} ${cy - r}Z" fill="${lit}"/>${rim}`;
  }

  const MOON_TEXT = { new: ['New Moon', 'no points'], crescent: ['Crescent', 'under 7'], half: ['Half Moon', '7 to 10'], full: ['Full Moon', 'over 10'] };

  // A moon card in a 70 x 100 box. phase = null shows the back.
  function moonCard(phase, o = {}) {
    const id = `m${uid++}`;
    const defs = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2d2466"/><stop offset="1" stop-color="#140f33"/></linearGradient>
      <radialGradient id="${id}g"><stop offset=".55" stop-color="#f7e7b4" stop-opacity=".35"/><stop offset="1" stop-color="#f7e7b4" stop-opacity="0"/></radialGradient></defs>`;
    const frame = `<rect x="1" y="1" width="68" height="98" rx="7" fill="url(#${id})" stroke="#e9c86a" stroke-width="1.4"/><rect x="5" y="5" width="60" height="90" rx="5" fill="none" stroke="#e9c86a" stroke-width=".8" stroke-dasharray="2 2" opacity=".7"/>`;
    const stars = '<g fill="#f7e7b4"><circle cx="14" cy="14" r=".9"/><circle cx="56" cy="18" r="1.1"/><circle cx="50" cy="10" r=".7"/><circle cx="18" cy="60" r=".7"/><circle cx="58" cy="58" r=".9"/></g>';
    if (!phase) {
      return `<svg viewBox="0 0 70 100" class="mooncard back${o.cls ? ` ${o.cls}` : ''}">${defs}${frame}${stars}
        <circle cx="35" cy="50" r="18" fill="none" stroke="#e9c86a" stroke-width="1.2"/><circle cx="35" cy="50" r="11" fill="none" stroke="#e9c86a" stroke-width=".8"/>
        <path d="M35 26v-8M35 74v8M11 50h-6M59 50h6" stroke="#e9c86a" stroke-width="1"/>${moonShape('crescent', 35, 50, 7, id)}</svg>`;
    }
    const [name, sub] = MOON_TEXT[phase];
    return `<svg viewBox="0 0 70 100" class="mooncard${o.cls ? ` ${o.cls}` : ''}">${defs}${frame}${stars}
      ${moonShape(phase, 35, 40, 17, id)}
      <text x="35" y="76" text-anchor="middle" font-family="Cinzel, Georgia, serif" font-size="9.5" font-weight="700" fill="#f7e7b4">${name}</text>
      <text x="35" y="88" text-anchor="middle" font-family="Space Grotesk, sans-serif" font-size="8" fill="#c9bde8">${sub}</text></svg>`;
  }

  // Night sky, the striped tent, a velvet table with dice and moon cards.
  function scene() {
    const id = `s${uid++}`;
    const at = (svg, x, y, s, r = 0) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${strip(svg)}</g>`;
    const stars = [[24, 18], [70, 40], [120, 12], [160, 50], [210, 22], [262, 44], [300, 14], [366, 34], [44, 64], [384, 70], [140, 78]]
      .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${0.6 + (i % 3) * 0.35}"/>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice"><defs>
      <linearGradient id="${id}k" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b0a24"/><stop offset=".65" stop-color="#2b1f5c"/><stop offset="1" stop-color="#6b3a6e"/></linearGradient>
      <radialGradient id="${id}m"><stop offset=".5" stop-color="#f7e7b4" stop-opacity=".5"/><stop offset="1" stop-color="#f7e7b4" stop-opacity="0"/></radialGradient>
      <linearGradient id="${id}v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6d1f4a"/><stop offset="1" stop-color="#2e0c22"/></linearGradient>
      <radialGradient id="${id}l" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffd27a" stop-opacity=".55"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient></defs>
      <rect width="400" height="220" fill="url(#${id}k)"/>
      <g fill="#fff">${stars}</g>
      <circle cx="330" cy="46" r="40" fill="url(#${id}m)"/><circle cx="330" cy="46" r="21" fill="#f7e7b4"/><circle cx="321" cy="40" r="4" fill="#e2cc8c"/><circle cx="337" cy="54" r="3" fill="#e2cc8c"/>
      <path d="M0 132 L60 70 L120 132Z" fill="#3b1f4f"/><path d="M60 70 L72 132 L84 132Z M60 70 L96 132 L108 132Z M60 70 L48 132 L36 132Z M60 70 L24 132 L12 132Z" fill="#c8963e" opacity=".7"/>
      <path d="M60 70v-12" stroke="#c8963e" stroke-width="2"/><path d="M60 58l10 4-10 4Z" fill="#e0b84f"/>
      <circle cx="360" cy="118" r="34" fill="url(#${id}l)"/><path d="M360 96v8" stroke="#8a7350" stroke-width="1.5"/><rect x="353" y="104" width="14" height="18" rx="4" fill="#e0b84f" stroke="#8a7350"/><rect x="356" y="107" width="8" height="12" rx="2" fill="#fff3c4"/>
      <path d="M-10 150 Q200 118 410 150 V220 H-10Z" fill="url(#${id}v)"/>
      <path d="M-10 150 Q200 118 410 150" fill="none" stroke="#e9c86a" stroke-width="2" stroke-dasharray="6 5" opacity=".8"/>
      ${at(moonCard('full'), 258, 120, 0.62, 10)}${at(moonCard('new'), 230, 126, 0.62, -8)}${at(moonCard(null), 286, 128, 0.62, 22)}
      ${at(die(6), 118, 150, 1.05, -12)}${at(die(6), 156, 140, 1.05, 6)}${at(die(6), 140, 172, 1.05, 18)}
      ${at(die(null, 'ruby'), 78, 170, 0.85, -20)}${at(die(null, 'sapphire'), 196, 176, 0.85, 14)}
      ${at(die(3), 330, 176, 0.75, 30)}${at(die(1), 52, 196, 0.7, -6)}</svg>`;
  }

  // The emblem: three dice in a triangle under a crescent.
  function emblem(size = 26) {
    return `<svg viewBox="0 0 40 40" width="${size}" height="${size}">${moonShape('crescent', 20, 10, 7, 'x')}
      <g transform="translate(5 18) scale(.38)">${strip(die(3))}</g><g transform="translate(20 18) scale(.38)">${strip(die(5))}</g><g transform="translate(12.5 27) scale(.32)">${strip(die(null, 'ruby'))}</g></svg>`;
  }

  const api = { die, moonCard, scene, emblem, MOON_TEXT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OmenArt = api;
})(typeof window !== 'undefined' ? window : globalThis);
