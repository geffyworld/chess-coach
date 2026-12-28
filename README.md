# Chess Coach

A private chess coach for a new player. You play a beatable opponent, and after each move the coach gives one plain-English tip tied to a habit worth repeating. Twelve short lessons and nine drills practise the same habits, and every game ends with its key moments.

## How it works

- **Stockfish 19** (the small single-threaded build) runs inside the page and judges every move. There is no server.
- `src/coach.ts` turns that verdict into a tip. It may only say things that come from Stockfish or from `src/board-facts.ts`, which reads captures, checks and loose pieces straight from the board. When no habit fits, it says so.
- `src/opponent.ts` picks from Stockfish's ranked moves with beginner-sized slips. Stockfish's own rating limit starts at 1320, which is too strong for a first opponent.
- `src/game.ts` runs the game, and `src/moments.ts` picks the key moments: usually three to five, never more than eight.
- `src/plan.ts` decides what to do today, which habit to work on and when to suggest less help or another opponent. `src/store.ts` saves progress and brings mistakes back after 1, 3 and 7 days.
- `src/finish.ts` holds won positions to play out against full-strength Stockfish.
- `src/lessons.ts` holds the lessons. `src/puzzles.json` holds the drill positions, which come from practice games: `scripts/make-puzzles.ts` finds them and `scripts/merge-puzzles.ts` joins the results.
- `src/screens/` holds one file per screen, and `src/main.ts` switches between them.
- `src/sw.js` keeps the app working without a connection.
- Everything is saved in the browser on your device only. Settings can save and load a backup file.

## Working on it

```
npm install
npm run dev      # open the app locally
npm test         # check the coach, lessons and drills with the real engine
npm run audit    # play games and compare every tip with a deeper search
npm run build
```

Every push to `main` is tested and published to GitHub Pages.

## Licence

GPL-3.0. It includes [Stockfish.js](https://github.com/nmrugg/stockfish.js) and [chessground](https://github.com/lichess-org/chessground), which use the same licence.
