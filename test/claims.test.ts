/* Sentences that reviewers found to be false in real games, and rules the coach must keep. */
import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { nodeEngine } from '../scripts/node-engine.ts';
import { hint, judge, study } from '../src/coach.ts';
import { DRILL_GROUPS, PUZZLE_KINDS, firstCheckup, puzzle, puzzleCount, round } from '../src/drills.ts';
import { FINISHES, finishState, teachingMove } from '../src/finish.ts';
import { LESSONS } from '../src/lessons.ts';
import { LEVELS, opponentMove, pickMove } from '../src/opponent.ts';
import { playUci } from '../src/board-facts.ts';
import type { LastMove } from '../src/reasons.ts';

// Other work on the same machine can slow Stockfish down a lot.
vi.setConfig({ testTimeout: 60_000 });

const engine = nodeEngine();
const told = async (fen: string, uci: string, last?: LastMove) => judge(engine, fen, await study(engine, fen), uci, last);
const asked = async (fen: string, last?: LastMove) => hint(engine, fen, await study(engine, fen), last);
const PIN = '8/5p2/2pk1p2/1P3R1r/3p1r2/3K4/8/8 b - - 0 41';
const TAKEN = 'r2qkbnr/ppp1pppp/2np4/6B1/8/3P3b/PPP1PPPP/RN1QKB1R w KQkq - 0 5';
const BISHOP_TOOK_KNIGHT: LastMove = { uci: 'c8h3', captured: 'n' };

describe('verdicts', () => {
  it('a rook given away in a won game is a mistake, and not praised', async () => {
    const advice = await told('r3k3/ppp4p/5pp1/3p1n2/1P6/r3p1PP/1K2P3/5BNR b - - 1 34', 'a3a2');
    expect(advice).toMatchObject({ grade: 'bad', habit: 'guard', reply: 'b2a2' });
    expect(advice.why).toContain('Their king can take it');
  });
  it('names the piece that was already in danger, not the one that moved', async () => {
    const { why } = await told('r3kb1r/p1p2ppp/2n1q1n1/8/1p6/NP2P2P/P1P4P/R1B1QRK1 w kq - 0 17', 'e1e2');
    expect(why).toContain('knight on a3 was already in danger');
  });
  it('names the bishop that hangs, and never calls it an even trade', async () => {
    const advice = await told('r4rk1/pppb1ppp/8/3pP3/1b1QPP1q/2N5/PPP1N1BP/R1B2RK1 b - - 0 16', 'd5e4');
    // The best alternative loses material too, but queen takes b4 still wins the bishop.
    expect(advice.why).toContain('your bishop');
    expect(advice.why).not.toMatch(/even|strong/i);
  });
  it('sees that a pawn move allows checkmate, even in a lost game', async () => {
    const advice = await told('8/p5p1/7k/1p2PQ2/5Ppr/1P6/P1P4R/2BR2K1 b - - 0 35', 'a7a5');
    expect(['weak', 'bad']).toContain(advice.grade);
    expect(advice.why).toContain('checkmate');
  });
  it('does not praise castling when it is a mistake', async () => {
    const advice = await told('r2qkbnr/ppp1ppp1/2np4/7p/4P3/2N2P2/PPPPBP1P/R1BQK2R w KQkq - 0 6', 'e1g1');
    expect(['weak', 'bad']).toContain(advice.grade);
    expect(advice.why).toContain('Castling can wait');
    expect(advice.why).not.toMatch(/safe/i);
  });
  it('taking back is an even trade, not a piece won', async () => {
    const { why } = await told(TAKEN, 'g2h3', BISHOP_TOOK_KNIGHT);
    expect(why).toBe('You took back, so nothing is lost.');
    const { title, reason } = await asked(TAKEN, BISHOP_TOOK_KNIGHT);
    expect(title).toBe('They took. Can you take back?');
    expect(reason).not.toMatch(/wins|free/);
    expect((await told(TAKEN, 'b1c3', BISHOP_TOOK_KNIGHT)).why).toContain('you could have taken back');
  });
  it('does not count a chain of captures it has not seen', async () => {
    const { why } = await told('2kr3r/pppq1ppp/8/3Pp3/1n3P2/3B2PP/P1PP3Q/R1B1K3 b Q - 0 14', 'd7d5', { uci: 'e4d5', captured: 'n' });
    expect(why).not.toMatch(/cost you \d/);
  });
  it('a pawn that is taken at once does not get closer to a queen', async () => {
    expect((await asked('rn1qkbnr/pp2p1pp/5P2/1p1p1b2/8/N7/PPPP1PPP/R1BQK1NR w KQkq - 0 6')).reason ?? '').not.toContain('becoming a queen');
  });
  it('a lost rook is a lost rook, not a pin', async () => {
    const { why } = await told(PIN, 'f4f3');
    expect(why).not.toMatch(/pin/i);
    expect(why).toContain('rook');
  });
  it('mentions a queen that was there to take, even when you are still fine', async () => {
    const advice = await told('2kr3r/1ppbqp2/2n5/pB1p3p/3P1P1P/P5P1/P1P3K1/3RR3 w - - 1 19', 'b5e2');
    expect(advice.why).toContain('queen on e7');
    expect(advice.betterMove).toBe('e1e7');
    expect(advice.why).not.toMatch(/solid|strong/i);
  });
  it('never calls a check a good idea only because it is a check', async () => {
    const help = await asked('8/4kp2/5p2/1p6/5R2/1K6/8/2r5 b - - 4 46');
    expect(help.reason ?? '').not.toContain('gives check');
  });
  it('a missed checkmate in one says so, however won the game is', async () => {
    const advice = await told('6k1/5ppp/8/8/8/8/1Q3PPP/3R2K1 w - - 0 1', 'b2b3');
    expect(advice.missedMate).toBe(true);
    expect(advice.why).toContain('checkmate in one move');
  });
  it('every hint has a clue that does not name the move', async () => {
    for (const fen of [PIN, TAKEN, LESSONS[1].steps[0].fen]) {
      const help = await asked(fen);
      expect(help.clue).toBeTruthy();
      expect(help.clue).not.toContain(help.moveText);
    }
  });
});

