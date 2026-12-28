# Chess Coach

A private chess coach for a new player. You play a beatable opponent, and after each move the coach gives one plain-English tip tied to a habit worth repeating.

## How it works

- **Stockfish 19** (the small single-threaded build) runs inside the page and judges every move. There is no server.
- `src/coach.ts` turns that verdict into a tip. It may only say things that come from Stockfish or from `src/board-facts.ts`, which reads captures, checks and loose pieces straight from the board. When no habit fits, it says so.
- `src/opponent.ts` picks from Stockfish's ranked moves with beginner-sized slips. Stockfish's own rating limit starts at 1320, which is too strong for a first opponent.
- `src/game.ts` runs the game, and `src/main.ts` draws it.
- Games, settings and habit scores are saved in the browser on your device only.

## Working on it

```
npm install
npm run dev      # open the app locally
npm test         # check the coach on known positions, with the real engine
npm run audit    # play games and compare every tip with a deeper search
npm run build
```

Every push to `main` is tested and published to GitHub Pages.

## Licence

GPL-3.0. It includes [Stockfish.js](https://github.com/nmrugg/stockfish.js) and [chessground](https://github.com/lichess-org/chessground), which use the same licence.
