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
| Night Heist | `games/nightheist` | `/games/nightheist/` |
| Cornerstone | `games/cornerstone` | `/games/cornerstone/` |
| Fivefold | `games/fivefold` | `/games/fivefold/` |
| Ninegrid | `games/ninegrid` | `/games/ninegrid/` |
| Hedgerun | `games/hedgerun` | `/games/hedgerun/` |
| Last Grain | `games/lastgrain` | `/games/lastgrain/` |
| Veiled Peak | `games/veiledpeak` | `/games/veiledpeak/` |
| Called Shot | `games/calledshot` | `/games/calledshot/` |
| Omen Dice | `games/omendice` | `/games/omendice/` |
| Drystone | `games/drystone` | `/games/drystone/` |
| Shardcall | `games/shardcall` | `/games/shardcall/` |
| Sumstone | `games/sumstone` | `/games/sumstone/` |
| Fang & Flock | `games/fangflock` | `/games/fangflock/` |
| Glimpse | `games/glimpse` | `/games/glimpse/` |
| Vaultword | `games/vaultword` | `/games/vaultword/` |
| Undertone | `games/undertone` | `/games/undertone/` |

## Adding a game
1. Copy `games/_template` to `games/<your-id>` (lowercase letters, numbers and dashes). The folder name is the game's id, URL and Socket.IO namespace.
2. Edit `game.json`: title, tagline, description, players, minutes, tags, card color, and `order` (lower shows first). Set `"comingSoon": true` to show a greyed-out card before it's playable; remove it to go live.
3. Put the client in `public/` (served at `/games/<id>/`). Add `public/cover.svg` or `cover.png` for the gallery card art. Connect with `io('/<id>')`.
4. Put server logic in `server.js`, exporting `function attach(io)`; it receives the game's own namespace.
5. Restart. The gallery picks it up from `/api/games` automatically; no other file needs editing.

Folders starting with `_` (like the template) are ignored.

## Bots
Every multiplayer game has bots. Newer games create them inside `game.js` from a lobby setting. The others share `games/_shared/bots.js`, where a bot sits in the room like a person:
- The host uses **Add bot**, **Remove bot** and **Bot skill** (Easy, Normal, Hard) in the lobby (`hub/public/bots.js`). A friend who joins a full lobby takes a bot's seat.
- Each game's `bot.js` exports `pending(game, id, level)` (is there a decision to make, and how long to think) and `act(game, id, level, now)` (make it). Bots only use what a player in their seat could know, and they pause while nobody is connected.
- `games/_shared/test/bots.test.js` plays full bot games at every skill, then a person against bots through each server.

## Adding a puzzle
Puzzles are single-player. The gallery shows them as one **Puzzles** card, which opens `/puzzles/` (`hub/public/puzzles/`) where every puzzle is listed.
1. Create `games/<id>/` with a `game.json` that has `"kind": "puzzle"` (players is shown as written, e.g. `"Solo"`).
2. Put the page in `public/`. No `server.js` is needed. Pages can use the shared `/puzzle.css` and `/puzzle.js` (toast, dialogs, local storage helpers) from `hub/public`.
3. Keep the puzzle logic in a file that also loads in Node (see `games/horses/public/logic.js`) and add a test under `test/` to `npm test`.

| Puzzle | Folder | URL |
| --- | --- | --- |
| 25 Horses | `games/horses` | `/games/horses/` |
| Pancake Flip | `games/pancakes` | `/games/pancakes/` |
| Twelve Coins | `games/coins` | `/games/coins/` |
| Water Jugs | `games/jugs` | `/games/jugs/` |
| Eight Queens | `games/queens` | `/games/queens/` |
| Shikaku | `games/shikaku` | `/games/shikaku/` |

## Releases
The version lives in `package.json`, and [CHANGELOG.md](CHANGELOG.md) says what each release changed. The gallery footer shows the version, and `/changelog/` lists every release. Every pull request that changes the site is one release:
1. Run `npm version <minor|patch|major> --no-git-tag-version`.
   - **minor** (1.29.0 to 1.30.0): a new game, puzzle or feature.
   - **patch** (1.29.0 to 1.29.1): fixes and small polish only.
   - **major** (1.29.0 to 2.0.0): a big change to the whole site.
