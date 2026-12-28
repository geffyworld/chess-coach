/* Sentences that reviewers found to be false in real games, and rules the coach must keep. */
import { readFileSync } from 'node:fs';
import { Chess, type Square } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { nodeEngine } from '../scripts/node-engine.ts';
import { explain, hint, judge, preferQueen, study } from '../src/coach.ts';
import type { Line } from '../src/engine.ts';
import { DRILL_GROUPS, PUZZLE_KINDS, firstCheckup, puzzle, puzzleCount, round } from '../src/drills.ts';
import { FINISHES, finishState, letOut, stepOf, teachingMove } from '../src/finish.ts';
import { exactWins, pawnWins } from '../src/endings.ts';
import { LESSONS } from '../src/lessons.ts';
import { LEVELS, opponentMove, pickMove } from '../src/opponent.ts';
import { playUci } from '../src/board-facts.ts';
import { reasonFor, theirReason, type LastMove } from '../src/reasons.ts';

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
    expect(advice.why).toMatch(/your bishop/i);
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
    const fen = '1nb3n1/rk1P4/2q2pPb/6P1/1p2p3/p1NQP1pR/3PK3/5B2 w - - 1 33';
    // Another move is about as strong, so this asks only about the pawn, and gives a slow machine time.
    const lines = await preferQueen(engine, fen, await engine.search(fen, { depth: 13, only: ['d7d8q', 'd7d8n'], lines: 2, movetime: 20_000 }));
    expect(lines[0].pv[0]).toBe('d7d8n');
  });
});

