import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { nodeEngine } from '../scripts/node-engine.ts';
import { playUci } from '../src/board-facts.ts';
import { FINISHES, failReason, finishState, stalemates } from '../src/finish.ts';

// Other work on the same machine can slow Stockfish down a lot.
vi.setConfig({ testTimeout: 60_000 });

const engine = nodeEngine();
const get = (id: string) => FINISHES.find(f => f.id === id)!;

describe('won positions', () => {
  it('are all won for White', async () => {
    for (const { id, fen } of FINISHES) {
      const [best] = await engine.search(fen, { depth: 14 });
      expect(best.cp, id).toBeGreaterThan(200);
    }
  });
  for (const id of ['two-rooks', 'queen', 'pawn'])
    it(`can be finished within the limit: ${id}`, { timeout: 90_000 }, async () => {
      const finish = get(id);
      const chess = new Chess(finish.fen);
      let used = 0;
      while (finishState(finish, chess, used) === 'on') {
        const [best] = await engine.search(chess.fen(), { depth: 14 });
        if (chess.turn() === 'w') used++;
        playUci(chess, best.pv[0]);
      }
      expect(finishState(finish, chess, used), `${used} moves`).toBe('done');
    });
  it('sees stalemate coming and explains it', () => {
    const chess = new Chess('k7/8/8/8/1Q6/8/8/K7 w - - 0 1');
    expect(stalemates(chess, 'b4b6')).toBe(true);
    expect(stalemates(chess, 'b4b5')).toBe(false);
    playUci(chess, 'b4b6');
    expect(finishState(get('queen'), chess, 1)).toBe('failed');
    expect(failReason(get('queen'), chess)).toContain('Stalemate');
  });
});
