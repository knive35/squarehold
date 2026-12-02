# Squarehold

An online multiplayer territory game for 2 to 6 players. Grow your land one piece at a time, never touch a rival, and finish with the largest solid square.

## Rules
- Everyone starts with one cell of land. Each round, three pieces are offered; on your turn pick one, rotate or flip it, and place it.
- A piece must touch your own land along an edge and may never touch another player's land along an edge (corners are fine).
- Claiming a beacon ◆ earns a wall: a 3-cell barrier you can drop on any empty cells. Building a wall is a free action.
- No legal move means you pass. Turns last 60 seconds.
- After the last round, the largest solid square of your own land wins. Ties go to the most land.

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
