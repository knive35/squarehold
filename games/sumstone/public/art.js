'use strict';
// Sumstone art: hand-made SVG carved stones, the dusk temple scene and the emblem.
// Works in the browser (window.SumArt) and in Node (to export cover.svg).
(function (root) {
  let uid = 0;
  const SHOW = { '+': '+', '-': '−', '*': '×', '/': '÷' };
  // Inlay colours. 'plain' is used when the kin rule is off.
  const KIN = {
    plain: { name: 'Sandstone', face: ['#e9c98f', '#c99a5b'], edge: '#7c5427', ink: '#3b230e', inlay: '#8a3b12' },
    sun: { name: 'Sun', face: ['#f3cf7a', '#d39a2c'], edge: '#7a4b08', ink: '#3d2303', inlay: '#a8410b' },
    moon: { name: 'Moon', face: ['#cfd9e6', '#8d9fb8'], edge: '#3b4a63', ink: '#18223a', inlay: '#2c4f8f' },
    earth: { name: 'Earth', face: ['#e0a17c', '#ad5f3c'], edge: '#5e2614', ink: '#2c0f05', inlay: '#6b1d0c' },
  };

  // A small kin mark in the corner: sun rays, a crescent, or a leaf-like hill.
  function kinMark(kin, x, y, c) {
    if (kin === 'sun') return `<g transform="translate(${x} ${y})" fill="${c}"><circle r="4.2"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<rect x="-1" y="-8.5" width="2" height="3.2" rx="1" transform="rotate(${a})"/>`).join('')}</g>`;
    if (kin === 'moon') return `<path transform="translate(${x} ${y})" d="M2 -7 A7 7 0 1 0 2 7 A5.4 5.4 0 1 1 2 -7Z" fill="${c}"/>`;
    if (kin === 'earth') return `<path transform="translate(${x} ${y})" d="M-8 5 L-2 -5 L2 1 L4 -2 L8 5Z" fill="${c}"/>`;
    return '';
  }

  // A carved stone tablet, 100 x 80. tile = { op, n, kin } or null for an unlit stone.
  // o: { letter, first, kin (bool, show kin colours), cls, pick (1..3 badge) }
  function stone(tile, o = {}) {
    const id = `s${uid++}`;
    const k = tile && o.kin ? KIN[tile.kin] : KIN.plain;
    const cls = `stone${o.cls ? ` ${o.cls}` : ''}`;
    const body = `<path d="M8 6 H92 Q96 6 96 10 V72 Q96 76 92 76 H8 Q4 76 4 72 V10 Q4 6 8 6Z" fill="url(#${id}f)" stroke="${k.edge}" stroke-width="2.2"/>
      <path d="M10 11 H90 V70 H10Z" fill="none" stroke="${k.edge}" stroke-opacity=".35" stroke-width="1.4"/>
      <path d="M8 6 H92 Q96 6 96 10 V16 H4 V10 Q4 6 8 6Z" fill="#fff" opacity=".18"/>
      <g stroke="${k.edge}" stroke-opacity=".22" stroke-width="1"><path d="M18 64 l7 -4"/><path d="M78 22 l6 3"/><path d="M70 66 l9 -2"/></g>`;
    const defs = `<defs><linearGradient id="${id}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${k.face[0]}"/><stop offset="1" stop-color="${k.face[1]}"/></linearGradient></defs>`;
    if (!tile) return `<svg viewBox="0 0 100 80" class="${cls} blank">${defs}${body}<circle cx="50" cy="42" r="12" fill="none" stroke="${k.edge}" stroke-opacity=".4" stroke-width="2"/></svg>`;
    const sign = SHOW[tile.op];
    const letter = o.letter ? `<text x="13" y="27" font-size="12" font-weight="700" fill="${k.ink}" opacity=".7" font-family="Space Grotesk, system-ui, sans-serif">${o.letter}</text>` : '';
    const mark = o.kin ? kinMark(tile.kin, 84, 22, k.inlay) : '';
    const pick = o.pick ? `<g transform="translate(86 66)"><circle r="11" fill="#1b1030" stroke="#ffd98a" stroke-width="2"/><text y="4.5" text-anchor="middle" font-size="13" font-weight="700" fill="#ffd98a" font-family="Space Grotesk, system-ui, sans-serif">${o.pick}</text></g>` : '';
    return `<svg viewBox="0 0 100 80" class="${cls}">${defs}${body}${letter}${mark}
      <text x="50" y="56" text-anchor="middle" font-family="Cinzel, Georgia, serif" font-weight="700" font-size="34" fill="${k.inlay}" stroke="${k.ink}" stroke-opacity=".25" stroke-width=".8"><tspan font-size="30" dx="-3"${o.first ? ' opacity=".35"' : ''}>${sign}</tspan><tspan dx="4">${tile.n}</tspan></text>${pick}</svg>`;
  }

  // The dusk temple: a stepped pyramid under a setting sun, dunes and stars.
  function scene(w = 400, h = 220) {
    const id = `sc${uid++}`;
    const cx = w / 2, base = h - 34;
    const stars = [...Array(26)].map((_, i) => {
      const x = (i * 97 + 31) % w, y = (i * 53 + 11) % (h * 0.45);
      return `<circle cx="${x}" cy="${y}" r="${i % 4 === 0 ? 1.4 : 0.8}" fill="#fff" opacity="${0.35 + (i % 3) * 0.2}"/>`;
    }).join('');
    // Four tiers of stones: 4, 3, 2, 1 from the bottom.
    const sw = 46, shh = 26;
    let tiers = '';
    for (let r = 0; r < 4; r++) {
      const n = 4 - r, y = base - (r + 1) * shh;
      const x0 = cx - (n * sw) / 2;
      tiers += `<rect x="${x0 - 6}" y="${y + shh - 5}" width="${n * sw + 12}" height="5" fill="#6b3f1d"/>`;
      for (let i = 0; i < n; i++) {
        const x = x0 + i * sw;
        tiers += `<rect x="${x + 2}" y="${y + 2}" width="${sw - 4}" height="${shh - 7}" rx="3" fill="url(#${id}st)" stroke="#5a3214" stroke-width="1.5"/>`;
        const g = ['+', '×', '−', '÷'][(r * 3 + i) % 4];
        tiers += `<text x="${x + sw / 2}" y="${y + shh - 10}" text-anchor="middle" font-family="Cinzel, Georgia, serif" font-size="13" font-weight="700" fill="#7d3510" opacity=".85">${g}${(r * 5 + i * 3) % 9 + 1}</text>`;
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice"><defs>
      <linearGradient id="${id}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1236"/><stop offset=".55" stop-color="#6b2f4f"/><stop offset=".85" stop-color="#e3794a"/><stop offset="1" stop-color="#f6b866"/></linearGradient>
      <radialGradient id="${id}sun"><stop offset="0" stop-color="#fff2c4"/><stop offset=".45" stop-color="#ffc35c"/><stop offset="1" stop-color="#ff8a3c" stop-opacity="0"/></radialGradient>
      <linearGradient id="${id}st" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f0cd8e"/><stop offset="1" stop-color="#b9824a"/></linearGradient>
      <linearGradient id="${id}d1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a2532f"/><stop offset="1" stop-color="#5a2716"/></linearGradient>
      <linearGradient id="${id}d2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6a2d22"/><stop offset="1" stop-color="#2a1018"/></linearGradient></defs>
      <rect width="${w}" height="${h}" fill="url(#${id}sky)"/>${stars}
      <circle cx="${cx}" cy="${base - 118}" r="${h * 0.42}" fill="url(#${id}sun)" opacity=".9"/>
      <circle cx="${cx}" cy="${base - 118}" r="22" fill="#fff0c0" opacity=".95"/>
      <g stroke="#ffd98a" stroke-opacity=".25" stroke-width="2">${[...Array(12)].map((_, i) => { const a = (i / 12) * Math.PI * 2; return `<path d="M${(cx + Math.cos(a) * 30).toFixed(1)} ${(base - 118 + Math.sin(a) * 30).toFixed(1)} L${(cx + Math.cos(a) * 52).toFixed(1)} ${(base - 118 + Math.sin(a) * 52).toFixed(1)}"/>`; }).join('')}</g>
      <path d="M0 ${base - 20} Q${w * 0.2} ${base - 46} ${w * 0.42} ${base - 18} T${w} ${base - 30} V${h} H0Z" fill="url(#${id}d1)" opacity=".75"/>
      ${tiers}
      <rect x="${cx - 8}" y="${base - 4 * shh - 14}" width="16" height="10" fill="#ffd98a" opacity=".85"/>
      <path d="M0 ${base + 4} Q${w * 0.3} ${base - 10} ${w * 0.55} ${base + 6} T${w} ${base} V${h} H0Z" fill="url(#${id}d2)"/>
      <g fill="#2a1018">${[0.12, 0.84].map((f) => `<g transform="translate(${w * f} ${base + 2})"><rect x="-2" y="-34" width="4" height="34"/><path d="M0 -34 q-14 -4 -20 4 M0 -34 q14 -4 20 4 M0 -34 q-8 -12 -16 -10 M0 -34 q8 -12 16 -10" stroke="#2a1018" stroke-width="3" fill="none"/></g>`).join('')}</g>
    </svg>`;
  }

  // Header emblem: a tiny stepped pyramid under a sun.
  function emblem(px = 26) {
    return `<svg viewBox="0 0 32 32" width="${px}" height="${px}"><circle cx="16" cy="11" r="7" fill="#ffc35c"/>
      <g fill="#e9c98f" stroke="#6b3f1d" stroke-width="1.2"><rect x="12" y="13" width="8" height="5" rx="1"/><rect x="8" y="18" width="16" height="5" rx="1"/><rect x="4" y="23" width="24" height="6" rx="1"/></g></svg>`;
  }

  const api = { stone, scene, emblem, KIN, SHOW };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SumArt = api;
})(typeof window !== 'undefined' ? window : globalThis);
