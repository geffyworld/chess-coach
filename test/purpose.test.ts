/* What a quiet move is for, and what they would like to do next. */
import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { nodeEngine } from '../scripts/node-engine.ts';
import { betterLine } from '../src/coach-card.ts';
import { hint, judge, study } from '../src/coach.ts';
import { aimOf, purpose, quietHabit, readPlan, whole } from '../src/purpose.ts';
import { moveFrom, passTurn } from '../src/board-facts.ts';
import { reasonFor } from '../src/reasons.ts';

// Other work on the same machine can slow Stockfish down a lot.
vi.setConfig({ testTimeout: 60_000 });

const engine = nodeEngine();
const asked = async (fen: string) => hint(engine, fen, await study(engine, fen));
const told = async (fen: string, uci: string) => judge(engine, fen, await study(engine, fen), uci);

const BEFORE_PIN = 'r1bqkb1r/ppp2ppp/2np1n2/4p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 6';
const EARLY = 'r3kb1r/pp1n1pnp/2p3p1/q2pp3/3P4/2N1BPPN/PPP1P2P/RQ3RK1 w kq - 0 12';
const LINED = '4k2r/1p1r1p1p/p3b2p/8/2PqPQ1P/3P4/PNP2R2/1R4K1 w k - 0 24';

describe('their plan', () => {
  it('says what a first move does, told from your side', () => {
    const plan = readPlan(passTurn(BEFORE_PIN)!, ['c8g4', 'h2h3', 'g4h5']);
    expect(plan).toMatchObject({ move: 'c8g4', then: null, kind: 'pin', text: 'bishop to g4, which pins your knight on f3 to the queen behind it' });
  });
  it('looks two moves ahead when the first move only prepares the second', () => {
    const plan = readPlan('rnbqkbnr/pp1ppp1p/2p3p1/8/8/2NP4/PPP1PPPP/R1BQKBNR b KQkq - 0 3', ['d7d5', 'c1f4', 'd5d4']);
    expect(plan).toMatchObject({ then: 'd5d4', text: 'pawn to d5, then pawn to d4, which attacks your knight on c3' });
  });
  it('leaves threats to the red arrow, and ordinary moves alone', () => {
    expect(readPlan('6k1/5ppp/8/3q4/8/2N5/5PPP/R5K1 w - - 0 1', ['c3d5'])).toBeNull();
    expect(readPlan('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', ['b8c6', 'f1b5'])).toBeNull();
  });
  it('says so when a move stops it', () => {
    const plan = readPlan(passTurn(BEFORE_PIN)!, ['c8g4']);
    expect(whole(purpose(BEFORE_PIN, ['h2h3'], false, undefined, plan)!).text).toBe('stops their plan: bishop to g4, which pins your knight on f3 to the queen behind it');
    expect(purpose(BEFORE_PIN, ['h2h3'], false, undefined, plan, true)).toEqual({ kind: 'foil', text: 'stops their plan' });
    expect(whole(purpose(BEFORE_PIN, ['a2a3'], false, undefined, plan)!).text).not.toContain('plan');
  });
});

describe('the purpose of a quiet move', () => {
  const why = (fen: string, uci: string) => reasonFor(fen, uci)?.text;
  it('guards a piece before it is attacked', () => {
    expect(why(EARLY, 'c3d1')).toBe('guards your bishop on e3 before anything attacks it');
  });
  it('steps the king out of line', () => {
    expect(why(LINED, 'g1f1')).toBe('steps your king out of line with their queen on d4');
  });
  it('fights for the middle with a pawn', () => {
    expect(why('rnbqkb1r/pppppppp/5n2/8/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 1 2', 'c2c4')).toBe('fights for d5 in the middle');
    expect(why('rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2', 'c2c3')).toBe('backs up your pawn on d4 in the middle');
  });
  it('never claims to get ready for a move that was there already', () => {
    const start = new Chess().fen();
    expect(purpose(start, ['a2a3', 'a7a6', 'g1f3'])).toBeNull();
    expect(purpose(start, ['g2g3', 'a7a6', 'f1g2'])?.text).toBe('gets ready for bishop to g2, which brings out a new bishop');
  });
});

describe('help in a quiet position', () => {
  it('gives the idea without the move', () => {
    expect(aimOf(reasonFor(EARLY, 'c3d1'))).toBe('guard your bishop on e3 before anything attacks it');
    expect(aimOf({ kind: 'develop', text: 'brings out a new knight and clears the way to castle' })).toBe('clear the way to castle');
    expect(aimOf({ kind: 'develop', text: 'brings out a new knight' })).toBeNull();
    expect(aimOf({ kind: 'fork', text: 'attacks their king and rook at the same time' })).toBeNull();
  });
  it('only calls a piece the laziest when it is', () => {
    const fen = '6k1/5ppp/8/8/3Q4/8/5PPP/R4RK1 w - - 0 1';
    const ask = (uci: string) => quietHabit(fen, moveFrom(fen, uci), { kind: 'reach', text: '' })?.ask;
    expect(ask('f1e1')).toBe('Which piece is doing the least?');
    expect(ask('d4e4')).toBe('Can your queen do more?');
  });
  it('reaches the hint and the verdict', async () => {
    const help = await asked(EARLY);
    expect(help).toMatchObject({ threat: null, title: 'Which of your pieces has no guard?', aim: 'guard your bishop on e3 before anything attacks it' });
    expect(help.aim).not.toContain('d1');
    expect(await told(EARLY, 'c3d1')).toMatchObject({ motto: 'Guard it before they come' });
  });
  it('names the better move even when their answer goes to the same square', async () => {
    const advice = await told('r1b2rk1/pppqb1pp/2n5/4pp1n/2P5/1Q3NP1/PP1NPPBP/R1B2RK1 w - - 0 11', 'e2e3');
    expect(advice).toMatchObject({ reply: 'e5e4', betterMove: 'e2e4', reason: 'It stops their plan.' });
    expect(betterLine(advice)).toContain('Pawn to e4');
  });
  it('keeps quiet about plans while there is a real threat', async () => {
    expect(await asked('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3')).toMatchObject({ plan: null, aim: null });
  });
});