2. Add the release at the top of `CHANGELOG.md`, as `## 1.30.0 - 2026-12-31 - Title` with a bullet for each change, written for players.

`npm test` fails if the two don't match. When the pull request is merged, `.github/workflows/release.yml` creates the matching `v1.30.0` tag and GitHub release.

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

# Night Heist

An original hidden-movement heist for 3 to 14 players, inspired by the thieves and corrupt police match in season 2 of The Devil's Plan. Everyone knows who the thieves are. The rest are police in colour squads, and a few officers are secretly moles who know the thieves and share their hidden chat.

How a round works:

- **Thieves** each secretly move along streets or through thief-only tunnels, grabbing the loot on every corner they pass. They can't step onto a squad. A vault holds 3 loot, but cracking one sounds an alarm everyone hears.
- **Police**: every officer votes on where their squad drives and whether to **search** or **arrest** there. The most popular vote wins.
  - A search shows only that squad the rounds when a thief stood on that corner.
  - An arrest catches every thief on that corner.

Thieves win by reaching the loot target. Police win by arresting every thief, or when dawn comes. At the end, each squad votes on its mole. A mole named by more than half their squad loses their share of a thief win. Chat channels: everyone, each squad, and the hidden hideout chat.

Roles scale with the player count (the host can override any of them):

| Players | Thieves | Squads | Moles | Loot target |
| --- | --- | --- | --- | --- |
| 3-5 | 1 | 1-2 | 0 | 8 |
| 6-9 | 2 | 2 | 1 | 12 |
| 10 | 2 | 3 | 2 | 12 |
| 11-14 | 3 | 3 | 2 | 16 |

Maps (`games/nightheist/maps.js`, drawn as text so new ones are easy to add):

| Map | Corners | What makes it different |
| --- | --- | --- |
| Harbor District | 52 | The original layout |
| Midnight Museum | 51 | Walled galleries with air ducts |
| Old Town Canals | 54 | A canal crossed by 3 bridges, with sewers underneath |
| Skyline Rooftops | 39 | Rooftops with long diagonals and ziplines |
| Grand Casino | 28 | Compact, for small groups |

Other host options:

| Option | Choices |
| --- | --- |
| Rounds | 10, 15 or 20 |
| Time per phase | 30, 60 or 90 seconds |
| Thief speed | 1 to 3 |
| Squad speed | 1 to 3 |
| Witness sightings | Every thief's corner is revealed every 3 or 5 rounds, or never |
| Arrests | Police seize the thief's loot or not |

# Cornerstone

An original corner-touch tile-laying game for 2 to 4 players. Each colour has the 21 shapes made of 1 to 5 squares (`public/shapes.js`, shared by the server and the browser).

- Your first stone covers your starting corner.
- After that, each new stone must touch your own colour at a corner, and never along a side.
- A colour with no legal move is out. The game ends when no colour can move.
- Players rotate and flip stones, see a live ghost that shows whether the move is legal, and see dots marking the corners where their colour can grow.
- If the turn timer runs out, the game places your biggest legal stone for you.

Host options:

| Option | Choices |
| --- | --- |
| Garden | Open Meadow, Moon Lake (pond in the middle), Crossroads (plus shape), Diamond |
| Board size | 14, 17 or 20 |
| 2 players | Each plays two colours, or a duel with one colour each starting inland |
| Scoring | Classic (minus squares left; +15 for placing everything, +20 if the last stone was the single square) or squares covered |
| Stone set | All 21 shapes, or a quick set of the 9 smallest |
| Turn timer | 30 seconds, 1 minute or 2 minutes |

# Fivefold

An original team card-and-board game for 2 to 12 players. The board is 10x10 and shows every non-jack card from two decks twice, laid out in a spiral or shuffled. The four gold corners are free and count for every team.

- **Teams:** players sit in alternating teams: Ember, Tide and Grove.
- **Hand size** depends on the player count: 7 cards for 2 players, down to 3 for 10 to 12.
- **Your turn:** play a card and place a chip on a matching open space, then draw.
- **Jacks:**
  - Wild jacks (♦ ♣) go on any open space.
  - Cut jacks (♠ ♥) remove an opposing chip that isn't in a finished line.
