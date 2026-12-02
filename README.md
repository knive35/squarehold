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
npm start        # http://localhost:3000
npm test         # game rule tests
```

## Deploy on Render (free)
1. Sign in at https://render.com with GitHub.
2. New → Blueprint, pick this repository. Render reads `render.yaml` and creates the web service.
3. Share the `onrender.com` link. Free services sleep after ~15 minutes idle and take about 30 seconds to wake.

Rooms live in server memory, so a restart or sleep ends games in progress.
