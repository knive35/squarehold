# Game Gallery

A small hub of original online multiplayer browser games. The home page (`/`) is a gallery of every game; each game lives at `/games/<id>/`.

| Game | Folder | URL |
|---|---|---|
| Squarehold | `games/squarehold` | `/games/squarehold/` |
| Gomoku | `games/gomoku` | `/games/gomoku/` |
| Hexrecall | `games/hexrecall` | `/games/hexrecall/` |
| Nine Men's Morris | `games/morris` | `/games/morris/` |
| Twenty or One | `games/twentyorone` | `/games/twentyorone/` |
| Hangman Duel | `games/hangman` | `/games/hangman/` |
| Fleetfall | `games/fleetfall` | `/games/fleetfall/` |
| Driftlands | `games/driftlands` | `/games/driftlands/` |

## Adding a game
1. Copy `games/_template` to `games/<your-id>` (lowercase letters, numbers and dashes). The folder name is the game's id, URL and Socket.IO namespace.
2. Edit `game.json`: title, tagline, description, players, minutes, tags, card color, and `order` (lower shows first). Set `"comingSoon": true` to show a greyed-out card before it's playable; remove it to go live.
3. Put the client in `public/` (served at `/games/<id>/`). Add `public/cover.svg` or `cover.png` for the gallery card art. Connect with `io('/<id>')`.
4. Put server logic in `server.js`, exporting `function attach(io)`; it receives the game's own namespace.
5. Restart. The gallery picks it up from `/api/games` automatically; no other file needs editing.

Folders starting with `_` (like the template) are ignored.

# Squarehold

An online multiplayer territory game for 2 to 6 players. Grow your land one piece at a time, never touch a rival, and finish with the largest solid square.

## Rules
The full rulebook is in the game (Rulebook button, top right). In short:
- Everyone starts with one square of land and 1 swap ticket. All players share one tile line; on your turn you take the front tile, rotate or flip it, and place it.
- A tile must touch your own land along an edge and may never touch another player's land along an edge (corners are fine). Tiles can't cover stones or special squares.
- Special squares are claimed by surrounding them on all four sides:
  - Swap ticket: take any of the first 5 tiles in the line, or break a stone.
  - Stone: drop a blocking stone on any empty square.
  - Knife: cut one square out of a rival's land.
  - Gem: +1 point at the end.
  Stones, knives and breaking stones are free actions.
- 9 rounds by default, 90-second turns. Score = largest square (5x5 = 0, +1/-1 per size) + 3 crown points for the biggest square (split 1 each on a 2-3 way tie) + gems.

## Run locally
```
npm install
npm start        # gallery at http://localhost:3000
npm test         # rule tests for every game
```

## Deploy on Render (free)
1. Sign in at https://render.com with GitHub.
2. New → Blueprint, pick this repository. Render reads `render.yaml` and creates the web service.
3. Share the `onrender.com` link. Free services sleep after ~15 minutes idle and take about 30 seconds to wake.

Rooms live in server memory, so a restart or sleep ends games in progress.

# Gomoku

Classic five in a row for 2 players on a 15×15 or 19×19 board. Anyone past the first two people in a room watches. Colors swap every new game and the room keeps a win tally.

Room options (host): board size, **Classic** or **Blind** mode (every stone looks the same until the game ends, so you play from memory), and **Five or more** or **Exactly five** to win.

# Hexrecall

A memory and arithmetic race for 2 to 6 players. Each round, 19 numbers (1 to 9) appear on a honeycomb for 20, 30 or 45 seconds, then turn into letters A to S and a target appears. Buzz in, then pick three neighbouring cells in a straight line that add up to the target: +1 if right, -1 if wrong, already found, not a line, or out of time (10 seconds). The round ends when every line is found or after 60 seconds without a call. Highest score after 3, 5 or 10 rounds wins.

# Nine Men's Morris

The classic two-player mill game with standard rules: place 9 pieces each, then slide along the lines; every mill (three in a row) removes an opposing piece that isn't in a mill (unless all are). At three pieces you may fly anywhere (host can turn this off). Win by reducing the opponent to two pieces or leaving them with no move; 50 moving-phase moves without a capture is a draw. First two people play, others watch; colors swap each game.

# Twenty or One

A chip-betting card game for 2 to 6 players (chips only, no money). Number cards 0 to 10 come in four metals (Gold > Silver > Bronze > Stone); the deck also has × and √ cards. Each hand: ante 1, one hidden and two open number cards, a betting round, one more open card, a second betting round. Everyone then builds an equation from all 4 numbers with + − ÷ (a × replaces one of them; each √ goes on a number) and secretly picks High (closest to 20) or Low (closest to 1). Best High and best Low split the pot. No one may bet more per round than the smallest stack in the hand, so there are no side pots. Ends when one player has every chip or after 6/12/20 hands.

# Hangman Duel

Two-player hangman. The host picks a word length (4 to 10) and lives (5, 6, 8 or 10). Each player secretly locks in a word of that length, which must be in the English dictionary (about 275,000 words from the MIT-licensed `an-array-of-english-words` package, checked on the server). Players then alternate guessing letters (or the whole word) of each other's word; a miss costs a life. First to reveal the other's word wins; running out of lives loses. Who guesses first swaps each game.

# Fleetfall

Two-player hidden-fleet game on a 10×10 grid. Each player secretly places five ships (5, 4, 3, 3, 2) by hand or at random (host option: ships may not touch), then players alternate single shots. Hits, misses and sinkings are shown; a sunk ship's shape is revealed. First to sink the whole enemy fleet wins. Fleets stay on the server until the game ends. Who fires first swaps each game.

# Driftlands

An original settle-and-trade strategy game for 2 to 4 players on an illustrated hex island (all art is hand-made SVG in `public/art.js`). Tiles give reed, clay, fruit, salt or copper; marshes give nothing. Setup is snake order: each player places a camp on a corner and a path beside it, twice. Each turn roll two dice: matching tiles pay 1 good per camp and 2 per town. On a 7, anyone over the storm limit loses half their goods at random, and the roller moves the storm (which blocks its tile) and takes a random good from a neighbour. Build paths (reed + clay), camps (reed + clay + fruit + salt, 1 point), towns (2 fruit + 3 copper, 2 points) and monuments (2 salt + 2 copper + clay, 1 point, max 2). The longest unbroken trail of 5+ paths is worth 2 points. Trade at the market or offer trades to other players. First to the target wins. Turn timers auto-play for idle players.

Host setup options in the lobby (with Classic, Quick game, Epic and Friendly presets):

| Option | Choices |
| --- | --- |
| Island map | Shoreline (22 tiles), Little Cove (17), Great Shelf (27), Twin Isles (26), Lagoon Ring (27) |
| Tile layout | Random (6s and 8s never touch) or Balanced (also no same-kind or same-number neighbours) |
| Points to win | 8, 10, 12, 15 |
| Turn timer | 1, 2, 4 minutes |
| Storm on a 7 | Lose half above 7, 9 or 12 goods, or nobody loses goods |
| Starting goods | From the second camp, from both camps, or second camp plus a starter kit |
| Market rate | 4:1 or 3:1 (owning a town takes 1 off) |