- **Lines:** a finished line locks its chips. A team's next line may reuse one chip from an earlier line.
- **Dead cards:** if both spaces for a card are taken, you can swap it, once per turn.
- **Timer:** if your turn runs out, the game plays a random card for you.

Host options:

| Option | Choices |
| --- | --- |
| Teams | Auto (3 for 3 or 9 players, else 2), 2 or 3 |
| Lines to win | Auto (2 with two teams, 1 with three), 1, 2 or 3 |
| Line length | 5, or 4 for a quick game |
| Board | Spiral or shuffled |
| Turn timer | 30 seconds, 1 minute or 2 minutes |

# Ninegrid

An original advanced three-in-a-row game for 2 players, Sun against Moon, or 1 player against a practice bot. Others in the room watch. Openers alternate each round.

- **Nine boards** (main mode): nine small 3x3 boards inside a big one. Win a small board with three in a row. The space you pick sends your rival to the matching board. Sent to a finished board, you may play in any open board. Win three boards in a line; if nobody does, more boards wins.
- **Fading:** each side keeps only 3 marks on a 3x3 board (or 4 on a 4x4 board, 4 in a row). Placing one more removes your oldest; the mark about to fade is shown dimmed.
- **Wide:** a 5x5, 6x6 or 7x7 board, 4 in a row wins.
- **Classic:** the plain 3x3 game.
- **Timer:** if your turn runs out, a random legal move is played for you.

Host options:

| Option | Choices |
| --- | --- |
| Mode | Nine boards, Fading, Wide or Classic |
| Big board win (nine boards) | 3 boards in a line, or most boards once all are decided |
| Sent to a finished board (nine boards) | Free move, or no sending at all |
| Board size (wide) | 5x5, 6x6 or 7x7 |
| Marks kept (fading) | 3 on 3x3, or 4 on 4x4 |
| Match | Single round, best of 3 or best of 5 |
| Turn timer | None, 15 s, 30 s or 1 minute |
| Opponent | Another player or the bot |

# Puzzles

Each puzzle checks your answer, gives step-by-step hints, and can show or play out the best solution.

- **25 Horses:** 25 horses with hidden speeds and a 5-lane track. Races only give the finishing order. Your answer counts only when your races prove the top 3. The best is 7 races, and the solution can play out on your horses. A hint option greys out horses that can no longer be top 3.
- **Pancake Flip:** sort a stack of 4 to 10 pancakes with prefix flips. An optimal solver (IDA* with the gap heuristic) shows the fewest possible flips and the next best flip. The burnt option means every pancake must also end golden side up.
- **Twelve Coins:** find the fake coin with a balance scale. Versions: 12 coins (heavier or lighter, 3 weighings), 9 coins (heavier, 2 weighings) and 27 coins (heavier, 3 weighings). A "tricky scale" option picks the fake as late as possible, so guessing never works.
- **Water Jugs:** 7 levels of measuring with unmarked jugs, with or without a tap. A breadth-first solver gives the fewest moves and hints. Your best moves per level are saved in the browser.
- **Eight Queens:** place n queens on a 4×4 to 10×10 board. Every distinct solution you find is saved (92 on 8×8). Hints suggest a safe square or which queen to move.
- **Shikaku:** split the grid into rectangles so each holds exactly one number equal to its area. Drag to draw, tap to remove. A built-in generator makes fresh puzzles with exactly one solution (checked by an exact-cover solver) in 5×5, 7×7, 10×10, 12×12, 15×15 and 10×15, at easy, medium or hard. Puzzle codes like `10H-4821` replay the same puzzle anywhere, and there's a puzzle of the day. Options: mark rectangles that can't be right, fade finished numbers, show the size while drawing, hide the timer. Hints point out a wrong rectangle or a number that only fits one way. Best times (hint-free) and solve counts are saved per size and difficulty, and an unfinished puzzle resumes on reload.

# Hedgerun

An original race-and-block strategy game for 2 to 4 runners: Fox, Hare, Badger and Wren. Bots can fill empty seats.

