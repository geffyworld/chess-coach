import { Chess, type Square } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { nodeEngine } from '../scripts/node-engine.ts';
import { judge, study } from '../src/coach.ts';
import { DRILLS } from '../src/drills.ts';
import { HABITS } from '../src/habits.ts';
import { LESSONS } from '../src/lessons.ts';

// Other work on the same machine can slow Stockfish down a lot.
vi.setConfig({ testTimeout: 60_000 });

const engine = nodeEngine();

describe('lessons', () => {
  it('has one for every habit, and a drill for every lesson', () => {
    expect(new Set(LESSONS.map(l => l.id)).size).toBe(LESSONS.length);
    for (const lesson of LESSONS) expect(DRILLS[lesson.drill!], lesson.id).toBeDefined();
    for (const habit of Object.values(HABITS)) expect(LESSONS.map(l => l.id)).toContain(habit.lesson);
  });
  for (const lesson of LESSONS)
    it(`gives answers Stockfish agrees with: ${lesson.name}`, async () => {
      for (const step of lesson.steps) {
        const chess = new Chess(step.fen);
        if (step.kind !== 'show') expect(step.hint, step.ask).toBeTruthy();
        if (step.kind === 'choice') expect(step.options[step.answer]).toBeDefined();
        if (step.kind === 'tap') for (const square of step.answers) expect(chess.get(square as Square)?.color).toBe(chess.turn());
        if (step.kind !== 'move') continue;
        const lines = await study(engine, step.fen);
        for (const uci of step.answers) {
          const { loss, why } = await judge(engine, step.fen, lines, uci);
          expect(loss, `${step.ask} ${uci}: ${why} (best ${lines[0].pv[0]})`).toBeLessThan(10);
        }
      }
    });
});