describe('round three', () => {
  it('never says that a good capture or taking back loses a queen it does not lose', async () => {
    const taken = await told('r4k1r/4np1p/p1n1b3/2bq2p1/2N2P2/6p1/PPP4P/3R1Q1K w - - 2 32', 'd1d5');
    const back = await told('r2qk2r/pppP1ppp/7n/4p3/1bp1P3/5N2/PPPB1PPP/RN1Q1RK1 b kq - 0 9', 'd8d7', { uci: 'c6d7', captured: 'b' });
    const king = await told('r2b2q1/6pp/1pQpk3/pP6/P5Pn/8/1P3P2/N3RKR1 b - - 5 37', 'e6f6');
    for (const { why } of [taken, back, king]) expect(why).not.toContain('can take your queen');
    expect(back.why).toMatch(/^You took back/);
  });
  it('never offers the move you played as a better one', async () => {
    for (const [fen, uci] of [
      ['rn1q1rk1/pppbb1pp/3ppn2/8/2Q5/2P2NBP/PP1NPPP1/R3KB1R b KQ - 8 12', 'b8a6'],
      ['r1b1k2r/p1p2ppp/1pn1pn2/4p3/7q/P2B3N/P1PP1PPP/R1BQ1RK1 w kq - 2 9', 'c1b2']
    ])
      expect((await told(fen, uci)).betterMove).not.toBe(uci);
  });
  it('tells their reason from their side', async () => {
    expect((await told('r2q1rk1/p3bp1p/p1p2p2/3P3b/P7/1N3P2/1PP1K2P/1RBQN2R b - - 0 18', 'd8d5')).why).not.toContain('so you lose less');
    expect(theirReason({ kind: 'back', text: 'takes back, so you lose less' })).toBe('takes back, so they lose less');
  });
  it('sees a pawn that is about to become a queen', async () => {
    const FEN = 'r4k1r/5p1p/p5n1/2b3p1/3n1P2/8/PPPN1K1p/8 w - - 2 37';
    const help = await asked(FEN);
    expect(help.threat).toMatch(/become a queen on h1|checkmate|can take/);
    expect(reasonFor(FEN, 'f2g2')?.text).toBe('stops their pawn from becoming a queen');
    const quiet = await asked('7k/8/8/8/8/2K5/7p/3R4 w - - 0 1');
    expect(quiet.threat ?? '').not.toContain('queen on h1'); // the rook would take it at once
  });
  it('says so when checkmate can not be stopped, without praise', async () => {
    for (const [fen, uci] of [
      ['2k5/ppp5/6p1/1q2p2p/4n1PP/RP1rNn1b/2P5/2B4K w - - 4 28', 'c2d3'],
      ['4r1k1/rp3p2/n1p3pp/3b2qn/3P1P2/1PP5/PR1R1P1P/6K1 w - - 0 27', 'f4g5']
    ]) {
      const advice = await told(fen, uci);
      expect(advice).toMatchObject({ hopeless: true, habit: null, pause: false, betterMove: null, chance: {} });
      expect(advice.why).toContain("can't be stopped");
    }
  });
  it('a missed queen is not fine', async () => {
    const advice = await told('4rr1k/pppb1p2/8/2PP3p/1P3P2/P3Q2P/3BPNB1/2KR1R2 b - - 2 22', 'c7c6');
    expect(advice.grade).toBe('weak');
    expect(advice.why).toMatch(/^You could have taken the queen/);
  });
  it('a big slip in the opening gets its real cause, not a rule about castling', async () => {
    const advice = await told('r1bqk2r/ppppnppp/2nb4/4p3/2P1P3/P2B1N2/1P1P1PPP/RNBQK2R b KQkq - 1 6', 'c6a5');
    expect(advice.loss).toBeGreaterThanOrEqual(12);
    expect(advice.why).not.toMatch(/castle/);
    expect(advice.why).toContain('pawn to b4');
    expect(advice.chance.king).toBeUndefined();
  });
  it('does not praise a king that walks out and gives up castling', async () => {
    const fen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5';
    const line = (uci: string, cp: number) => ({ pv: [uci, 'a7a6'], cp, mate: null, depth: 13 }) as Line;
    expect(explain(fen, [line('d2d3', 20), line('e1f1', 10)], line('e1f1', 10)).why).toBe("Fine here, but you can't castle any more.");
  });
  it('counts a piece dropped on the way to a forced checkmate', () => {
    const fen = '8/8/8/4k3/2B5/8/8/R3K2R w - - 0 1';
    const line = (pv: string[], mate: number) => ({ pv, cp: 10000 - mate, mate, depth: 13 }) as Line;
    const quick = line(['h1h5', 'e5f6', 'a1a6'], 4);
    const advice = explain(fen, [quick], line(['c4d5', 'e5d5', 'a1b1'], 8));
    expect(advice).toMatchObject({ given: 3, grade: 'good', pause: false });
    expect(advice.why).toBe('Their king can take your bishop. You can still force checkmate, but there was a quicker way.');
  });
  it('asks a question with a square to look at when a pawn keeps a piece out, and never names Stockfish', () => {
    for (const file of ['coach', 'reasons', 'lessons', 'drills', 'habits', 'finish', 'moments']) {
      const code = readFileSync(new URL(`../src/${file}.ts`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
      expect(code, file).not.toMatch(/Stockfish|want to go\?/);
    }
  });
  it('the fork hint fits a side without knights', () => {
    for (let i = 0; i < puzzleCount('fork'); i++) expect(puzzle('fork', i).hint).not.toMatch(/knight/);
  });
});

describe('king and rook, solved', () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const square = () => ('abcdefgh'[Math.floor(random() * 8)] + (1 + Math.floor(random() * 8))) as Square;
  const start = (): Chess => {
    for (;;) {
      const board = new Chess();
      board.clear();
      board.put({ type: 'k', color: 'w' }, square());
      board.put({ type: 'r', color: 'w' }, square());
      board.put({ type: 'k', color: 'b' }, square());
      if (board.board().flat().filter(Boolean).length !== 3) continue;
      const [white, black] = [board.findPiece({ type: 'k', color: 'w' })[0], board.findPiece({ type: 'k', color: 'b' })[0]];
      if (board.attackers(black, 'w').length || board.attackers(white, 'b').length) continue;
      return new Chess(board.fen());
    }
  };
  const rook = FINISHES.find(f => f.id === 'rook')!;
  it('checkmates the best defence within 20 moves, with a reason for nearly every move', () => {
    let moves = 0;
    let reasons = 0;
    for (const chess of [new Chess(rook.fen), ...Array.from({ length: 10 }, start)]) {
      let used = 0;
      while (!chess.isGameOver() && used < 20) {
        const before = new Chess(chess.fen());
        const move = teachingMove(rook, chess, []);
        playUci(chess, move.uci);
        expect(letOut(before, chess)).toBe(false);
        used++;
        moves++;
        if (move.reason) reasons++;
        if (chess.isGameOver()) break;
        const lasts = (san: string) => {
          chess.move(san);
          const mate = exactWins(chess)?.[0]?.mate ?? 99;
          chess.undo();
          return mate;
        };
        chess.move(chess.moves().reduce((a, b) => (lasts(b) > lasts(a) ? b : a)));
      }
      expect(chess.isCheckmate(), chess.fen()).toBe(true);
    }
    expect(reasons / moves).toBeGreaterThanOrEqual(0.8);
  });
  it('solves king and pawn exactly', () => {
    const wins = (fen: string) => pawnWins(new Chess(fen))!.map(w => w.uci);
    expect(wins('4k3/8/4K3/4P3/8/8/8/8 w - - 0 1').sort()).toEqual(['e6d6', 'e6f6']);
    expect(wins('8/8/8/8/k7/8/K6P/8 w - - 0 1')).toContain('h2h4');
    expect(wins('4k3/4P3/3K4/8/8/8/8/8 w - - 0 1')).toEqual([]);
  });
  it('knows the longest win is 16 moves, and agrees with Stockfish', async () => {
    for (let i = 0; i < 6; i++) {
      const chess = start();
      const wins = exactWins(chess);
      if (!wins?.length) continue;
      expect(wins[0].mate).toBeLessThanOrEqual(16);
      if (wins[0].mate > 7) continue;
      const [line] = await engine.search(chess.fen(), { depth: 22, movetime: 5000 });
      if (line.mate !== null) expect(line.mate).toBeGreaterThanOrEqual(wins[0].mate);
    }
  });
  it('knows the steps, and when their king got out', () => {
    const at = (fen: string) => stepOf(rook, new Chess(fen));
    expect([at(rook.fen), at('8/8/4k3/8/R7/8/8/4K3 w - - 0 1'), at('4k3/7R/4K3/8/8/8/8/8 w - - 0 1')]).toEqual([0, 1, 2]);
    expect(letOut(new Chess('8/8/4k3/7R/8/8/3K4/8 w - - 0 1'), new Chess('8/8/4k3/8/8/8/3K4/7R b - - 1 1'))).toBe(true);
  });
});
