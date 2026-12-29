import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { nodeEngine } from '../scripts/node-engine.ts';
import { captureGain, gainOf, moveFrom, say } from '../src/board-facts.ts';
import { whyBetter } from '../src/compare.ts';
import { hint, judge, study } from '../src/coach.ts';
import { reasonFor } from '../src/reasons.ts';
import { parseInfo, winChance } from '../src/engine.ts';
import { LEVELS, pickMove } from '../src/opponent.ts';

// Other work on the same machine can slow Stockfish down a lot.
vi.setConfig({ testTimeout: 60_000 });

const engine = nodeEngine();
const after = (sans: string) => {
  const chess = new Chess();
  for (const san of sans.split(' ').filter(Boolean)) chess.move(san);
  return chess.fen();
};
const coach = async (sans: string, uci: string) => {
  const fen = after(sans);
  return judge(engine, fen, await study(engine, fen), uci);
};

describe('board facts', () => {
  it('counts captures on one square', () => {
    const chess = new Chess(after('e4 e5 Nf3 Nc6'));
    expect(gainOf(chess, moveFrom(chess.fen(), 'f3e5'))).toBe(-2);
    expect(captureGain(chess, 'e5')).toBe(0);
    expect(captureGain(new Chess(after('e4 e5 Nf3 Nf6')), 'e5')).toBe(1);
  });
  it('says moves in plain English', () => {
    expect(say(moveFrom(after('e4 e5 Qh5 Nc6 Bc4 Nf6'), 'h5f7'))).toBe('queen takes f7, checkmate');
    const knights = after('d4 d5 Nf3 e6 e3 c5');
    expect(say(moveFrom(knights, 'b1d2'))).toBe('knight on b1 to d2');
    expect(say(moveFrom(knights, 'f3e5'))).toBe('knight to e5');
  });
});

describe('engine lines', () => {
  it('reads scores and skips bounds', () => {
    expect(parseInfo('info depth 9 multipv 2 score cp -31 nodes 5 pv e7e5 g1f3')).toEqual({
      index: 2,
      line: { pv: ['e7e5', 'g1f3'], cp: -31, mate: null }
    });
    expect(parseInfo('info depth 9 score cp 12 lowerbound nodes 5 pv e2e4')).toBeNull();
    expect(winChance({ cp: 0, mate: null })).toBe(50);
  });
});

describe('coach', () => {
  it('warns about a checkmate threat', async () => {
    const advice = await coach('e4 e5 Qh5 Nc6 Bc4', 'g8f6');
    expect(advice).toMatchObject({ grade: 'bad', habit: 'threat', reply: 'h5f7' });
    expect(advice.why).toContain('checkmate');
  });
  it('sees that threat before the move', async () => {
    const fen = after('e4 e5 Qh5 Nc6 Bc4');
    const help = await hint(engine, fen, await study(engine, fen));
    expect(help.threat).toBe('They threaten checkmate with queen takes f7.');
  });
  it('praises stopping it', async () => {
    expect(await coach('e4 e5 Qh5 Nc6 Bc4', 'g7g6')).toMatchObject({ grade: 'best', habit: 'threat', better: null });
  });
  it('explains a bad trade', async () => {
    expect(await coach('e4 e5 Nf3 Nc6', 'f3e5')).toMatchObject({ grade: 'bad', habit: 'count', reply: 'c6e5' });
  });
  it('explains a loose piece', async () => {
    const advice = await coach('e4 e5', 'd1g4');
    expect(advice.habit).not.toBe('count');
    expect(await coach('e4 e5 Nf3 d6', 'f3g5')).toMatchObject({ grade: 'bad', habit: 'guard' });
  });
  it('points out a missed checkmate', async () => {
    expect(await coach('e4 e5 Qh5 Nc6 Bc4 Nf6', 'b1c3')).toMatchObject({ habit: 'forcing', betterMove: 'h5f7' });
  });
  it('praises a new piece', async () => {
    expect(await coach('e4 e5', 'g1f3')).toMatchObject({ grade: 'best', habit: 'develop' });
  });
});

