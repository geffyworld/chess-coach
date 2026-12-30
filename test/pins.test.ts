import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { tactic } from '../src/tactics.ts';

vi.setConfig({ testTimeout: 60_000 });

/* One run of 60 random games, played in four parts because all of them together take about a minute. */
describe('a pinned piece named by the coach really has no move', () => {
  let seed = 11;
  let pins = 0;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

  it.each([1, 2, 3, 4])('part %i of the random games', () => {
    for (let game = 0; game < 15; game++) {
      const chess = new Chess();
      while (!chess.isGameOver() && chess.history().length < 80) {
        const moves = chess.moves({ verbose: true });
        const move = moves[Math.floor(random() * moves.length)];
        const found = tactic(chess.fen(), move);
        chess.move(move.san);
        if (!found?.text.includes("can't move")) continue;
        pins++;
        expect(chess.moves({ square: found.squares[0] }), chess.fen()).toEqual([]);
      }
    }
  });
  it('came across enough pins to mean something', () => expect(pins).toBeGreaterThan(5));
});
