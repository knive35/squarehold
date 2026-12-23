'use strict';
// Vaultword art: the four shapes, the deposit-box cards, the vault scene and the emblem. All SVG.
(function (root) {
  const INK = { pink: '#d12f73', green: '#1c8a4c', blue: '#2563cf', amber: '#c27800' };
  const SHAPE = {
    circle: '<circle cx="50" cy="50" r="42"/>',
    star: '<path d="M50 1 L64.5 32 L98 36.500 L73.500 60 L80 94 L50 77.500 L20 94 L26.500 60 L2 36.500 L35.500 32 Z" stroke-linejoin="round"/>',
    triangle: '<path d="M50 4 L98 92 L2 92 Z" stroke-linejoin="round"/>',
    square: '<rect x="10" y="10" width="80" height="80" rx="6"/>',
  };
  const NUM_Y = { circle: 51, star: 56, triangle: 68, square: 51 };

  // A coloured shape with an optional number inside it.
  function token(shape, color, n) {
    const num = n == null ? '' : `<text x="50" y="${NUM_Y[shape]}" class="num" text-anchor="middle" dominant-baseline="central" font-size="${shape === 'triangle' ? 36 : shape === 'star' ? 36 : 44}" fill="#fff" stroke="none">${n}</text>`;
    return `<svg viewBox="0 0 100 100" aria-hidden="true"><g fill="${INK[color]}" stroke="${INK[color]}" stroke-width="3">${SHAPE[shape]}</g>${num}</svg>`;
  }

  let uid = 0;
  const polar = (cx, cy, r, deg) => [cx + r * Math.cos((deg * Math.PI) / 180), cy + r * Math.sin((deg * Math.PI) / 180)].map((v) => v.toFixed(1));

  // The round vault door, with four letters on its tumblers.
  function door(cx, cy, r, word) {
    const id = `vd${uid++}`;
    const bolts = [...Array(12)].map((_, k) => { const [x, y] = polar(cx, cy, r * 0.88, k * 30 + 15); return `<circle cx="${x}" cy="${y}" r="${r * 0.045}" fill="#e9c878" stroke="#6d4a12" stroke-width=".8"/>`; }).join('');
    const spokes = [...Array(8)].map((_, k) => { const [x, y] = polar(cx, cy, r * 0.66, k * 45); const [a, b] = polar(cx, cy, r * 0.5, k * 45); return `<path d="M${a} ${b} L${x} ${y}" stroke="#b98728" stroke-width="${r * 0.06}" stroke-linecap="round"/>`; }).join('');
    const w = r * 0.27;
    const cells = [...word].map((ch, k) => {
      const x = cx - w * 2 + k * w;
      return `<rect x="${(x + 1).toFixed(1)}" y="${(cy - w * 0.72).toFixed(1)}" width="${(w - 2).toFixed(1)}" height="${(w * 1.44).toFixed(1)}" rx="2.500" fill="#fdf8ea" stroke="#6d4a12"/><text x="${(x + w / 2).toFixed(1)}" y="${cy + 1}" text-anchor="middle" dominant-baseline="central" font-family="'Big Shoulders Display', Impact, sans-serif" font-weight="800" font-size="${(w * 1.05).toFixed(1)}" fill="#1d2a36">${ch}</text>`;
    }).join('');
    return `<defs><radialGradient id="${id}a" cx=".38" cy=".3" r=".9"><stop offset="0" stop-color="#dfe8ee"/><stop offset=".55" stop-color="#8fa3b2"/><stop offset="1" stop-color="#4b5f6e"/></radialGradient>
      <linearGradient id="${id}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4dc98"/><stop offset=".5" stop-color="#c48f2c"/><stop offset="1" stop-color="#7d5615"/></linearGradient></defs>
      <circle cx="${cx + 4}" cy="${cy + 6}" r="${r}" fill="#0e1820" opacity=".35"/>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id}a)" stroke="#2c3b47" stroke-width="2"/>${bolts}
      <circle cx="${cx}" cy="${cy}" r="${r * 0.76}" fill="none" stroke="url(#${id}b)" stroke-width="${r * 0.05}"/>${spokes}
      <circle cx="${cx}" cy="${cy}" r="${r * 0.56}" fill="#23323e" stroke="url(#${id}b)" stroke-width="${r * 0.05}"/>${cells}`;
  }

  function scene() {
    const id = `vs${uid++}`;
    let boxes = '';
    const kinds = Object.keys(SHAPE), cols = Object.keys(INK);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 8; x++) {
        const px = 4 + x * 49.5, py = 4 + y * 53, k = (x * 5 + y * 3) % 4, c = (x * 3 + y * 7) % 4;
        boxes += `<rect x="${px}" y="${py}" width="45" height="48" rx="4" fill="url(#${id}p)" stroke="#2f3f4c"/><g transform="translate(${px + 13.5} ${py + 17}) scale(.2)" fill="${INK[cols[c]]}">${SHAPE[kinds[k]]}</g><text x="${px + 6}" y="${py + 13}" font-family="'Big Shoulders Display', Impact, sans-serif" font-weight="800" font-size="12" fill="#1d2a36">${String.fromCharCode(65 + ((y * 8 + x) % 26))}</text>`;
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice"><defs>
      <linearGradient id="${id}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8eef2"/><stop offset="1" stop-color="#b9c7d1"/></linearGradient>
      <radialGradient id="${id}g"><stop offset=".45" stop-color="#1b2833" stop-opacity=".75"/><stop offset="1" stop-color="#1b2833" stop-opacity="0"/></radialGradient></defs>
      <rect width="400" height="220" fill="#3b4f60"/>${boxes}
      <circle cx="200" cy="110" r="160" fill="url(#${id}g)"/>${door(200, 110, 96, 'CODE')}</svg>`;
  }

  function emblem(px) {
    return `<svg viewBox="0 0 40 40" width="${px}" height="${px}" aria-hidden="true"><circle cx="20" cy="20" r="18" fill="#8fa3b2" stroke="#23323e" stroke-width="2.500"/><circle cx="20" cy="20" r="11" fill="#23323e" stroke="#d6a23c" stroke-width="2.500"/><path d="M20 5 V11 M20 29 V35 M5 20 H11 M29 20 H35" stroke="#d6a23c" stroke-width="3" stroke-linecap="round"/><circle cx="20" cy="18" r="3" fill="#fdf8ea"/><path d="M18.500 19 h3 l1 6 h-5 Z" fill="#fdf8ea"/></svg>`;
  }

  const api = { token, scene, emblem, INK };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VaultArt = api;
})(typeof window !== 'undefined' ? window : globalThis);