- **Goal:** each runner starts in the middle of one edge. The first to reach any square on the opposite edge wins.
- **Your turn:** either step one square, or plant a hedge two squares long in the paths between squares.
- **Hedge rules:** hedges can't overlap or cross, and a hedge may never cut any runner off from their goal (checked with a path search).
- **Jumping:** you can jump over a runner next to you. With "full" jumping, if a hedge or the edge is behind them, you step diagonally around them instead.
- **Bots:**
  - "Crafty" bots plant the hedge that slows the leading rival most for the least cost to themselves.
  - "Easy-going" bots mostly just run.
- **Timer:** if your timer runs out, you take a step along your shortest route.

Host options:

| Option | Choices |
| --- | --- |
| Garden | 7x7, 9x9 or 11x11 |
| Hedges each | Auto (10 for 2 runners, 5 for 3 or 4, scaled to the garden), 5, 8, 10 or 15 |
| Jumping | Full (with side steps) or straight only |
| Bots | 0 to 3, crafty or easy-going |
| Turn timer | None, 30 s, 1 or 2 minutes |

# Last Grain

An original sealed time auction for 2 to 8 players. Bots can fill empty seats.

- **Sand:** everyone starts with the same hourglass (time bank). It has to last the whole game.
- **Each round:** everyone presses and holds the big hourglass (or the space bar). When everyone is ready, a short countdown runs. Letting go during the countdown sits the round out for free, and nobody else learns of it.
- **The auction:** after the countdown, your sand drains while you hold. Let go whenever you like; an empty hourglass lets go for you. The longest hold wins the round's gem, everyone pays for what they held, and holds within 0.01 s are a tie with no winner.
- **Hidden information:** no one sees when the others let go. The server only messages the player who let go, so there's no tell on the network either.
- **End:** most gems wins; more sand left breaks ties. Everything (all times and banks) is revealed at the end.
- **Bots:** three hidden styles (steady, gambler, patient). Each round they bid around their fair share of the sand with some noise, sometimes sit out, push harder when behind late, and pour everything into the last round.
- **Fake button (bluff mode, host option):** every player has a lantern that glows while they hold anything, and all lanterns are public. The fake button (or the F key) lights your lantern without spending sand and can't win. So a real let-go shows, unless you press the fake button first to cover it. Each round you use it costs one bluff (3, 5 or unlimited per game). Bots bluff too: they sometimes keep a lantern lit after sitting out or letting go.
- If nobody is ready after 20 seconds the countdown starts anyway. Disconnecting while holding counts as letting go.

Host options (with Quick / Standard / Long / Marathon presets):

| Option | Choices |
| --- | --- |
| Sand each | 1, 2, 5 or 10 minutes |
| Rounds | 5, 9, 13 or 19 |
| Reveal after each round | Only who won, who won and their time, or everyone's times |
| Rivals' hourglasses | Hidden or shown |
| Your clock while holding | Shown or hidden (count in your head) |
| Countdown | 3 or 5 seconds |
| Last round | Worth 1 or 2 gems |
| Fake button | Off, or on with 3, 5 or unlimited bluffs each |
| Bots | 0 to 5 |


# Called Shot

An original hold'em variant for 2 to 6 players with numbered cards and called shots. Bots can fill empty seats.

- **Deck:** the numbers 1 to 10, four of each, no suits (so no flushes). Hands from best to worst: four of a kind, full house, straight, three of a kind, two pair, pair, high card.
- **Each hand:** everyone antes and gets 2 private cards. Two shared cards go up, a betting round, two more shared cards, a second betting round. Your hand is the best five of your 2 + the 4 shared.
- **Betting:** no checking (the opener bets at least 1 or folds). Nobody can put more into a hand than the smallest stack had at the start, so there are never side pots.
- **Called shots:** before the showdown, each player still in may name one hand by type and top number (e.g. *Straight to 8*, *Two pair, 7s up*, *Full house, 3s full*) or hold fire. Any hand that matches a called shot counts for nothing. The best hand left wins; ties go to the hand's numbers, then the higher private card, then the other. If every hand is shot down, the pot is split.
- **Escape line (default):** players x start / (players - 1), e.g. 75 with five players on 60. Reach it after a hand to pay it and escape; anything over is shared among those still in. The last player left, or anyone who goes broke, is caught.
- **Bots:** three styles (careful, bold, sly). They estimate their odds by dealing out the unseen cards a few hundred times, bet by those odds and the pot, and call a shot on the rival hand that most often beats them.

