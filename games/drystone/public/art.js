'use strict';
// Drystone art: hand-made SVG shepherds, stone walls, sheep and the hill-country scene.
// Works in the browser (window.DrystoneArt) and in Node (to export cover.svg).
(function (root) {
  let uid = 0;
  const COLORS = ['#d8553f', '#3a7bd5', '#e2b33a', '#8d5cc8'];
  const DARK = ['#7c2618', '#1b3f78', '#80601a', '#4a2a73'];

  // Gradient defs used by the field and the pieces. Put once in each <svg>.
  function defs(p) {
    return `<defs>
      <linearGradient id="${p}stone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9d4c7"/><stop offset=".55" stop-color="#a9a293"/><stop offset="1" stop-color="#6f6a5e"/></linearGradient>
      <linearGradient id="${p}grass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7fae4f"/><stop offset="1" stop-color="#5e8d3b"/></linearGradient>
      ${COLORS.map((c, i) => `<radialGradient id="${p}body${i}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".25" stop-color="${c}"/><stop offset="1" stop-color="${DARK[i]}"/></radialGradient>
      <pattern id="${p}hatch${i}" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="10" height="10" fill="${c}" opacity=".26"/><rect width="3" height="10" fill="${c}" opacity=".22"/></pattern>`).join('')}
      <pattern id="${p}fallow" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="#8a6b3f" opacity=".35"/><path d="M0 6h12" stroke="#6b4f2a" stroke-width="1.4" opacity=".45"/></pattern>
    </defs>`;
  }

  // A shepherd in a cloak and hat, standing on a disc, centred on (x, y), about s wide.
  function shepherd(p, seat, x, y, s, o = {}) {
    const k = s / 40;
    return `<g transform="translate(${x} ${y}) scale(${k})"${o.cls ? ` class="${o.cls}"` : ''}>
      <ellipse cx="0" cy="13" rx="15" ry="5.5" fill="#000" opacity=".28"/>
      <path d="M-11 13 Q-12 -2 -6 -6 L6 -6 Q12 -2 11 13 Z" fill="url(#${p}body${seat})" stroke="${DARK[seat]}" stroke-width="1.4"/>
      <path d="M-6 -6 Q0 0 6 -6" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.2"/>
      <circle cx="0" cy="-10" r="6.2" fill="#f1d3b3" stroke="#7a5a3c" stroke-width="1.1"/>
      <path d="M-10 -12.5 Q0 -15 10 -12.5 L7 -14.5 Q6 -21 0 -21 Q-6 -21 -7 -14.5 Z" fill="#4a3826" stroke="#2a1f14" stroke-width="1"/>
      <path d="M-7 -14.6 Q0 -16.4 7 -14.6" fill="none" stroke="${COLORS[seat]}" stroke-width="1.8"/>
      <path d="M13 14 L13 -14 Q13 -20 8.5 -20 Q5 -20 5 -16.5" fill="none" stroke="#6b4a2a" stroke-width="2.2" stroke-linecap="round"/>
    </g>`;
  }

  // A stone wall from (x1, y1) to (x2, y2), horizontal or vertical, t thick. Stones are
  // drawn as a row of rounded blocks with a thin cap in the builder's colour.
  function wall(p, x1, y1, x2, y2, t, seat, o = {}) {
    const h = y1 === y2;
    const len = h ? Math.abs(x2 - x1) : Math.abs(y2 - y1);
    const x = Math.min(x1, x2) - (h ? t / 2 : t / 2), y = Math.min(y1, y2) - (h ? t / 2 : t / 2);
    const w = h ? len + t : t, hh = h ? t : len + t;
    const n = Math.max(3, Math.round(len / (t * 1.15)));
    let joints = '';
    for (let i = 1; i < n; i++) {
      const f = i / n, jit = ((i * 37) % 7) / 7 - 0.5;
      if (h) joints += `<path d="M${x + f * w + jit * 2} ${y + 1.5} l${jit * 2} ${hh - 3}"/>`;
      else joints += `<path d="M${x + 1.5} ${y + f * hh + jit * 2} l${w - 3} ${jit * 2}"/>`;
    }
    const cap = seat >= 0 ? (h ? `<rect x="${x + 3}" y="${y + 1.6}" width="${w - 6}" height="2.4" rx="1.2" fill="${COLORS[seat]}" opacity=".9"/>`
      : `<rect x="${x + 1.6}" y="${y + 3}" width="2.4" height="${hh - 6}" rx="1.2" fill="${COLORS[seat]}" opacity=".9"/>`) : '';
    return `<g class="wall${o.cls ? ` ${o.cls}` : ''}">
      <rect x="${x + 1}" y="${y + 2.5}" width="${w}" height="${hh}" rx="${t * 0.35}" fill="#000" opacity=".3"/>
      <rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="${t * 0.35}" fill="url(#${p}stone)" stroke="#4f4a40" stroke-width="1.2"/>
      <g stroke="#5d584c" stroke-width="1" opacity=".75">${joints}</g>${cap}
    </g>`;
  }

  function sheep(x, y, s = 1, flip = false) {
    return `<g transform="translate(${x} ${y}) scale(${flip ? -s : s} ${s})">
      <ellipse cx="0" cy="9" rx="11" ry="2.5" fill="#000" opacity=".2"/>
      <path d="M-6 6v4M5 6v4" stroke="#2b2622" stroke-width="2"/>
      <g fill="#f6f2e8" stroke="#cfc6b3" stroke-width=".8"><circle cx="-6" cy="0" r="5"/><circle cx="0" cy="-2" r="6"/><circle cx="6" cy="0" r="5"/><circle cx="-2" cy="3" r="5"/><circle cx="4" cy="3" r="5"/></g>
      <ellipse cx="11" cy="-1" rx="3.6" ry="3" fill="#2b2622"/>
    </g>`;
  }

  // The hill-country scene for the home page and the gallery card.
  function scene(o = {}) {
    const p = `s${uid++}`;
    const W = 400, H = 220;
    // A small walled field in perspective-free top view, set in the hills.
    const fx = 146, fy = 66, cs = 27, N = 4;
    let field = `<rect x="${fx}" y="${fy}" width="${cs * N}" height="${cs * N}" fill="url(#${p}grass)" rx="3"/>`;
    field += `<rect x="${fx}" y="${fy}" width="${cs * 2}" height="${cs * 2}" fill="url(#${p}hatch0)"/>`;
    field += `<rect x="${fx + cs * 3}" y="${fy + cs}" width="${cs}" height="${cs * 3}" fill="url(#${p}hatch1)"/>`;
    for (let i = 1; i < N; i++) field += `<path d="M${fx + i * cs} ${fy}v${cs * N}M${fx} ${fy + i * cs}h${cs * N}" stroke="#4a6d2c" stroke-width=".8" opacity=".5"/>`;
    const t = 6;
    const W2 = (a, b, c, d, s) => wall(p, fx + a * cs, fy + b * cs, fx + c * cs, fy + d * cs, t, s);
    let walls = W2(0, 0, 4, 0, -1) + W2(0, 4, 4, 4, -1) + W2(0, 0, 0, 4, -1) + W2(4, 0, 4, 4, -1);
    walls += W2(0, 2, 2, 2, 0) + W2(2, 0, 2, 2, 0) + W2(3, 1, 3, 4, 1) + W2(3, 1, 4, 1, 1) + W2(1, 3, 2, 3, 1);
    const men = shepherd(p, 0, fx + cs * 0.5, fy + cs * 0.55, 24) + shepherd(p, 0, fx + cs * 1.5, fy + cs * 1.55, 24)
      + shepherd(p, 1, fx + cs * 3.5, fy + cs * 2.55, 24) + shepherd(p, 2, fx + cs * 1.5, fy + cs * 3.55, 24) + shepherd(p, 3, fx + cs * 2.5, fy + cs * 2.55, 24);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${defs(p)}<defs>
      <linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f5c98a"/><stop offset=".55" stop-color="#f3dcaa"/><stop offset="1" stop-color="#cfe0a6"/></linearGradient>
      <radialGradient id="${p}sun"><stop offset=".4" stop-color="#fff3c8"/><stop offset="1" stop-color="#fff3c8" stop-opacity="0"/></radialGradient></defs>
      <rect width="${W}" height="${H}" fill="url(#${p}sky)"/>
      <circle cx="320" cy="46" r="44" fill="url(#${p}sun)"/><circle cx="320" cy="46" r="18" fill="#fff6d8"/>
      <path d="M0 92 Q60 54 130 78 T260 70 T400 80 V220 H0Z" fill="#9fb878"/>
      <path d="M0 110 Q80 80 170 102 T330 96 T400 104 V220 H0Z" fill="#7fa258"/>
      <path d="M-10 150 Q90 120 200 140 T410 132 V220 H-10Z" fill="#5f8a3f"/>
      <path d="M20 88 l14 -6 l14 6" fill="none" stroke="#8e8775" stroke-width="3"/>
      <path d="M268 74 q30 -6 60 2" fill="none" stroke="#8e8775" stroke-width="3" stroke-dasharray="5 2"/>
      <g opacity=".9">${sheep(60, 168, 1.1)}${sheep(92, 182, 0.9, true)}${sheep(330, 172, 1.2, true)}${sheep(300, 190, 0.85)}${sheep(372, 150, 0.7)}</g>
      ${field}${walls}${men}
    </svg>`;
  }

  // Small logo: a stretch of dry-stone wall with a shepherd's crook.
  function emblem(size = 26) {
    const p = `e${uid++}`;
    return `<svg viewBox="0 0 40 40" width="${size}" height="${size}">${defs(p)}
      <circle cx="20" cy="20" r="19" fill="#2f4a2c" stroke="#e8c873" stroke-width="1.5"/>
      ${wall(p, 7, 27, 33, 27, 8, -1)}
      <path d="M24 23 L24 9 Q24 5 20 5 Q16.5 5 16.5 8.5" fill="none" stroke="#e8c873" stroke-width="2.6" stroke-linecap="round"/>
    </svg>`;
  }

  const api = { COLORS, DARK, defs, shepherd, wall, sheep, scene, emblem, nextId: () => `f${uid++}` };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DrystoneArt = api;
})(typeof self !== 'undefined' ? self : this);
