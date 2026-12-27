'use strict';
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { loadGames } = require('./games/registry');
const { loadChangelog } = require('./hub/changelog');
const { version } = require('./package.json');

const PORT = process.env.PORT || 3000;
const games = loadGames();
const changelog = loadChangelog();

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.get('/healthz', (_req, res) => res.send('ok'));

// Old Squarehold invite links (/?room=CODE) keep working.
app.get('/', (req, res, next) => {
  if (req.query.room) return res.redirect(`/games/squarehold/?room=${encodeURIComponent(req.query.room)}`);
  next();
});

app.get('/api/games', (_req, res) => {
  res.json(games.map(({ publicDir, attach, ...pub }) => pub));
});

app.get('/api/version', (_req, res) => res.json({ version }));
app.get('/api/changelog', (_req, res) => res.json(changelog));

for (const g of games) {
  if (g.publicDir) app.use(`/games/${g.id}`, express.static(g.publicDir));
  // Each game gets its own Socket.IO namespace: io('/<id>') on the client.
  if (g.attach && !g.comingSoon) g.attach(io.of(`/${g.id}`));
}

app.use(express.static(path.join(__dirname, 'hub', 'public')));

server.listen(PORT, () => {
  console.log(`Game hub ${version} on http://localhost:${PORT}`);
  for (const g of games) console.log(`  ${g.title}: http://localhost:${PORT}${g.url}`);
});
