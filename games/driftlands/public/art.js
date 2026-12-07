'use strict';
// Original illustrations for Driftlands, drawn as SVG.
// Tiles use a hex of radius 1 centred on (0, 0). Art sits in the top part of the
// hex so the number token in the middle never hides it.
window.DL_ART = (() => {
  const hexPts = (s) => [0, 1, 2, 3, 4, 5].map((k) => { const a = (Math.PI / 180) * (60 * k - 30); return `${(s * Math.cos(a)).toFixed(3)},${(s * Math.sin(a)).toFixed(3)}`; }).join(' ');

  const reed = (x, y, h, lean) => `
    <path d="M${x},${y} q${lean * 0.3},${-h * 0.5} ${lean},${-h}" stroke="#4f7a24" stroke-width=".035" fill="none" stroke-linecap="round"/>
    <rect x="${x + lean - 0.035}" y="${y - h - 0.02}" width=".07" height=".2" rx=".035" fill="#7a4a22" transform="rotate(${lean * 40} ${x + lean} ${y - h})"/>`;
  const tree = (x, y, s) => `
    <rect x="${x - 0.025 * s}" y="${y}" width="${0.05 * s}" height="${0.16 * s}" fill="#7a4a22"/>
    <circle cx="${x}" cy="${y - 0.04 * s}" r="${0.16 * s}" fill="#5e9a2f"/>
    <circle cx="${x - 0.08 * s}" cy="${y - 0.08 * s}" r="${0.1 * s}" fill="#78b33f"/>
    <circle cx="${x + 0.06 * s}" cy="${y - 0.1 * s}" r="${0.035 * s}" fill="#e8502f"/>
    <circle cx="${x - 0.07 * s}" cy="${y + 0.03 * s}" r="${0.035 * s}" fill="#e8502f"/>
    <circle cx="${x + 0.08 * s}" cy="${y + 0.02 * s}" r="${0.032 * s}" fill="#f6c343"/>`;
  const crystal = (x, y, s) => `
    <path d="M${x - 0.12 * s},${y} L${x - 0.05 * s},${y - 0.22 * s} L${x + 0.02 * s},${y - 0.05 * s} L${x + 0.08 * s},${y - 0.16 * s} L${x + 0.14 * s},${y} Z" fill="#ffffff" stroke="#b8c7d1" stroke-width=".015"/>
    <path d="M${x - 0.05 * s},${y - 0.22 * s} L${x - 0.03 * s},${y}" stroke="#d5e0e8" stroke-width=".015"/>`;

  // Background and art for each tile kind.
  const KIND = {
    reedbed: {
      label: 'Reedbed', a: '#a8d466', b: '#78ae3e',
      art: `<ellipse cx="0" cy="-.42" rx=".5" ry=".1" fill="#5d9aa8" opacity=".55"/>${reed(-0.3, -0.4, 0.32, -0.06)}${reed(-0.14, -0.38, 0.42, 0.03)}${reed(0.02, -0.4, 0.36, 0.08)}${reed(0.18, -0.38, 0.3, -0.03)}${reed(0.32, -0.42, 0.26, 0.07)}`,
    },
    claypit: {
      label: 'Clay pit', a: '#e09a6a', b: '#b9653a',
      art: `<path d="M-.55,-.35 Q0,-.55 .55,-.35" stroke="#a5532c" stroke-width=".05" fill="none"/>
        <path d="M-.45,-.47 Q0,-.65 .45,-.47" stroke="#c9774a" stroke-width=".04" fill="none"/>
        <g stroke="#7d3a1c" stroke-width=".012">
          <rect x="-.27" y="-.47" width=".18" height=".09" fill="#c45a2e"/><rect x="-.08" y="-.47" width=".18" height=".09" fill="#b9512a"/><rect x=".11" y="-.47" width=".18" height=".09" fill="#c45a2e"/>
          <rect x="-.17" y="-.57" width=".18" height=".09" fill="#d0683a"/><rect x=".02" y="-.57" width=".18" height=".09" fill="#c45a2e"/>
          <rect x="-.07" y="-.67" width=".18" height=".09" fill="#b9512a"/>
        </g>`,
    },
    orchard: {
      label: 'Orchard', a: '#f7c56b', b: '#e09a2d',
      art: `${tree(-0.3, -0.45, 1)}${tree(0.3, -0.45, 1)}${tree(0, -0.55, 1.15)}`,
    },
    saltflat: {
      label: 'Salt flat', a: '#f7fafc', b: '#d5e1e8',
      art: `<g stroke="#c3d0d9" stroke-width=".015" fill="none"><path d="M-.6,-.3 L-.3,-.38 L-.1,-.3 L.15,-.4 L.4,-.3 L.6,-.35"/><path d="M-.3,-.38 L-.35,-.6 M.15,-.4 L.2,-.62"/></g>
        ${crystal(-0.3, -0.36, 1)}${crystal(0.05, -0.42, 1.3)}${crystal(0.34, -0.34, 0.9)}`,
    },
    mine: {
      label: 'Mine', a: '#6fb7bf', b: '#3d8790',
      art: `<path d="M-.6,-.3 L-.25,-.75 L0,-.45 L.2,-.7 L.6,-.3 Z" fill="#5a6b73"/>
        <path d="M-.25,-.75 L-.13,-.6 L-.3,-.58 Z M.2,-.7 L.3,-.58 L.13,-.57 Z" fill="#e9eef0"/>
        <path d="M-.12,-.3 L-.12,-.42 Q0,-.52 .12,-.42 L.12,-.3 Z" fill="#20272b"/>
        <circle cx="-.33" cy="-.4" r=".035" fill="#d9822b"/><circle cx=".33" cy="-.42" r=".04" fill="#d9822b"/><circle cx=".24" cy="-.36" r=".025" fill="#e9a04a"/><circle cx="-.24" cy="-.48" r=".025" fill="#e9a04a"/>`,
    },
    marsh: {
      label: 'Marsh', a: '#9aa477', b: '#6f7a52',
      art: `<g fill="none" stroke="#c9d6a8" stroke-width=".02" opacity=".9"><ellipse cx="-.2" cy="-.4" rx=".2" ry=".05"/><ellipse cx=".22" cy="-.52" rx=".16" ry=".04"/><ellipse cx=".1" cy=".45" rx=".25" ry=".06"/></g>
        <circle cx="-.35" cy="-.55" r=".06" fill="#4f7d3a"/><circle cx=".32" cy="-.35" r=".05" fill="#4f7d3a"/><circle cx="-.1" cy=".5" r=".05" fill="#4f7d3a"/>
        ${reed(0.05, -0.3, 0.35, 0.05)}${reed(0.15, -0.28, 0.25, -0.05)}`,
    },
  };

  const defs = `<defs>
    <pattern id="dl-waves" width=".8" height=".5" patternUnits="userSpaceOnUse"><path d="M0,.25 q.2,-.1 .4,0 t.4,0" fill="none" stroke="#ffffff" stroke-opacity=".22" stroke-width=".025"/></pattern>
    <filter id="dl-shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy=".04" stdDeviation=".03" flood-opacity=".35"/></filter>
    ${Object.entries(KIND).map(([k, v]) => `<radialGradient id="dl-g-${k}" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="${v.a}"/><stop offset="1" stop-color="${v.b}"/></radialGradient>`).join('')}
    <pattern id="dl-tex" width=".12" height=".12" patternUnits="userSpaceOnUse"><circle cx=".03" cy=".03" r=".008" fill="#000" fill-opacity=".08"/><circle cx=".09" cy=".08" r=".006" fill="#fff" fill-opacity=".18"/></pattern>
  </defs>`;

  // One tile, placed at (x, y).
  function tile(kind, x, y, extra = '') {
    const k = KIND[kind];
    return `<g transform="translate(${x} ${y})">
      <polygon class="tile" ${extra} points="${hexPts(0.97)}" fill="url(#dl-g-${kind})"/>
      <polygon points="${hexPts(0.97)}" fill="url(#dl-tex)" pointer-events="none"/>
      <g pointer-events="none">${k.art}</g>
      <text class="kind" x="0" y=".7">${k.label}</text>
    </g>`;
  }
  const beach = (x, y) => `<polygon points="${hexPts(1.12)}" transform="translate(${x} ${y})" fill="#ecd9a6"/>`;

  // Pieces, centred on a corner.
  const camp = (x, y, c) => `<g transform="translate(${x} ${y})" filter="url(#dl-shadow)">
    <path d="M-.2,.13 L0,-.2 L.2,.13 Z" fill="${c}" stroke="#fff" stroke-width=".035" stroke-linejoin="round"/>
    <path d="M0,-.2 L-.05,.13 L.06,.13 Z" fill="#fff" opacity=".55"/>
    <path d="M0,-.2 L0,-.27 L.09,-.25 L0,-.23" fill="#fff" stroke="#fff" stroke-width=".015"/></g>`;
  const town = (x, y, c) => `<g transform="translate(${x} ${y})" filter="url(#dl-shadow)">
    <path d="M-.27,.16 L-.27,-.04 L-.13,-.17 L.01,-.04 L.01,-.12 L.07,-.12 L.07,-.3 L.14,-.36 L.21,-.3 L.21,-.02 L.27,-.02 L.27,.16 Z" fill="${c}" stroke="#fff" stroke-width=".035" stroke-linejoin="round"/>
    <rect x="-.17" y=".03" width=".07" height=".13" fill="#fff" opacity=".7"/>
    <rect x=".11" y="-.24" width=".05" height=".06" fill="#fff" opacity=".7"/></g>`;
  const storm = (x, y) => `<g transform="translate(${x} ${y})" filter="url(#dl-shadow)">
    <path d="M-.26,.05 a.12,.12 0 0 1 .06,-.2 a.16,.16 0 0 1 .28,-.05 a.11,.11 0 0 1 .14,.15 a.1,.1 0 0 1 -.04,.1 Z" fill="#2b2d42"/>
    <path d="M-.02,.02 L-.08,.16 L0,.15 L-.04,.28 L.08,.1 L.01,.11 L.05,.02 Z" fill="#ffd166"/>
    <path d="M.14,.06 L.1,.14 M-.18,.08 L-.21,.15" stroke="#7fb3d5" stroke-width=".025" stroke-linecap="round"/></g>`;

  // Icons for goods (24x24 viewBox).
  const GOOD = {
    reed: '<g stroke="#3f6b19" stroke-width="1.6" stroke-linecap="round" fill="none"><path d="M8,21 L7,8"/><path d="M12,21 L12,6"/><path d="M16,21 L17,9"/></g><g fill="#7a4a22"><rect x="5.6" y="4" width="3" height="6" rx="1.5"/><rect x="10.5" y="2" width="3" height="6" rx="1.5"/><rect x="15.6" y="5" width="3" height="6" rx="1.5"/></g><path d="M6,16 L18,16" stroke="#c9a15b" stroke-width="2"/>',
    clay: '<g stroke="#7d3a1c" stroke-width="1"><rect x="2" y="13" width="9.5" height="6" fill="#c45a2e"/><rect x="12.5" y="13" width="9.5" height="6" fill="#b9512a"/><rect x="7" y="6.5" width="9.5" height="6" fill="#d0683a"/></g>',
    fruit: '<circle cx="12" cy="14" r="7" fill="#e8502f"/><circle cx="9.5" cy="11.5" r="2" fill="#fff" opacity=".35"/><path d="M12,7 Q12,4 14,3" stroke="#6b3d1a" stroke-width="1.6" fill="none"/><path d="M13,6 Q18,3 19,7 Q15,8 13,6 Z" fill="#5e9a2f"/>',
    salt: '<path d="M4,19 L8,8 L11,14 L14,5 L20,19 Z" fill="#fff" stroke="#8fa3b0" stroke-width="1.1" stroke-linejoin="round"/><path d="M14,5 L13,19 M8,8 L8.5,19" stroke="#c7d4dc" stroke-width="1"/>',
    copper: '<path d="M3,17 L6,10 L18,10 L21,17 Z" fill="#d9822b" stroke="#8a4a14" stroke-width="1.1" stroke-linejoin="round"/><path d="M6,10 L18,10 L16.5,13 L7.5,13 Z" fill="#f0a95a"/><path d="M5,20 L19,20" stroke="#8a4a14" stroke-width="1.2" opacity=".4"/>',
  };
  const goodIcon = (r, size = 24) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${GOOD[r]}</svg>`;

  return { KIND, defs, tile, beach, camp, town, storm, goodIcon, hexPts };
})();