Host options (with Quick / Classic / Deep stacks presets):

| Option | Choices |
| --- | --- |
| Starting chips | 24, 40, 60 or 100 |
| How it ends | Escape line, or last one standing |
| Ante | 1 chip, or rising (+1 every 5 hands) |
| Called shots | Out loud in turn, or sealed until the showdown |
| Time per move | 20, 30 or 60 seconds, or no limit (timeouts fold) |
| Hand limit | None, 15 or 30 |
| Bots | 0 to 5 |


# Omen Dice

An original three-dice game for 2 to 6 players: cast three dice at a time, and foretell your own round score. Bots can fill empty seats.

- **Dice:** each round every player rolls 9 bone dice that everyone sees, plus a ruby and a sapphire veiled die only they can see.
- **Moon cards:** after the roll, each player secretly foretells their round score: New Moon (0), Crescent (above 0, under 7), Half Moon (7 to 10) or Full Moon (over 10).
- **Three casts a round:** each player plays three unused dice. Best first: Triple, Run (no 6-1 wrap unless turned on; wrap runs rank lowest), Pair, Single. Equal hands compare the numbers; identical hands tie. Two dice are left over.
- **Points per cast** by place: 2 players 6/0, 3 players 6/3/0, 4 players 6/3/1/0, 5 players 6/3/2/1/0, 6 players 6/4/3/2/1/0. Ties share the places' points, rounded down to a half.
- **Order:** in turn, the last cast's best hand goes first (ties: higher total), so later players see earlier casts; veiled dice show as an eye until the cast resolves. Or sealed, everyone at once.
- **End of round:** a right moon doubles the round's points; a right New Moon pays the jackpot instead. Highest total after the last round wins.
- **Bots** enumerate every way to split their dice into three casts, model rivals as a mix of strong and dump-low casts, use the casts already on the table, and pick the moon and cast worth the most.

Host options (with Quick / Classic / Sealed / Long night presets):

| Option | Choices |
| --- | --- |
| Rounds | 3, 4 or 6 |
| Veiled dice each | 2, 1 or none |
| Casting order | In turn (winner first) or sealed |
| New Moon jackpot | Auto (20 / 30 / 40 by table size), 40, 25 or none |
| Runs | Straight only, or also 5-6-1 and 6-1-2 |
| Time per move | 30, 60 or 90 seconds, or no limit (timeouts play a bot move) |
| Bots | 0 to 5 |


# Shardcall

An original bluffing bet for 2 to 8 players about coloured glass shards. Bots can fill empty seats.

