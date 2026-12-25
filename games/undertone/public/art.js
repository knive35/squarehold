'use strict';
// Undertone art: the tuning dial, the old wireless set and the emblem. All SVG.
(function (root) {
  const FONT = "'Josefin Sans', 'Century Gothic', sans-serif";
  const place = (pct) => (Math.max(0, Math.min(100, pct)) / 100) ** 2.2; // more room for the strong end
  const angle = (pct) => -78 + place(pct) * 156; // degrees from straight up
  const at = (cx, cy, r, deg) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180)].map((v) => v.toFixed(1)).join(' ');
  const arc = (cx, cy, r, a, b) => `M${at(cx, cy, r, a)} A${r} ${r} 0 0 1 ${at(cx, cy, r, b)}`;

  // The dial. `dots` are earlier signals; the needle rests on `pct`.
  function dial({ pct = 0, clear = 95, dots = [], id = 'dl' } = {}) {
    const cx = 200, cy = 178, r = 150;
    let marks = '';
    for (const p of [0, 40, 60, 70, 80, 90, 95, 100]) {
      const a = angle(p);
      marks += `<path d="M${at(cx, cy, r - 2, a)} L${at(cx, cy, r - 15, a)}" stroke="#23352c" stroke-width="2.5"/><text x="${at(cx, cy, r - 28, a).split(' ')[0]}" y="${at(cx, cy, r - 28, a).split(' ')[1]}" text-anchor="middle" dominant-baseline="central" font-size="13" font-weight="700" fill="#23352c">${p}</text>`;
    }
    for (let p = 50; p < 100; p += 2.5) marks += `<path d="M${at(cx, cy, r - 2, angle(p))} L${at(cx, cy, r - 8, angle(p))}" stroke="#23352c" stroke-width="1" opacity=".6"/>`;
    const seen = dots.map((p) => `<circle cx="${at(cx, cy, r + 9, angle(p)).split(' ')[0]}" cy="${at(cx, cy, r + 9, angle(p)).split(' ')[1]}" r="4" fill="#e2552d" opacity=".75"/>`).join('');
    return `<svg viewBox="0 0 400 200" aria-hidden="true" font-family="${FONT}">
      <defs><radialGradient id="${id}f" cx=".5" cy="1" r="1"><stop offset="0" stop-color="#ffd98a"/><stop offset=".55" stop-color="#fbeecb"/><stop offset="1" stop-color="#f3e2b4"/></radialGradient>
      <clipPath id="${id}c"><rect x="8" y="4" width="384" height="190" rx="18"/></clipPath></defs>
      <rect x="8" y="4" width="384" height="190" rx="18" fill="url(#${id}f)" stroke="#0f241b" stroke-width="3"/>
      <g clip-path="url(#${id}c)">
      <path d="${arc(cx, cy, r, -78, 78)}" fill="none" stroke="#23352c" stroke-width="2.5"/>
      <path d="${arc(cx, cy, r - 5, angle(clear), 78)}" fill="none" stroke="#1f8a5b" stroke-width="10"/>${marks}${seen}
      <g class="needle" style="transform:rotate(${angle(pct).toFixed(1)}deg);transform-origin:${cx}px ${cy}px"><path d="M${cx - 3} ${cy} L${cx} ${cy - r + 4} L${cx + 3} ${cy} Z" fill="#c93a16"/></g>
      <circle cx="${cx}" cy="${cy}" r="13" fill="#23352c"/><circle cx="${cx}" cy="${cy}" r="5" fill="#d9b25a"/></g></svg>`;
  }

  const wave = (x, y, n, w, h) => { let d = `M${x} ${y}`; for (let k = 0; k < n; k++) d += ` q${w / 2} ${k % 2 ? h : -h} ${w} 0`; return d; };

  // A wireless on a shelf, with words drifting in on the air.
  function scene() {
    const words = [['harbor', 52, 46, 17, 0.95], ['tide', 122, 62, 13, 0.6], ['beacon', 350, 46, 18, 1], ['keeper', 352, 82, 13, 0.65], ['storm', 40, 88, 13, 0.6]];
    const slats = [...Array(9)].map((_, k) => `<path d="M${112 + k * 9} 96 V168" stroke="#0f241b" stroke-width="4" stroke-linecap="round"/>`).join('');
    const ticks = [...Array(15)].map((_, k) => `<path d="M${211 + k * 5.2} 118 v${k % 5 ? 5 : 9}" stroke="#23352c" stroke-width="1.3"/>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice"><defs>
      <linearGradient id="usb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#173b3f"/><stop offset="1" stop-color="#2f6b62"/></linearGradient>
      <linearGradient id="usw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8653b"/><stop offset="1" stop-color="#a93312"/></linearGradient>
      <radialGradient id="usg" cx=".5" cy="1" r="1.1"><stop offset="0" stop-color="#ffcf6e"/><stop offset="1" stop-color="#fbeecb"/></radialGradient></defs>
      <rect width="400" height="220" fill="url(#usb)"/>
      <g fill="none" stroke="#9fd8c4" stroke-width="2">${[70, 100, 130, 162].map((r, k) => `<path d="${arc(200, 78, r, -58, 58)}" opacity="${0.55 - k * 0.12}"/>`).join('')}</g>
      <g font-family="${FONT}" font-weight="700" fill="#fbeecb" text-anchor="middle">${words.map(([w, x, y, s, o]) => `<text x="${x}" y="${y}" font-size="${s}" opacity="${o}">${w}</text>`).join('')}</g>
      <rect y="190" width="400" height="30" fill="#0f241b"/><rect y="190" width="400" height="5" fill="#d9b25a"/>
      <path d="M262 80 L292 14" stroke="#d9b25a" stroke-width="3"/><circle cx="292" cy="14" r="4" fill="#fbeecb"/>
      <rect x="112" y="182" width="24" height="9" fill="#0f241b"/><rect x="264" y="182" width="24" height="9" fill="#0f241b"/>
      <rect x="92" y="76" width="216" height="108" rx="26" fill="url(#usw)" stroke="#5e1a07" stroke-width="3"/>
      <rect x="101" y="85" width="198" height="90" rx="18" fill="none" stroke="#ffb18f" stroke-width="1.5" opacity=".6"/>
      <rect x="106" y="90" width="84" height="84" rx="12" fill="#5e1a07"/>${slats}
      <rect x="204" y="94" width="86" height="40" rx="7" fill="url(#usg)" stroke="#5e1a07" stroke-width="2.5"/>${ticks}
      <path d="M269 97 V131" stroke="#c93a16" stroke-width="2.5"/><path d="${wave(213, 109, 8, 8, 9)}" fill="none" stroke="#1f8a5b" stroke-width="2"/>
      ${[222, 272].map((x) => `<circle cx="${x}" cy="155" r="14" fill="#fbeecb" stroke="#5e1a07" stroke-width="2.5"/><path d="M${x} 155 L${x + 7} 146" stroke="#5e1a07" stroke-width="3" stroke-linecap="round"/>`).join('')}</svg>`;
  }

  function emblem(px) {
    return `<svg viewBox="0 0 40 40" width="${px}" height="${px}" aria-hidden="true"><rect x="2" y="9" width="36" height="26" rx="8" fill="#e2552d"/><path d="M25 9 L32 2" stroke="#d9b25a" stroke-width="2.5" stroke-linecap="round"/><rect x="7" y="14" width="26" height="10" rx="3" fill="#fbeecb"/><path d="M27 14 V24" stroke="#1f8a5b" stroke-width="2.5"/><circle cx="12" cy="29.500" r="2.500" fill="#fbeecb"/><circle cx="28" cy="29.500" r="2.500" fill="#fbeecb"/></svg>`;
  }

  const api = { dial, scene, emblem, place };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.UndertoneArt = api;
})(typeof window !== 'undefined' ? window : globalThis);