describe('reasons', () => {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const cases: [fen: string, uci: string, text: string | null][] = [
    [START, 'e2e4', 'puts a pawn in the middle of the board and opens a path for a bishop'],
    [START, 'g1f3', 'brings out a new knight and covers d4 and e5 in the middle'],
    ['4r1k1/5ppp/8/8/4N3/8/5PPP/3R2K1 w - - 0 1', 'f2f3', 'guards your knight on e4'],
    ['4r1k1/5ppp/8/8/4N3/8/5PPP/3R2K1 w - - 0 1', 'e4c3', 'moves your knight to safety'],
    ['6k1/5ppp/2n5/8/8/5B2/5PPP/6K1 w - - 0 1', 'f3c6', 'wins the knight for free'],
    ['6k1/5ppp/8/3q4/8/2N5/5PPP/R5K1 w - - 0 1', 'a1a8', 'gives check, so they must answer it first'],
    ['6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1d8', 'is checkmate']
  ];
  for (const [fen, uci, text] of cases)
    it(`${uci}: ${text}`, () => {
      expect(reasonFor(fen, uci)?.text ?? null).toBe(text);
    });
  it('never says a piece is safe when a check only puts the capture off', async () => {
    for (const [fen, uci] of [
      ['2b1q1r1/3pk1bp/2p3p1/B4p2/2PNP1n1/PP1N4/5PPP/R2Q1RK1 w - - 3 24', 'a5b4'],
      ['2bk3r/3p2b1/2p1P1p1/7p/1BP3n1/PP3Q2/5PPP/R1N2RK1 w - - 1 30', 'b4a5']
    ])
      expect((await judge(engine, fen, await study(engine, fen), uci)).why).not.toContain('safe');
  });
});

describe('why the better move is better', () => {
  const compared = (fen: string, mine: string, better: string, slip = false) => whyBetter(fen, mine, better, reasonFor(fen, better), reasonFor(fen, mine), slip);
  it('compares the two squares when both moves bring out the same bishop', async () => {
    const advice = await coach('d4 Nf6 Nf3 d6 Nc3 d5', 'c1e3');
    expect(advice).toMatchObject({ grade: 'good', betterMove: 'c1f4' });
    expect(advice.reason).toBe('On e3 it shuts in your e2 pawn and other bishop. From f4 it reaches 9 squares, not 5.');
  });
  it('does not say the other bishop is shut in when it has another way out', () => {
    expect(compared('rnbqkbnr/1pp1pppp/p7/3p4/3P4/6P1/PPP1PP1P/RNBQKBNR w KQkq - 0 3', 'c1e3', 'g1f3')).toBe('It brings out a new knight and covers d4 and e5 in the middle. Your bishop on e3 blocks your e2 pawn.');
  });
  it('names the pawn that can chase a piece away', () => {
    expect(compared('r2qkbnr/ppp1p1pp/2n5/3p1p1b/5P2/P5PP/1PPPP1B1/RNBQK1NR w KQkq - 0 6', 'b1c3', 'g1f3')).toBe('It brings out a new knight and clears the way to castle. Your knight on c3 can be chased away by a pawn moving to d4.');
  });
  it('counts the middle squares', () => {
    expect(compared(after('e4 e5'), 'g1h3', 'g1f3')).toBe('From f3 it covers two of the four middle squares. From h3 it covers none.');
  });
  it('says nothing rather than repeat what the move played did too', () => {
    const fen = 'r1bq1r1k/6bp/1p6/pP2npp1/P3p3/2P2P2/R3Q1BP/1NB2RK1 w - - 0 22';
    expect(compared(fen, 'f1d1', 'a2d2')).toBeNull();
    expect(compared(fen, 'f1d1', 'a2d2', true)).toBe('It attacks their queen on d8.');
  });
});

describe('what the coach stops for', () => {
  it('lets a slip without a lesson pass, and stops for a lost piece', async () => {
    expect(await coach('e4 e5 Nf3 d6', 'f3g5')).toMatchObject({ pause: true, given: 3, chance: { guard: false } });
    expect(await coach('', 'e2e4')).toMatchObject({ pause: false, given: 0, habit: 'develop' });
  });
  it('asks questions that fit the move', async () => {
    const fen = after('');
    expect(await hint(engine, fen, await study(engine, fen))).toMatchObject({ title: 'Can a pawn step into the middle?', habit: 'develop' });
  });
  it('calls stalemate a draw', async () => {
    const fen = 'k7/8/8/8/1Q6/8/8/K7 w - - 0 1';
    expect(await judge(engine, fen, await study(engine, fen), 'b4b6')).toMatchObject({ grade: 'bad', habit: 'finish' });
  });
});

describe('opponents', () => {
  for (const level of LEVELS.slice(1))
    it(`${level.name} mostly takes a free queen`, async () => {
      for (const game of ['e4 d5 exd5 Qxd5 Nc3 Nf6', 'd4 d5 Bf4 Nc6 e3 Qd6']) {
        const fen = after(game);
        const lines = await engine.search(fen, { depth: level.depth, lines: 40 });
        let seed = 7;
        const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
        const picks = Array.from({ length: 200 }, () => moveFrom(fen, pickMove(fen, lines, level, { random })).captured);
        expect(picks.filter(p => p === 'q').length).toBeGreaterThanOrEqual(140);
      }
    });
});
