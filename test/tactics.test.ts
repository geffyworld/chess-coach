import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { nodeEngine } from '../scripts/node-engine.ts';
import { moveFrom } from '../src/board-facts.ts';
import { hint, judge, study } from '../src/coach.ts';
import { reasonFor, theirReason } from '../src/reasons.ts';
import { tactic } from '../src/tactics.ts';

vi.setConfig({ testTimeout: 60_000 });

const engine = nodeEngine();
const told = async (fen: string, uci: string) => judge(engine, fen, await study(engine, fen), uci);
const seen = (fen: string, uci: string) => tactic(fen, moveFrom(fen, uci));

/** Geoff's game: queen to a4 pins the knight on c6. */
const QUEEN = 'r3k1nr/p3bppp/B1n1p3/4P3/3p4/2N2N2/PP3PPP/R1BQ1RK1 w kq - 0 13';

describe('ideas read off the board', () => {
  const cases: [name: string, fen: string, uci: string, kind: string | null, text?: string][] = [
    ['a pin to the king', QUEEN, 'd1a4', 'pin', "pins their knight on c6 to their king, so it can't move"],
    ['a pin to the queen', 'rnbqkb1r/ppp2ppp/3p1n2/4p3/4P3/3P4/PPP2PPP/RNBQKBNR w KQkq - 0 4', 'c1g5', 'pin', 'pins their knight on f6 to the queen behind it'],
    ['no pin when another piece stands in between', 'rnbqk2r/ppp1bppp/3p1n2/4p3/4P3/3P4/PPP2PPP/RNBQKBNR w KQkq - 0 4', 'c1g5', null],
    ['no pin when the attacker is simply taken', '4k3/1p3ppp/p1n5/8/8/8/PP2BPPP/4K3 w - - 0 1', 'e2b5', null],
    ['no pin when the piece can take the attacker', '4k3/3b4/8/8/8/8/4B3/4K3 w - - 0 1', 'e2b5', null],
    ['a queen pinned to the king, whatever it takes', '4k3/3p1p2/8/4q3/8/8/3P1PPP/3R1K2 w - - 0 1', 'd1e1', 'pin', "pins their queen on e5 to their king, so it can't get away"],
    ['a piece that stays pinned is not news', '4k3/pp3ppp/2n5/1B6/8/8/PP3PPP/4K3 w - - 0 1', 'b5a4', null],
    ['an attack on a pinned piece', '4k3/pp3ppp/2n5/1B6/3P4/8/PP3PPP/4K3 w - - 0 1', 'd4d5', 'stuck', "attacks their knight on c6, which is pinned to their king and can't move"],
    ['a queen behind the king', '4q3/8/8/4k3/8/8/6PP/R5K1 w - - 0 1', 'a1e1', 'skewer', 'gives check, with their queen on e8 behind the king'],
    ['a rook behind the queen', '1r4k1/5ppp/3q4/8/8/6P1/5P1P/2B3K1 w - - 0 1', 'c1f4', 'skewer', 'attacks their queen on d6, with their rook on b8 behind it'],
    ['no line attack when the front piece takes back', '3r2k1/5ppp/8/8/3q4/8/5PPP/2R3K1 w - - 0 1', 'c1d1', null],
    ['an uncovered check that also hits a queen', '4k3/q4ppp/8/4N3/8/8/5PPP/4R1K1 w - - 0 1', 'e5c6', 'uncover', 'uncovers a check from your rook, while your knight attacks their queen on a7'],
    ['taking the guard', '6k1/5ppp/5n2/3b2B1/8/8/5PPP/3R2K1 w - - 0 1', 'g5f6', 'unguard', 'takes the knight that guarded their bishop on d5'],
    ['a checkmate threat', 'r1bqkbnr/1ppp1ppp/p1n5/4p2Q/4P3/2N5/PPPP1PPP/R1B1KBNR w KQkq - 0 4', 'f1c4', 'threaten', 'threatens checkmate with queen takes f7'],
    ['a fork that starts with a capture', 'r3k3/ppp2ppp/8/1N6/8/8/PP3PPP/4K3 w q - 0 1', 'b5c7', 'fork', 'attacks their king and rook at the same time'],
    ['castling uncovers nothing', 'r2qk2r/ppp2ppp/8/8/8/8/PPP2PPP/R3K2R w KQkq - 0 1', 'e1g1', null]
  ];
  for (const [name, fen, uci, kind, text] of cases)
    it(name, () => {
      const found = seen(fen, uci);
      expect(found?.kind ?? null).toBe(kind);
      if (text) expect(found!.text).toBe(text);
    });
  it('is told from their side too', () => {
    expect(theirReason({ kind: 'pin', text: seen(QUEEN, 'd1a4')!.text })).toBe("pins your knight on c6 to your king, so it can't move");
  });
});

describe('the coach teaches them', () => {
  it('names the pin, and counts it as the habit', async () => {
    const advice = await told(QUEEN, 'd1a4');
    expect(advice).toMatchObject({ grade: 'best', habit: 'pin', chance: { pin: true } });
    expect(advice.why).toBe("This pins their knight on c6 to their king, so it can't move.");
  });
  it('mentions a fork that came with a capture', async () => {
    const fen = 'r3k3/ppp2ppp/8/1N6/8/8/PP3PPP/4K3 w q - 0 1';
    const advice = await told(fen, 'b5c7');
    expect(advice.habit).toBe('fork');
    expect(advice.why).toBe('You took a free pawn. This also attacks their king and rook at the same time.');
    expect(reasonFor(fen, 'b5c7')!.text).toBe('wins the pawn for free. It also attacks their king and rook at the same time');
  });
  it('asks before the move without giving it away', async () => {
    const fen = '4q3/8/8/4k3/8/8/6PP/R5K1 w - - 0 1';
    const help = await hint(engine, fen, await study(engine, fen));
    expect(help).toMatchObject({ habit: 'behind', title: 'Do two of their pieces stand in a line?', move: 'a1e1' });
    expect(help.clue).not.toContain('e1');
  });
  it('says what you missed', async () => {
    const advice = await told('4q3/8/8/4k3/8/8/6PP/R5K1 w - - 0 1', 'h2h3');
    expect(advice.habit).toBe('behind');
    expect(advice.why).toContain('their queen on e8 behind the king');
  });
  it('a pinned piece named by the coach really has no move', () => {
    let seed = 11;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    let pins = 0;
    for (let game = 0; game < 60; game++) {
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
    expect(pins).toBeGreaterThan(5);
  });
});