- **Shards:** 10 each of Ember, Amber, Moss, Tide and Dusk, plus Prism shards (5, 10 or 15) that count as every colour. Prism can't be claimed on its own.
- **Purse:** coins and lenses. Each round you're dealt one shard per lens and see only your own. Your last lens can't be staked.
- **Claim:** the opener claims "at least N of a colour across all hands" and stakes coins and/or lenses (at least one).
- **Trust or doubt:** the next player Trusts (the stake goes back; they make a higher claim in any colour with their own stake) or Doubts (puts in at least the claim's stake; more is a raise). Claimer and doubter then call, raise or fold until stakes match. Raises are capped at what the other side could match; a short stack can call all in and the extra goes back.
- **Showdown:** all hands are shown; the claim holds if the colour plus Prisms reaches N. A fold shows nothing. The winner takes the loser's stake; lenses won become coins, lenses lost shrink the loser's hand.
- **Flow:** the loser opens the next round. 1 coin buys back a lens up to the starting count. Toll (option): from round 10, every 5 rounds everyone pays a coin. 0 coins and you're out.
- **End:** when only a few players are left (auto: 3 at 6+ players, 2 at 4-5, else 1) or at the round limit. Highest coins + lenses wins.
- **Bots** estimate each colour's count from their own hand and the unseen deck, read other players' claims as a hint, trust and claim higher when a likely claim exists, doubt when the standing claim looks worse, and call, raise or fold by the pot odds.

Host options (with Quick / Classic / Survival / Wild prisms presets):

| Option | Choices |
| --- | --- |
| Starting coins | 5, 8 or 12 |
| Lenses (shards in hand) | 3 to 6 |
| Prism shards | 5, 10 or 15 |
| Game ends when | Auto, or 1 / 2 / 3 players are left |
| Round limit | 12, 20, 30 or none |
| Toll | On or off |
| Buying lenses | On or off |
| Time per move | 30, 60 or 90 seconds, or no limit (timeouts play a bot move) |
| Bots | 0 to 7 |

# Vaultword

An original code-cracking race for 1 to 8 players. Bots can fill empty seats.

- **Vault:** 26 cards, A to Z. Each has its own number, one of four shapes and one of four colours. Exactly four cards fit every clue; their letters in alphabetical order are the code.
- **Clues:** sums, differences and products, how many colours and shapes, and which colour or shape is most or least common. The generator (`public/logic.js`) checks all 14,950 sets of four, so every vault has one answer.
- **Buzz:** the first to buzz has 10 seconds to enter the code while the vault clock stops. A wrong code, or no code, shuts them out until the next vault.
- **Escape** (3+ players): whoever cracks a code is out safely and the rest get a new vault. The last one left is trapped. Three unopened vaults in a row trap everyone still inside.
- **Points race:** a point per code, first to the target. Starting alone gives a solo practice run.
- **Bots** take a random time by skill and sometimes answer with a set that misses one clue.

Host options (with Escape / Points race / Warm-up / Mastermind presets):

| Option | Choices |
| --- | --- |
| Format | Escape or points race |
| Codes to win (race) | 3, 5 or 7 |
| Clues | Direct, Classic or Cryptic |
| Numbers | 1 to 26 or 1 to 40 |
| Time per vault | 2, 3 or 5 minutes, or no limit |
| Time to answer | 10, 15 or 20 seconds |
| Wrong code (race) | Shut out, or shut out and lose a point |
| Bots | 0 to 7, slow / steady / quick |

# Undertone

An original hidden word game for 2 to 8 players. Bots can fill empty seats.

- **Words:** everyone is dealt five common nouns and secretly hides one per round (or picks any noun, as a host option). A private tester shows how strong a signal would be before the round starts.
- **Sending:** once a round each, players send single nouns as signals. Everyone sees each signal's strength: how close in meaning it is to the hidden word. 95% or more ends the sending. If the sender never gets there, the closest word nobody has heard yet is given away.
- **Guessing:** everyone else writes one guess in secret, and all are shown together. A few extra guesses per game allow a second answer, one per hidden word.
- **Scoring:** a right guess is 1 point and ends the turn. If nobody has it, the sender scores 1, then 2, then 3 over three stages. The last round counts double.
- **Strength** is the signal's rank among about 10,000 nouns by word-vector similarity (closest 99.8%, 12th 95%, 100th 82%, 1,000th 53%). It runs on the server from files in `games/undertone/data`, with no outside service. Those files come from ConceptNet Numberbatch (CC BY-SA 4.0); see `data/README.md` for credits and `tools/build_words.py` to rebuild them.
- **Bots** send words that are close to the hidden word but have nearer neighbours of their own, and guess by comparing every word the game might deal against the signals, with a skill-based blur.

Host options (with Classic / Quick / Full broadcast / Your own words presets):

| Option | Choices |
| --- | --- |
| Hidden words | Everyday, mixed, ideas and double meanings, or players' own |
| Rounds | 1, 2 or 3 |
| Signals per stage | 3, 5 or 10 |
| Clear signal at | 90, 95 or 98% |
| If no signal is clear | Closest word is given away, or nothing extra |
| Extra guesses | 0 to 3 per player |
| Time to pick and test | 45 or 90 seconds, 3 or 5 minutes |
| Time to send | 1, 2, 5 or 15 minutes |
| Time to guess | 30 seconds, 1, 2 or 5 minutes |
| Last round | Double or normal points |
| Wrong guesses | Just wrong, or show how close they were |
| Bots | 0 to 7, easy / normal / sharp |
