'use strict';
// Night Heist maps, drawn as text. Nodes sit on even columns of even rows:
//   o street corner   $ vault (worth 3 loot, sounds an alarm)   P police station
// Links between nodes: - (across), | (down), / and \ (diagonal).
// Tunnels (thieves only) are listed as pairs of node labels. A label is a column
// letter and a row number, e.g. C4 (column C, row 4). Places name a few landmarks.
const MAPS = {
  harbor: {
    name: 'Harbor District',
    blurb: 'Foggy docks, warehouses and a lighthouse. Two vaults and a smugglers\' tunnel under the water.',
    theme: 'harbor',
    rows: String.raw`
o-o-o-o-o-o-o-o-o
|   | |   |  \  |
o-o-$-o-o-o-o-o-o
| |   |\| |   | |
o-o-o-o-P-o-o-o-o
|  /  |   |  \  |
o-o-o-o-o-o-o-o-o
| |   |   | |   |
o-o-o-o-o-o-$-o-o
|   |   |   |   |
o-o-o   o-o-o   o
`,
    tunnels: [['A6', 'G6'], ['B1', 'I6'], ['E6', 'I1']],
    places: { A1: 'Fish Market', I1: 'Lighthouse', C2: 'Customs Vault', E3: 'Harbor Police', G5: 'Shipping Bank', A6: 'Dry Dock', I6: 'Pier 9', E1: 'Old Chapel' },
  },
  museum: {
    name: 'Midnight Museum',
    blurb: 'Galleries joined by narrow doorways. Air ducts let thieves slip between wings.',
    theme: 'museum',
    rows: String.raw`
o-o-o   o-o-o   o
| | |   | | |   |
o-o-o-o-o-$-o-o-o
|     |     |   |
o-o-o-o-P-o-o-o-o
  |   |   |     |
o-o-o-o-o-o-o-o-o
| |   |     | | |
o-$-o-o   o-o-o-o
|   | |   |     |
o-o-o-o-o-o-o-o-o
`,
    tunnels: [['A1', 'I1'], ['C1', 'G6'], ['A6', 'I3'], ['F5', 'E1']],
    places: { A1: 'Egyptian Wing', I1: 'Rooftop Hatch', F2: 'Crown Jewels', E3: 'Security Desk', B5: 'Gold Mask Vault', A6: 'Loading Bay', I6: 'Cafe', E4: 'Grand Hall' },
  },
  oldtown: {
    name: 'Old Town Canals',
    blurb: 'A canal splits the town. Only three bridges cross it, but the sewers run underneath.',
    theme: 'canal',
    rows: String.raw`
o-o-o-o-o-o-o-o-o
|\  |   |  /|   |
o-o-o-$-o-o-o-o-o
|   |   |   |/  |
o-o-o-o-o-o-o-o-o
    |       |   |
o-o-o-o-P-o-o-o-o
|  /|   |   |\  |
o-o-o-o-o-o-$-o-o
|   |\  |   |   |
o-o-o-o-o-o-o-o-o
`,
    tunnels: [['A2', 'A5'], ['I2', 'H6'], ['D1', 'F4']],
    places: { A1: 'Clock Tower', D2: 'Merchant Vault', I3: 'North Bridge', E4: 'Watch House', G5: 'Goldsmiths', A6: 'Fish Steps', I6: 'Opera House', C3: 'Old Bridge' },
  },
  skyline: {
    name: 'Skyline Rooftops',
    blurb: 'Leap between rooftops. Few routes, long diagonals, and ziplines only thieves can ride.',
    theme: 'sky',
    rows: String.raw`
o-o   o-o-o   o-o
|  \ /  |  \ /  |
o   o-o-$-o-o   o
|  /|   |   |\  |
o-o-o-o-P-o-o-o-o
|\  |  / \  |  /|
o-o-$-o   o-o-o-o
|   | |   | |   |
o-o-o-o   o-o-o-o
`,
    tunnels: [['A1', 'I5'], ['I1', 'A5'], ['A3', 'I3']],
    places: { E2: 'Penthouse Safe', E3: 'Helipad', C4: 'Sky Bank', A1: 'Water Tower', I1: 'Neon Sign', D5: 'Fire Escape' },
  },
  casino: {
    name: 'Grand Casino',
    blurb: 'A compact gaming floor for smaller groups. Two vaults, one service corridor.',
    theme: 'casino',
    rows: String.raw`
o-o-o-o-o-o-o
| |   |   | |
o-$-o-P-o-o-o
|   |   |   |
o-o-o-o-o-$-o
| |   |   | |
o-o-o-o-o-o-o
`,
    tunnels: [['A1', 'G4'], ['G1', 'A4']],
    places: { B2: 'Cage Vault', F3: 'High Roller Room', D2: 'Pit Boss', A1: 'Bar', G4: 'Kitchen', A4: 'Valet' },
  },
};

