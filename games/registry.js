'use strict';
// Every folder in games/ with a game.json is a game. To add one, see README.
const fs = require('fs');
const path = require('path');

const ID = /^[a-z0-9-]+$/;

function loadGames(dir = __dirname) {
  const games = [];
  for (const id of fs.readdirSync(dir)) {
    const folder = path.join(dir, id);
    const metaFile = path.join(folder, 'game.json');
    if (!ID.test(id) || !fs.existsSync(metaFile)) continue;
    const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
    const serverFile = path.join(folder, 'server.js');
    const publicDir = path.join(folder, 'public');
    games.push({
      id,
      title: meta.title || id,
      tagline: meta.tagline || '',
      description: meta.description || '',
      players: meta.players || '',
      minutes: meta.minutes || '',
      tags: meta.tags || [],
      color: meta.color || '#1e1b16',
      order: meta.order ?? 100,
      comingSoon: !!meta.comingSoon,
      // "puzzle" entries are single-player brain teasers shown in their own gallery section.
      kind: meta.kind === 'puzzle' ? 'puzzle' : 'game',
      url: `/games/${id}/`,
      cover: fs.existsSync(path.join(publicDir, 'cover.svg')) ? `/games/${id}/cover.svg`
        : fs.existsSync(path.join(publicDir, 'cover.png')) ? `/games/${id}/cover.png` : null,
      publicDir: fs.existsSync(publicDir) ? publicDir : null,
      attach: fs.existsSync(serverFile) ? require(serverFile) : null,
    });
  }
  return games.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
}

module.exports = { loadGames };