describe('opponents', () => {
  it('are five, each with an id of their own', () => {
    expect(new Set(LEVELS.map(l => l.id)).size).toBe(5);
  });
  it('never promote to less than a queen', async () => {
    for (const fen of ['8/P5k1/8/8/8/8/8/K7 w - - 0 1', '7k/P7/6K1/8/8/8/8/8 w - - 0 1']) {
      const lines = await engine.search(fen, { depth: 8, lines: 40 });
      for (const level of LEVELS)
        for (let i = 0; i < 60; i++) expect(pickMove(fen, lines, level)).not.toMatch(/[nbr]$/);
    }
  });
  it('always find a move', async () => {
    for (const level of LEVELS) expect(await opponentMove(engine, PIN, level)).toMatch(/^[a-h][1-8][a-h][1-8]q?$/);
  });
});

describe('the first check-up', () => {
  it('has one easy question of each kind from White\'s side, and drills never show them', () => {
    const questions = firstCheckup();
    expect(questions).toHaveLength(PUZZLE_KINDS.length);
    for (const { fen } of questions) expect(fen).toContain(' w ');
    const fens = questions.map(q => q.fen);
    for (const kind of PUZZLE_KINDS) {
      let seen: number[] = [];
      for (let i = 0; i < 12; i++) {
        const next = round(kind, seen);
        expect(next.puzzles.some(p => fens.includes(p.fen))).toBe(false);
        seen = next.seen;
      }
    }
  });
  it('every drill has a hint for a first wrong answer', () => {
    for (const kind of PUZZLE_KINDS) for (let i = 0; i < puzzleCount(kind); i += 20) expect(puzzle(kind, i).hint).toBeTruthy();
    expect(DRILL_GROUPS.flatMap(g => g.drills)).toHaveLength(10);
  });
});

describe('the method in won endings', () => {
  it('lessons link to positions that exist', () => {
    const linked = LESSONS.flatMap(l => l.finish ?? []);
    expect(linked.length).toBeGreaterThanOrEqual(4);
    for (const id of linked) expect(FINISHES.map(f => f.id)).toContain(id);
  });
  for (const id of ['two-rooks', 'queen', 'pawn'])
    it(`works against the best defence: ${id}`, async () => {
      const finish = FINISHES.find(f => f.id === id)!;
      const chess = new Chess(finish.fen);
      const reasons: (string | null)[] = [];
      let used = 0;
      while (finishState(finish, chess, used) === 'on') {
        const white = chess.turn() === 'w';
        const lines = await engine.search(chess.fen(), { depth: 14, lines: white ? 8 : 1, movetime: 1500 });
        if (!white) playUci(chess, lines[0].pv[0]);
        else {
          const move = teachingMove(finish, chess, lines);
          reasons.push(move.reason);
          used++;
          playUci(chess, move.uci);
        }
      }
      expect(finishState(finish, chess, used), `${used} moves`).toBe('done');
      expect(reasons.filter(Boolean).length).toBeGreaterThan(used / 2);
    });
});

describe('promotion', () => {
  const taught = async (fen: string) => (await asked(fen)).move;
  it('says queen when another piece is only as good', async () => {
    expect(await taught('rnbqkbnr/2p1P2p/8/pp1p4/3P4/2N5/PPP1PPP1/1RBQKBNR w Kkq - 0 8')).toBe('e7d8q');
    expect(await taught('rn1qkb1r/3pPnpp/b7/p6P/2Pp2P1/pP3N1B/P4P2/R1BQK2R w KQkq - 1 15')).toBe('e7d8q');
  });
  it('still finds the knight that is really better', async () => {
    expect(await taught('1nb3n1/rk1P4/2q2pPb/6P1/1p2p3/p1NQP1pR/3PK3/5B2 w - - 1 33')).toBe('d7d8n');
  });
});
