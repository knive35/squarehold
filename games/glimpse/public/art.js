'use strict';
// Glimpse art: card faces, the eye-and-moon card back, the hall-of-mirrors scene and emblem. All SVG.
(function (root) {
  let uid = 0;
  const SUIT_PATH = {
    s: 'M50 8 C38 30 12 40 12 62 C12 78 30 86 44 74 C42 84 38 90 32 94 L68 94 C62 90 58 84 56 74 C70 86 88 78 88 62 C88 40 62 30 50 8 Z',
    h: 'M50 92 C34 74 8 58 8 34 C8 18 20 8 32 8 C42 8 48 14 50 22 C52 14 58 8 68 8 C80 8 92 18 92 34 C92 58 66 74 50 92 Z',
    d: 'M50 4 L86 50 L50 96 L14 50 Z',
    c: 'M50 6 C62 6 70 16 70 27 C70 34 67 39 63 43 C67 41 71 40 75 40 C86 40 94 49 94 60 C94 71 86 80 75 80 C66 80 59 75 56 68 C57 79 61 88 68 94 L32 94 C39 88 43 79 44 68 C41 75 34 80 25 80 C14 80 6 71 6 60 C6 49 14 40 25 40 C29 40 33 41 37 43 C33 39 30 34 30 27 C30 16 38 6 50 6 Z',
  };
  const RANK = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
  const rk = (r) => RANK[r] || String(r);
  const ink = (s) => (s === 'h' || s === 'd' ? '#c8324a' : '#1d1a33');
  const suit = (s, x, y, size, fill) => `<path d="${SUIT_PATH[s]}" transform="translate(${x - size / 2} ${y - size / 2}) scale(${size / 100})" fill="${fill}"/>`;

  // Pip layouts (x, y in a 100 x 140 card) for 2 to 10.
  const L = 30, M = 50, R = 70;
  const PIPS = {
    2: [[M, 34], [M, 106]], 3: [[M, 32], [M, 70], [M, 108]], 4: [[L, 34], [R, 34], [L, 106], [R, 106]],
    5: [[L, 34], [R, 34], [M, 70], [L, 106], [R, 106]], 6: [[L, 34], [R, 34], [L, 70], [R, 70], [L, 106], [R, 106]],
    7: [[L, 34], [R, 34], [M, 52], [L, 70], [R, 70], [L, 106], [R, 106]],
    8: [[L, 32], [R, 32], [M, 51], [L, 70], [R, 70], [M, 89], [L, 108], [R, 108]],
    9: [[L, 30], [R, 30], [L, 56], [R, 56], [M, 70], [L, 84], [R, 84], [L, 110], [R, 110]],
    10: [[L, 30], [R, 30], [M, 44], [L, 58], [R, 58], [L, 82], [R, 82], [M, 96], [L, 110], [R, 110]],
  };

  // Court cards get an original masked figure: a crowned mask (K), a veiled moon (Q), a plumed eye (J).
  function court(r, s, id) {
    const c = ink(s);
    const gold = '#d9a441';
    const robe = s === 'h' || s === 'd' ? '#f3d4d8' : '#d9dcf2';
    const head = r === 13
      ? `<path d="M34 46 L38 30 L45 40 L50 26 L55 40 L62 30 L66 46 Z" fill="${gold}" stroke="#7a5414" stroke-width="1.2"/>`
      : r === 12
        ? `<path d="M30 50 Q50 18 70 50 Q60 38 50 38 Q40 38 30 50 Z" fill="${c}" opacity=".85"/><circle cx="50" cy="32" r="5" fill="${gold}"/>`
        : `<path d="M58 44 Q74 22 70 12 Q64 28 54 40 Z" fill="${c}"/><path d="M60 42 Q80 30 82 20 Q70 32 58 40 Z" fill="${gold}"/>`;
    return `<rect x="16" y="22" width="68" height="96" rx="6" fill="url(#${id}f)" stroke="${c}" stroke-width="1.4"/>
      <path d="M22 118 Q24 84 50 80 Q76 84 78 118 Z" fill="${robe}" stroke="${c}" stroke-width="1.2"/>
      <path d="M50 80 L50 118" stroke="${c}" stroke-width="1"/>${suit(s, 50, 100, 16, c)}
      <ellipse cx="50" cy="60" rx="15" ry="17" fill="#f6e7cf" stroke="${c}" stroke-width="1.2"/>
      <path d="M36 58 Q50 50 64 58 Q60 66 50 64 Q40 66 36 58 Z" fill="${c}"/>
      <ellipse cx="44" cy="58.5" rx="3" ry="2" fill="#f6e7cf"/><ellipse cx="56" cy="58.5" rx="3" ry="2" fill="#f6e7cf"/>
      <path d="M45 70 Q50 73 55 70" stroke="${c}" stroke-width="1.4" fill="none" stroke-linecap="round"/>${head}`;
  }

  // A face-up card. card = { r, s } or null for a face-down card.
  function face(card, o = {}) {
    if (!card) return back(o);
    const id = `gc${uid++}`;
    const { r, s } = card;
    const c = ink(s);
    let body;
    if (r >= 11 && r <= 13) body = court(r, s, id);
    else if (r === 14) body = `<circle cx="50" cy="70" r="30" fill="none" stroke="${c}" stroke-width="1" opacity=".25"/>${suit(s, 50, 70, 44, c)}`;
    else body = PIPS[r].map(([x, y]) => suit(s, x, y, 17, c)).join('');
    const label = rk(r);
    return `<svg class="cardsvg" viewBox="0 0 100 140" aria-hidden="true"><defs>
      <linearGradient id="${id}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#efe4cf"/></linearGradient>
      <linearGradient id="${id}f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${s === 'h' || s === 'd' ? '#fbe9ea' : '#e9ebfb'}"/><stop offset="1" stop-color="#f4ead6"/></linearGradient></defs>
      <rect x="1.5" y="1.5" width="97" height="137" rx="9" fill="url(#${id}p)" stroke="#bfae8e" stroke-width="1.5"/>
      ${body}
      <text x="9" y="${label.length > 1 ? 21 : 22}" font-family="Cormorant Garamond, Georgia, serif" font-weight="700" font-size="${label.length > 1 ? 18 : 21}" fill="${c}" ${label.length > 1 ? 'letter-spacing="-1.5"' : ''}>${label}</text>
      ${suit(s, 15, 31, 11, c)}
      <g transform="rotate(180 50 70)"><text x="9" y="${label.length > 1 ? 21 : 22}" font-family="Cormorant Garamond, Georgia, serif" font-weight="700" font-size="${label.length > 1 ? 18 : 21}" fill="${c}" ${label.length > 1 ? 'letter-spacing="-1.5"' : ''}>${label}</text>${suit(s, 15, 31, 11, c)}</g>
    </svg>`;
  }

  // The back: deep indigo with a silver eye inside a crescent, ringed by stars.
  function back(o = {}) {
    const id = `gb${uid++}`;
    const stars = [[22, 24], [78, 24], [22, 116], [78, 116], [50, 16], [50, 124], [14, 70], [86, 70]];
    return `<svg class="cardsvg" viewBox="0 0 100 140" aria-hidden="true"><defs>
      <linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b2a6b"/><stop offset="1" stop-color="#151236"/></linearGradient>
      <pattern id="${id}d" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 5 H10" stroke="#ffffff10" stroke-width="2"/></pattern></defs>
      <rect x="1.5" y="1.5" width="97" height="137" rx="9" fill="url(#${id}g)" stroke="${o.glow ? '#ffd27a' : '#c9c3ee'}" stroke-width="${o.glow ? 3 : 1.5}"/>
      <rect x="7" y="7" width="86" height="126" rx="6" fill="url(#${id}d)" stroke="#c9c3ee55" stroke-width="1"/>
      ${stars.map(([x, y]) => `<path d="M${x} ${y - 3} L${x + 1} ${y - 1} L${x + 3} ${y} L${x + 1} ${y + 1} L${x} ${y + 3} L${x - 1} ${y + 1} L${x - 3} ${y} L${x - 1} ${y - 1} Z" fill="#e6e1ff" opacity=".7"/>`).join('')}
      <circle cx="50" cy="70" r="26" fill="none" stroke="#c9c3ee66" stroke-width="1"/>
      <path d="M50 44 A26 26 0 1 0 50 96 A20 20 0 1 1 50 44 Z" fill="#e6e1ff" opacity=".22"/>
      <path d="M28 70 Q50 52 72 70 Q50 88 28 70 Z" fill="#0d0b25" stroke="#e6e1ff" stroke-width="1.6"/>
      <circle cx="50" cy="70" r="8" fill="#8f86e6"/><circle cx="50" cy="70" r="3.6" fill="#0d0b25"/><circle cx="52.5" cy="67.5" r="1.6" fill="#fff"/>
      ${o.tag ? `<rect x="30" y="112" width="40" height="18" rx="9" fill="#0d0b25cc" stroke="#c9c3ee77"/><text x="50" y="125" text-anchor="middle" font-family="Space Grotesk, sans-serif" font-weight="700" font-size="11" fill="#e6e1ff">${o.tag}</text>` : ''}
    </svg>`;
  }

  // Small emblem: the eye in a crescent.
  function emblem(px = 26) {
    return `<svg viewBox="0 0 40 40" width="${px}" height="${px}" aria-hidden="true">
      <path d="M20 3 A17 17 0 1 0 37 22 A13 13 0 1 1 20 3 Z" fill="#c9c3ee"/>
      <path d="M8 21 Q20 11 32 21 Q20 31 8 21 Z" fill="#0d0b25" stroke="#ffd27a" stroke-width="1.6"/>
      <circle cx="20" cy="21" r="4.4" fill="#8f86e6"/><circle cx="20" cy="21" r="1.8" fill="#0d0b25"/></svg>`;
  }

  // Hero scene: a moonlit hall where floating cards turn from face up to face down.
  function scene() {
    const id = `gs${uid++}`;
    const fan = [
      { x: 70, y: 70, a: -16, c: { r: 14, s: 's' } }, { x: 118, y: 52, a: -6, c: { r: 13, s: 'h' } }, { x: 166, y: 46, a: 3, c: null },
      { x: 214, y: 50, a: 10, c: { r: 12, s: 'd' } }, { x: 262, y: 64, a: 18, c: null }, { x: 310, y: 84, a: 24, c: { r: 10, s: 'c' } },
    ];
    const card = (f) => `<g transform="translate(${f.x} ${f.y}) rotate(${f.a})"><g transform="scale(.42)">${face(f.c).replace('<svg class="cardsvg"', '<svg width="100" height="140"')}</g></g>`;
    return `<svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice"><defs>
      <linearGradient id="${id}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d0b25"/><stop offset=".6" stop-color="#2b2a6b"/><stop offset="1" stop-color="#4b3b8a"/></linearGradient>
      <radialGradient id="${id}moon"><stop offset="0" stop-color="#fffbe8"/><stop offset=".5" stop-color="#e6e1ff"/><stop offset="1" stop-color="#e6e1ff" stop-opacity="0"/></radialGradient>
      <linearGradient id="${id}fl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d6b63"/><stop offset="1" stop-color="#0c2e2b"/></linearGradient></defs>
      <rect width="400" height="220" fill="url(#${id}sky)"/>
      ${[[30, 20], [90, 34], [150, 14], [250, 22], [330, 40], [370, 16], [20, 110], [380, 120]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.3" fill="#fff" opacity=".7"/>`).join('')}
      <circle cx="200" cy="40" r="70" fill="url(#${id}moon)" opacity=".55"/>
      <path d="M200 8 A32 32 0 1 0 232 44 A25 25 0 1 1 200 8 Z" fill="#f4efff"/>
      <path d="M0 180 Q200 150 400 180 L400 220 L0 220 Z" fill="url(#${id}fl)"/>
      <ellipse cx="200" cy="190" rx="150" ry="12" fill="#000" opacity=".25"/>
      ${fan.map(card).join('')}
    </svg>`;
  }

  const api = { face, back, emblem, scene };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GlimpseArt = api;
})(typeof window !== 'undefined' ? window : globalThis);
