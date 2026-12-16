'use strict';
// Shardcall art: hand-made SVG glass shards, coins, lenses and the glassworks scene.
// Works in the browser (window.ShardArt) and in Node (to export cover.svg).
(function (root) {
  let uid = 0;
  const strip = (s) => s.replace(/<\/?svg[^>]*>/g, '');

  const GLASS = {
    ember: { name: 'Ember', a: '#ff8a5c', b: '#c2261b', deep: '#6e0f0a' },
    amber: { name: 'Amber', a: '#ffe27a', b: '#e09a12', deep: '#7a4b05' },
    moss: { name: 'Moss', a: '#9be38a', b: '#2f9446', deep: '#11461f' },
    tide: { name: 'Tide', a: '#8fd3ff', b: '#1f6fc4', deep: '#0b2f63' },
    dusk: { name: 'Dusk', a: '#d2a6ff', b: '#7440c4', deep: '#341463' },
  };
  const RAINBOW = ['#ff5a4e', '#ffb340', '#ffe65c', '#5fd46b', '#45b4ff', '#8a6cff', '#e86cff'];

  // A jagged glass shard inside a 60 x 84 card.
  const SHARD = 'M30 10 L46 24 L50 52 L38 74 L20 70 L12 44 L16 22 Z';
  const CRACKS = 'M30 10 L28 40 L38 74 M28 40 L12 44 M28 40 L50 52 M28 40 L46 24';

  // A card face. color = one of GLASS, 'prism', or null for the back.
  function card(color, o = {}) {
    const id = `c${uid++}`;
    const cls = `shard ${color || 'back'}${o.cls ? ` ${o.cls}` : ''}`;
    const frame = `<rect x="1.5" y="1.5" width="57" height="81" rx="8" fill="url(#${id}f)" stroke="${o.glow ? '#ffe9b8' : '#d7a86e'}" stroke-width="${o.glow ? 3 : 1.6}"/>`;
    const defsFrame = `<linearGradient id="${id}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22343c"/><stop offset="1" stop-color="#101b20"/></linearGradient>`;
    if (!color) {
      const backFrame = `<rect x="2" y="2" width="56" height="80" rx="8" fill="url(#${id}f)" stroke="#d7a86e" stroke-width="3.5"/>`;
      const backDefs = `<linearGradient id="${id}f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3f7384"/><stop offset="1" stop-color="#1b3a45"/></linearGradient>`;
      return `<svg viewBox="0 0 60 84" class="${cls}"><defs>${backDefs}<radialGradient id="${id}l"><stop offset="0" stop-color="#bfe9ff" stop-opacity=".9"/><stop offset=".6" stop-color="#4fa3c9" stop-opacity=".35"/><stop offset="1" stop-color="#4fa3c9" stop-opacity="0"/></radialGradient></defs>${backFrame}
        <rect x="6" y="6" width="48" height="72" rx="5" fill="none" stroke="#d7a86e55" stroke-width="1"/>
        <path d="M30 14 L48 42 L30 70 L12 42 Z" fill="none" stroke="#d7a86e88" stroke-width="1.2"/>
        <circle cx="30" cy="42" r="13" fill="url(#${id}l)"/><circle cx="30" cy="42" r="8" fill="none" stroke="#d7a86e" stroke-width="2"/>
        <path d="M26 38 Q29 36 32 37" stroke="#fff" stroke-width="1.4" fill="none" stroke-linecap="round" opacity=".8"/></svg>`;
    }
    let fill, defs = defsFrame, label;
    if (color === 'prism') {
      defs += `<linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1">${RAINBOW.map((c, i) => `<stop offset="${(i / (RAINBOW.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
      fill = `url(#${id}g)`; label = 'Prism';
    } else {
      const g = GLASS[color];
      defs += `<linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${g.a}"/><stop offset=".7" stop-color="${g.b}"/><stop offset="1" stop-color="${g.deep}"/></linearGradient>`;
      fill = `url(#${id}g)`; label = g.name;
    }
    return `<svg viewBox="0 0 60 84" class="${cls}"><defs>${defs}</defs>${frame}
      <path d="${SHARD}" fill="${fill}" stroke="#1a1208" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="${CRACKS}" fill="none" stroke="#1a1208" stroke-width="1.3" opacity=".55"/>
      <path d="M22 24 L30 15 L40 23" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" opacity=".6"/>
      ${color === 'prism' ? '<path d="M30 30 l2.4 6 6 2.4 -6 2.4 -2.4 6 -2.4 -6 -6 -2.4 6 -2.4Z" fill="#fff" opacity=".9"/>' : ''}
      ${o.label === false ? '' : `<text x="30" y="80" text-anchor="middle" font-family="Space Grotesk, sans-serif" font-size="7.5" font-weight="700" fill="#f3e2c4" letter-spacing=".5">${label.toUpperCase()}</text>`}</svg>`;
  }

  // A small round swatch for a colour (used in claims and buttons).
  function gem(color, size = 22) {
    const id = `g${uid++}`;
    const fill = color === 'prism' ? `url(#${id})` : `url(#${id})`;
    const stops = color === 'prism'
      ? RAINBOW.map((c, i) => `<stop offset="${(i / (RAINBOW.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join('')
      : `<stop offset="0" stop-color="${GLASS[color].a}"/><stop offset="1" stop-color="${GLASS[color].b}"/>`;
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="gem"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">${stops}</linearGradient></defs>
      <path d="M12 2 L21 9 L17 22 L7 22 L3 9 Z" fill="${fill}" stroke="#1a1208" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M3 9 L21 9 M12 2 L8 9 L12 22 L16 9 Z" fill="none" stroke="#1a1208" stroke-width=".8" opacity=".5"/>
      <path d="M7 6 L11 3.5" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".7"/></svg>`;
  }

  function coin(size = 18) {
    const id = `k${uid++}`;
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="coin"><defs><radialGradient id="${id}" cx=".35" cy=".3"><stop offset="0" stop-color="#ffe9a8"/><stop offset=".6" stop-color="#d99a3b"/><stop offset="1" stop-color="#8a5a1c"/></radialGradient></defs>
      <circle cx="12" cy="12" r="10.5" fill="url(#${id})" stroke="#5c3a10" stroke-width="1.2"/><circle cx="12" cy="12" r="7" fill="none" stroke="#7a4e16" stroke-width="1"/>
      <path d="M12 7 L15 12 L12 17 L9 12 Z" fill="#7a4e16" opacity=".8"/></svg>`;
  }

  function lens(size = 18) {
    const id = `l${uid++}`;
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="lens"><defs><radialGradient id="${id}" cx=".4" cy=".35"><stop offset="0" stop-color="#e8fbff"/><stop offset=".55" stop-color="#7cc7e8"/><stop offset="1" stop-color="#2a6f93"/></radialGradient></defs>
      <circle cx="12" cy="12" r="10" fill="url(#${id})" stroke="#c98c4f" stroke-width="2.4"/><path d="M7.5 9 Q9.5 6.5 12.5 6.8" stroke="#fff" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>`;
  }

  const at = (svg, x, y, s, r = 0) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${strip(svg)}</g>`;

  // The glassworks at dusk: a rose window, a glowing kiln and shards fanned on the bench.
  function scene() {
    const id = `s${uid++}`;
    const panes = [];
    const cols = ['#c2261b', '#e09a12', '#2f9446', '#1f6fc4', '#7440c4', '#c2261b', '#e09a12', '#2f9446', '#1f6fc4', '#7440c4', '#e86cff', '#45b4ff'];
    for (let i = 0; i < 12; i++) {
      const a0 = (i / 12) * Math.PI * 2, a1 = ((i + 1) / 12) * Math.PI * 2;
      const p = (r, a) => `${(200 + r * Math.cos(a)).toFixed(1)} ${(96 + r * Math.sin(a)).toFixed(1)}`;
      panes.push(`<path d="M${p(18, a0)} L${p(64, a0)} A64 64 0 0 1 ${p(64, a1)} L${p(18, a1)} A18 18 0 0 0 ${p(18, a0)}Z" fill="${cols[i]}" opacity=".85"/>`);
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice"><defs>
      <linearGradient id="${id}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16262d"/><stop offset="1" stop-color="#0b1418"/></linearGradient>
      <radialGradient id="${id}r"><stop offset=".2" stop-color="#fff3d6" stop-opacity=".55"/><stop offset="1" stop-color="#fff3d6" stop-opacity="0"/></radialGradient>
      <radialGradient id="${id}k" cx=".5" cy=".6"><stop offset="0" stop-color="#ffd27a"/><stop offset=".5" stop-color="#ff7a2e"/><stop offset="1" stop-color="#7a1d08"/></radialGradient>
      <linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a3a22"/><stop offset="1" stop-color="#2a1a0e"/></linearGradient></defs>
      <rect width="400" height="220" fill="url(#${id}w)"/>
      <g stroke="#ffffff08">${[...Array(9)].map((_, i) => `<path d="M0 ${i * 26} H400"/>`).join('')}</g>
      <circle cx="200" cy="96" r="96" fill="url(#${id}r)"/>
      ${panes.join('')}
      <circle cx="200" cy="96" r="18" fill="#fff3d6" opacity=".9"/><circle cx="200" cy="96" r="64" fill="none" stroke="#1a1208" stroke-width="4"/>
      <g stroke="#1a1208" stroke-width="2.5">${[...Array(12)].map((_, i) => { const a = (i / 12) * Math.PI * 2; return `<path d="M${(200 + 18 * Math.cos(a)).toFixed(1)} ${(96 + 18 * Math.sin(a)).toFixed(1)} L${(200 + 64 * Math.cos(a)).toFixed(1)} ${(96 + 64 * Math.sin(a)).toFixed(1)}"/>`; }).join('')}</g>
      <circle cx="200" cy="96" r="18" fill="none" stroke="#1a1208" stroke-width="3"/>
      <path d="M22 150 V100 Q22 70 52 70 Q82 70 82 100 V150Z" fill="#2a1f1a" stroke="#6b4a2e" stroke-width="3"/>
      <path d="M36 150 V108 Q36 88 52 88 Q68 88 68 108 V150Z" fill="url(#${id}k)"/>
      <circle cx="52" cy="122" r="34" fill="#ff9a3c" opacity=".14"/>
      <path d="M326 150 V92" stroke="#6b4a2e" stroke-width="3"/><circle cx="326" cy="84" r="10" fill="none" stroke="#c98c4f" stroke-width="3"/><circle cx="326" cy="84" r="7" fill="#7cc7e8" opacity=".7"/>
      <path d="M-10 150 H410 V220 H-10Z" fill="url(#${id}b)"/><path d="M-10 150 H410" stroke="#c98c4f" stroke-width="2"/>
      ${at(card('ember', { label: false }), 96, 120, 0.85, -22)}${at(card('tide', { label: false }), 134, 110, 0.85, -8)}${at(card('prism', { label: false }), 176, 106, 0.95, 4)}
      ${at(card('moss', { label: false }), 222, 112, 0.85, 16)}${at(card(null), 262, 124, 0.85, 28)}
      ${at(coin(), 300, 182, 1.2)}${at(coin(), 316, 176, 1.2)}${at(coin(), 308, 192, 1.2)}${at(lens(), 342, 184, 1.3)}${at(lens(), 70, 184, 1.2)}</svg>`;
  }

  // The emblem: a prism shard in a lead frame.
  function emblem(size = 26) {
    const id = `e${uid++}`;
    return `<svg viewBox="0 0 40 40" width="${size}" height="${size}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">${RAINBOW.map((c, i) => `<stop offset="${(i / (RAINBOW.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join('')}</linearGradient></defs>
      <path d="M20 3 L33 13 L35 29 L24 38 L11 35 L5 20 L9 9 Z" fill="url(#${id})" stroke="#1a1208" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M20 3 L19 21 L24 38 M19 21 L5 20 M19 21 L35 29 M19 21 L33 13" fill="none" stroke="#1a1208" stroke-width="1.4" opacity=".6"/>
      <path d="M12 12 L19 6" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".75"/></svg>`;
  }

  const api = { card, gem, coin, lens, scene, emblem, GLASS, RAINBOW };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ShardArt = api;
})(typeof window !== 'undefined' ? window : globalThis);