const label = (col, row) => `${String.fromCharCode(65 + col)}${row + 1}`;

// Parse a map into nodes and links.
function parse(key) {
  const m = MAPS[key];
  const lines = m.rows.split('\n').filter((l, i, a) => !(i === 0 && l === '') && !(i === a.length - 1 && l === ''));
  const nodes = [], at = new Map();
  lines.forEach((line, y) => {
    if (y % 2) return;
    for (let x = 0; x < line.length; x += 2) {
      const ch = line[x];
      if (!'o$P'.includes(ch)) continue;
      const lab = label(x / 2, y / 2);
      at.set(`${x},${y}`, nodes.length);
      nodes.push({ id: nodes.length, label: lab, x: x / 2, y: y / 2, vault: ch === '$', station: ch === 'P', place: m.places[lab] || '' });
    }
  });
  const links = [];
  let where = '';
  const link = (a, b, tunnel = false) => {
    if (a === undefined || b === undefined) throw new Error(`${key}: bad link near ${where}`);
    links.push({ a, b, tunnel });
  };
  const ch = (x, y) => (lines[y] || '')[x] || ' ';
  lines.forEach((line, y) => {
    for (let x = 0; x < line.length; x++) {
      const c = line[x];
      where = `x=${x} y=${y} '${c}'`;
      if (c === '-' && y % 2 === 0) link(at.get(`${x - 1},${y}`), at.get(`${x + 1},${y}`));
      if (c === '|' && y % 2 === 1 && x % 2) throw new Error(`${key}: | on an odd column near ${where}`);
      if (c === '|' && y % 2 === 1) link(at.get(`${x},${y - 1}`), at.get(`${x},${y + 1}`));
      if ((c === '/' || c === '\\') && y % 2 === 1) {
        if (x % 2 === 0) throw new Error(`${key}: diagonal on an even column near ${where}`);
        // A diagonal spans two columns of nodes; find its two ends by walking.
        const dir = c === '/' ? 1 : -1;
        const ends = [];
        for (const sy of [-1, 1]) {
          // From the character, nodes are at (x + k, y + sy) with k chosen so x+k is even.
          const dx = sy === -1 ? dir : -dir;
          let nx = x + dx;
          if (nx % 2) nx += dx;
          ends.push(at.get(`${nx},${y + sy}`));
        }
        link(ends[0], ends[1]);
      }
    }
  });
  const byLabel = Object.fromEntries(nodes.map((n) => [n.label, n.id]));
  for (const [a, b] of m.tunnels) { where = `tunnel ${a}-${b}`; link(byLabel[a], byLabel[b], true); }
  const adj = nodes.map(() => []), tun = nodes.map(() => []);
  for (const l of links) {
    (l.tunnel ? tun : adj)[l.a].push(l.b);
    (l.tunnel ? tun : adj)[l.b].push(l.a);
  }
  void ch;
  return { key, name: m.name, blurb: m.blurb, theme: m.theme, nodes, links, adj, tun, width: Math.max(...nodes.map((n) => n.x)) + 1, height: Math.max(...nodes.map((n) => n.y)) + 1 };
}

const BOARDS = Object.fromEntries(Object.keys(MAPS).map((k) => [k, parse(k)]));
module.exports = { MAPS, BOARDS, parse };
