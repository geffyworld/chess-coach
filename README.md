# Chess Coach

A private chess coach for a new player. You play a beatable opponent, and after each move the coach gives one plain-English tip tied to a habit worth repeating. Short lessons, drills and won positions to finish practise the same habits, and every game ends with its key moments.

## How it works

- **Stockfish 19** (the small single-threaded build) runs inside the page and judges every move. There is no server.
- `src/coach.ts` turns that verdict into a tip. It may only say things that come from Stockfish or from `src/board-facts.ts`, which reads captures, checks and loose pieces straight from the board. `src/reasons.ts` says why a move is good in the same way. When no habit fits, the coach says so and doesn't stop the game.
- `src/purpose.ts` explains quiet moves: what your move is for, what they would like to do next (Stockfish's best line if you could skip your move) and the question that finds such a move. You see the idea first, and the move only when you ask.
- `src/opponent.ts` picks from Stockfish's ranked moves the way a person of that level might: it takes free pieces, brings its pieces out, and slips. `scripts/ladder.ts` plays each level against a scripted beginner, or against another level. Neighbours are tuned so that the stronger one scores about 80%. Stockfish's own rating limit starts at 1320, which is too strong for a first opponent.
- `src/game.ts` runs the game, and `src/moments.ts` picks the key moments: usually three to five, never more than eight.
- When you can force checkmate within three moves, `src/game.ts` sets `mateIn`, and the board marks every square their king can go to. Settings turns this off, and it never shows in "On my own".
- `src/tryout.ts` lets you try other moves from any point in a game you are reviewing, then go back to it. Nothing you try is saved.
- `src/plan.ts` decides what to do today, which habit to work on and when to suggest less help or another opponent. `src/store.ts` saves progress and brings mistakes back after 1, 3 and 7 days.
- `src/lessons.ts` holds the lessons, and `src/finish.ts` the won positions to finish. `src/puzzles.json` holds the drill positions, which come from practice games: `scripts/make-puzzles.ts` finds them and `scripts/merge-puzzles.ts` joins the results. The first six positions of each kind are kept for check-ups, and `src/drills.ts` reserves six more like them.
- `src/screens/` holds one file per screen, and `src/main.ts` switches between them.
- `src/synth.ts` draws every sound as a wave, and `src/sound.ts` decides when each one plays. There are no sound files.
- `src/music.ts` composes the background music in the same way. `src/music-worker.ts` draws a track away from the page, and `src/music-player.ts` plays it. The tunes are original.
- `src/look.ts` names the themes, boards, piece sets and backgrounds, and `src/look.css` holds their colours. `src/style.css` lays the screens out, and `src/studio.css` gives buttons, cards and motion their look. The art is in `public/`; `scripts/art/` draws it.
- `src/sw.js` keeps the app working without a connection.
- Everything is saved in the browser on your device only. Settings can save and load a backup file.

## Working on it

```
npm install
npm run dev      # open the app locally
npm test         # check the coach, lessons and drills with the real engine
EVERY=1 npm test # the same, with every drill position instead of one in five
npm run audit    # play games and compare every tip with a deeper search
npm run build
```

Every push to `main` is tested and published to GitHub Pages.

## Licence

GPL-3.0. It includes [Stockfish.js](https://github.com/nmrugg/stockfish.js) and [chessground](https://github.com/lichess-org/chessground), which use the same licence. The 3D piece sets are pictures of [Chess Set](https://polyhaven.com/a/chess_set) by Riley Queen, which is in the public domain (CC0).
