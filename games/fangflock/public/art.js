'use strict';
// Fang & Flock art: hand-drawn SVG tiger and goat tokens, the hero scene and the emblem.
(() => {
  let uid = 0;
  const nextId = () => `ff${++uid}_`;

  const defs = (p) => `<defs>
    <radialGradient id="${p}tig" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#ffb347"/><stop offset=".6" stop-color="#e8791f"/><stop offset="1" stop-color="#a2470d"/></radialGradient>
    <radialGradient id="${p}goa" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#fffaf0"/><stop offset=".65" stop-color="#e9dfc8"/><stop offset="1" stop-color="#b9a98a"/></radialGradient>
    <radialGradient id="${p}earth" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#8c6a43"/><stop offset=".7" stop-color="#6c4f30"/><stop offset="1" stop-color="#4a3420"/></radialGradient>
    <filter id="${p}sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2.5" stdDeviation="2" flood-color="#000" flood-opacity=".45"/></filter>
  </defs>`;

  // Tiger seen from above: round head, ears, stripes, muzzle. Size s = diameter.
  function tiger(p, x, y, s, o = {}) {
    const k = s / 100;
    return `<g class="tok tiger ${o.cls || ''}" transform="translate(${x} ${y}) scale(${k})" filter="url(#${p}sh)">
      <circle cx="-30" cy="-34" r="15" fill="#c0601a" stroke="#3a1a05" stroke-width="3"/><circle cx="-30" cy="-34" r="7" fill="#f6d7b0"/>
      <circle cx="30" cy="-34" r="15" fill="#c0601a" stroke="#3a1a05" stroke-width="3"/><circle cx="30" cy="-34" r="7" fill="#f6d7b0"/>
      <circle r="46" fill="url(#${p}tig)" stroke="#3a1a05" stroke-width="3.5"/>
      <path d="M-8 -44 q8 12 0 22 M8 -44 q-8 12 0 22 M0 -46 v14" stroke="#24120a" stroke-width="5" fill="none" stroke-linecap="round"/>
      <path d="M-45 -6 q14 2 20 -8 M-44 8 q14 -2 22 4 M45 -6 q-14 2 -20 -8 M44 8 q-14 -2 -22 4" stroke="#24120a" stroke-width="5" fill="none" stroke-linecap="round"/>
      <ellipse cx="0" cy="18" rx="25" ry="19" fill="#fbf0dc"/>
      <path d="M-9 8 h18 l-9 9 z" fill="#2a120a"/><path d="M0 17 v6 M0 23 q-7 6 -13 1 M0 23 q7 6 13 1" stroke="#2a120a" stroke-width="3" fill="none" stroke-linecap="round"/>
      <ellipse cx="-17" cy="-10" rx="7" ry="6" fill="#f3d23a" stroke="#2a120a" stroke-width="2.5"/><ellipse cx="-17" cy="-10" rx="2" ry="5" fill="#111"/>
      <ellipse cx="17" cy="-10" rx="7" ry="6" fill="#f3d23a" stroke="#2a120a" stroke-width="2.5"/><ellipse cx="17" cy="-10" rx="2" ry="5" fill="#111"/>
    </g>`;
  }

  // Goat seen from the front: curled horns, floppy ears, long face.
  function goat(p, x, y, s, o = {}) {
    const k = s / 100;
    return `<g class="tok goat ${o.cls || ''}" transform="translate(${x} ${y}) scale(${k})" filter="url(#${p}sh)">
      <circle r="44" fill="url(#${p}goa)" stroke="#4c3d27" stroke-width="3.5"/>
      <path d="M-12 -24 q-10 -26 -30 -16 q-6 10 6 12" stroke="#6e5638" stroke-width="7" fill="none" stroke-linecap="round"/>
      <path d="M12 -24 q10 -26 30 -16 q6 10 -6 12" stroke="#6e5638" stroke-width="7" fill="none" stroke-linecap="round"/>
      <path d="M-20 -10 q-22 -2 -26 12 q14 4 24 -4 z" fill="#7a6142" stroke="#4c3d27" stroke-width="2.5"/>
      <path d="M20 -10 q22 -2 26 12 q-14 4 -24 -4 z" fill="#7a6142" stroke="#4c3d27" stroke-width="2.5"/>
      <path d="M-17 -18 q17 -10 34 0 l-5 38 q-12 10 -24 0 z" fill="#f7f0e0" stroke="#4c3d27" stroke-width="2.5"/>
      <circle cx="-9" cy="-4" r="3.5" fill="#2b2014"/><circle cx="9" cy="-4" r="3.5" fill="#2b2014"/>
      <ellipse cx="0" cy="16" rx="9" ry="6" fill="#d9a9a0"/><circle cx="-3.5" cy="16" r="1.6" fill="#5a3a30"/><circle cx="3.5" cy="16" r="1.6" fill="#5a3a30"/>
      <path d="M-5 26 q5 12 10 0" fill="#cbbd9f" stroke="#4c3d27" stroke-width="2"/>
    </g>`;
  }

  const mini = (kind, px = 26) => {
    const p = nextId();
    return `<svg class="mini" viewBox="0 0 100 100" width="${px}" height="${px}">${defs(p)}${kind === 'tiger' ? tiger(p, 50, 54, 82) : goat(p, 50, 54, 82)}</svg>`;
  };

  const emblem = (px = 26) => {
    const p = nextId();
    return `<svg viewBox="0 0 100 100" width="${px}" height="${px}">${defs(p)}${goat(p, 66, 64, 58)}${tiger(p, 38, 40, 66)}</svg>`;
  };

  // Hero: dusk over a hillside board, a tiger stalking a little herd.
  function scene() {
    const p = nextId();
    let grid = '';
    for (let i = 0; i < 5; i++) grid += `<path d="M${120 + i * 70} 60 V340 M120 ${60 + i * 70} H400" />`;
    grid += '<path d="M120 60 L400 340 M400 60 L120 340 M260 60 L120 200 L260 340 L400 200 Z"/>';
    const P = (c, r) => [120 + c * 70, 60 + r * 70];
    const goats = [[1, 2], [2, 2], [3, 1], [2, 3], [3, 3], [1, 4], [4, 2]].map(([c, r]) => goat(p, ...P(c, r), 46)).join('');
    const tigers = [[0, 0], [4, 0], [0, 4], [2, 1]].map(([c, r]) => tiger(p, ...P(c, r), 54)).join('');
    return `<svg viewBox="0 0 520 400" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">${defs(p)}
      <linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c1b2e"/><stop offset=".55" stop-color="#a1462a"/><stop offset="1" stop-color="#f0a23a"/></linearGradient>
      <rect width="520" height="400" fill="url(#${p}sky)"/>
      <circle cx="430" cy="70" r="34" fill="#ffe3a3" opacity=".9"/>
      <path d="M0 170 q90 -60 180 -10 t180 -20 t160 10 V400 H0z" fill="#3f2a1b" opacity=".85"/>
      <path d="M0 200 q120 -40 260 0 t260 -10 V400 H0z" fill="#2b1d12"/>
      <g transform="translate(0 20) skewX(-8) translate(30 0)"><rect x="100" y="40" width="320" height="320" rx="18" fill="url(#${p}earth)" stroke="#2b1a0d" stroke-width="5"/>
      <g stroke="#2d1d0f" stroke-width="5" fill="none" stroke-linecap="round" opacity=".8">${grid}</g>
      <g stroke="#c9a171" stroke-width="1.6" fill="none" opacity=".45" transform="translate(0 -2)">${grid}</g>
      ${goats}${tigers}</g>
    </svg>`;
  }

  window.FangArt = { nextId, defs, tiger, goat, mini, emblem, scene };
})();
