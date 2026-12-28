import { Chess, type Square } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { nodeEngine } from '../scripts/node-engine.ts';
import { prizes } from '../src/board-facts.ts';
import { judge, study } from '../src/coach.ts';
import { CHECKUPS, DRILLS, PUZZLE_KINDS, ROUND, checkup, puzzle, puzzleCount, round } from '../src/drills.ts';
import { HABITS } from '../src/habits.ts';

// Other work on the same machine can slow Stockfish down a lot.
vi.setConfig({ testTimeout: 60_000 });

const engine = nodeEngine();
/** Checking every position takes long, so each run checks a different part. `EVERY=1 npm test` checks them all. */
const EVERY = Number(process.env.EVERY ?? 5);
const START = Math.floor(Math.random() * EVERY);

describe('drills', () => {
  it('every habit points to one', () => {
    for (const habit of Object.values(HABITS)) expect(DRILLS[habit.drill]).toBeDefined();
  });
  for (const kind of PUZZLE_KINDS) {
    it(`reads well: ${kind}`, () => {
      expect(puzzleCount(kind)).toBeGreaterThanOrEqual(6 + 2 * ROUND);
      for (let i = 0; i < puzzleCount(kind); i++) {
        const p = puzzle(kind, i);
        const chess = new Chess(p.fen);
        expect(p.why).not.toMatch(/undefined|null|NaN/);
        if (p.answers[0] === 'none') expect(prizes(new Chess(p.fen.replace(/ [wb] .*/, chess.turn() === 'w' ? ' b - - 0 1' : ' w - - 0 1')))).toEqual([]);
        else if (p.kind === 'tap') expect(chess.get(p.answers[0] as Square)!.color === chess.turn()).toBe(kind !== 'pin');
        if (kind === 'mate') expect(chess.moves().filter(m => m.endsWith('#'))).toHaveLength(1);
        if (p.after) expect(() => new Chess(p.after).move({ from: p.solution!.slice(0, 2), to: p.solution!.slice(2, 4), promotion: 'q' })).not.toThrow();
      }
    });
    if (['safe', 'threat', 'pin', 'mate'].includes(kind)) continue;
    it(`has answers Stockfish agrees with: ${kind}`, { timeout: 300_000 }, async () => {
      for (let i = START; i < puzzleCount(kind); i += EVERY) {
        const p = puzzle(kind, i);
        const move = p.kind === 'move' ? p.answers[0] : p.arrow!;
        const { loss } = await judge(engine, p.fen, await study(engine, p.fen), move);
        const good = p.kind === 'move' || p.answers[0] === '0';
        if (good) expect(loss, `${p.fen} ${move}`).toBeLessThan(8);
        else expect(loss, `${p.fen} ${move}`).toBeGreaterThan(6);
      }
    });
  }
  it('shows new positions before old ones', () => {
    const first = round('mate', []);
    const second = round('mate', first.seen);
    expect(second.puzzles.some(p => first.puzzles.some(q => q.fen === p.fen))).toBe(false);
    expect(first.puzzles).toHaveLength(ROUND);
    expect(round('mixed', []).puzzles).toHaveLength(ROUND);
  });
  it('keeps going when everything has been seen', () => {
    let seen: number[] = [];
    for (let i = 0; i < 40; i++) {
      const next = round('fork', seen);
      expect(new Set(next.puzzles.map(p => p.fen)).size).toBe(ROUND);
      seen = next.seen;
    }
  });
  it('gets harder: later rounds have more pieces', () => {
    const count = (fens: string[]) => fens.join('').replace(/[^a-z]/gi, '').length / fens.length;
    const boards = (seen: number[]) => {
      const next = round('threat', seen, () => 0.5);
      return { size: count(next.puzzles.map(p => p.fen.split(' ')[0])), seen: next.seen };
    };
    const first = boards([]);
    let later = first;
    for (let i = 0; i < 4; i++) later = boards(later.seen);
    expect(later.size).toBeGreaterThan(first.size);
  });
  it('has check-ups that the drills never show', () => {
    const tests = Array.from({ length: CHECKUPS }, (_, form) => checkup(form));
    const fens = tests.flat().map(p => p.fen);
    expect(new Set(fens).size).toBe(CHECKUPS * 2 * PUZZLE_KINDS.length);
    for (const kind of PUZZLE_KINDS) {
      let seen: number[] = [];
      for (let i = 0; i < 15; i++) {
        const next = round(kind, seen);
        expect(next.puzzles.some(p => fens.includes(p.fen))).toBe(false);
        seen = next.seen;
      }
    }
  });
});
