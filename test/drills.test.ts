import { Chess, type Square } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { nodeEngine } from '../scripts/node-engine.ts';
import { judge, study } from '../src/coach.ts';
import { DRILLS, PUZZLE_KINDS, ROUND, puzzle, puzzleCount, round } from '../src/drills.ts';
import { HABITS } from '../src/habits.ts';

const engine = nodeEngine();

describe('drills', () => {
  it('every habit points to one', () => {
    for (const habit of Object.values(HABITS)) expect(DRILLS[habit.drill]).toBeDefined();
  });
  for (const kind of PUZZLE_KINDS)
    it(`has sound positions: ${kind}`, { timeout: 60_000 }, async () => {
      expect(puzzleCount(kind)).toBeGreaterThanOrEqual(ROUND);
      for (let i = 0; i < puzzleCount(kind); i++) {
        const p = puzzle(kind, i);
        const chess = new Chess(p.fen);
        expect(p.why).not.toMatch(/undefined|null|NaN/);
        if (p.kind === 'tap') expect(chess.get(p.answers[0] as Square)!.color === chess.turn()).toBe(kind !== 'pin');
        const move = p.kind === 'move' ? p.answers[0] : p.arrow;
        if (!move) continue;
        const { loss } = await judge(engine, p.fen, await study(engine, p.fen), move);
        const good = p.kind === 'move' || p.answers[0] === '0';
        if (good) expect(loss, `${p.fen} ${move}`).toBeLessThan(6);
        else expect(loss, `${p.fen} ${move}`).toBeGreaterThan(6);
      }
    });
  it('shows new positions before old ones', () => {
    const first = round('mate', []);
    const second = round('mate', first.seen);
    if (puzzleCount('mate') >= 2 * ROUND) expect(second.puzzles.some(p => first.puzzles.some(q => q.fen === p.fen))).toBe(false);
    expect(first.puzzles).toHaveLength(ROUND);
    expect(round('mixed', []).puzzles).toHaveLength(ROUND);
  });
});
