import { describe, expect, it } from 'vitest';
import type { Advice, Grade } from '../src/coach.ts';
import type { HabitId } from '../src/habits.ts';
import { keyMoments } from '../src/moments.ts';
import { day, type Note } from '../src/store.ts';

const note = (ply: number, grade: Grade, loss = 0, habit: HabitId | null = null, undone = false): Note => ({
  ply,
  fen: '',
  move: '',
  undone,
  advice: { grade, loss, habit, before: 50, after: 50 - loss, why: '', better: null, betterMove: null, reply: null } as Advice
});
const slips = (losses: number[]) => losses.map((loss, i) => note(i * 2, loss > 14 ? 'bad' : 'weak', loss));

describe('key moments', () => {
  it('keeps to five when the extra slips are small', () => {
    const picked = keyMoments(slips([8, 20, 9, 24, 10, 12, 7]));
    expect(picked.map(n => n.advice.loss)).toEqual([20, 9, 24, 10, 12]);
  });
  it('goes up to eight when the slips are big', () => {
    expect(keyMoments(slips([30, 31, 32, 33, 34, 35, 10]))).toHaveLength(6);
    expect(keyMoments(slips(Array(12).fill(40)))).toHaveLength(8);
  });
  it('fills a clean game with good finds, different habits first', () => {
    const picked = keyMoments([note(0, 'best', 0, 'develop'), note(2, 'best', 0, 'forcing'), note(4, 'best', 0, 'forcing'), note(6, 'best', 0, 'fork'), note(8, 'best', 0, 'forcing')]);
    expect(picked.map(n => n.ply)).toEqual([2, 4, 6]);
  });
  it('adds one good find to a list of slips', () => {
    expect(keyMoments([...slips([20, 20, 20]), note(8, 'best', 0, 'fork'), note(10, 'best', 0, 'guard')]).map(n => n.ply)).toEqual([0, 2, 4, 8]);
  });
  it('counts several tries at one move once, and remembers slips you took back', () => {
    const picked = keyMoments([note(4, 'weak', 9, null, true), note(4, 'bad', 30, null, true), note(4, 'best', 0, 'forcing')]);
    expect(picked).toHaveLength(1);
    expect(picked[0].advice.loss).toBe(30);
  });
  it('always includes a missed checkmate in one', () => {
    const mate = (ply: number, grade: Grade, reply: string | null = null) => {
      const n = note(ply, grade, 2, 'forcing');
      Object.assign(n.advice, { missedMate: true, reply });
      return n;
    };
    expect(keyMoments([...slips(Array(12).fill(40)), mate(40, 'weak'), mate(60, 'good')]).map(n => n.ply)).toEqual(expect.arrayContaining([40, 60]));
    expect(keyMoments([mate(4, 'weak', 'f6h8'), mate(6, 'weak', 'f6h8')])).toHaveLength(2);
  });
  it('tells the story of one forgotten piece once', () => {
    const on = (ply: number, loss: number, reply: string) => {
      const n = note(ply, 'bad', loss, 'guard');
      n.advice.reply = reply;
      return n;
    };
    const picked = keyMoments([on(24, 30, 'f6h8'), on(26, 40, 'f6h8'), on(28, 28, 'f6h8'), on(30, 20, 'b4c3')]);
    expect(picked.map(n => n.ply)).toEqual([26, 30]);
  });
  it('prefers slips that teach something', () => {
    const picked = keyMoments([note(0, 'weak', 14), note(2, 'weak', 13), note(4, 'weak', 9, 'guard'), note(6, 'weak', 9, 'count'), note(8, 'weak', 9, 'fork'), note(10, 'weak', 8, 'pin'), note(12, 'weak', 8, 'king')]);
    expect(picked.map(n => n.ply)).toEqual([4, 6, 8, 10, 12]);
  });
  it('shows the same better move once, and the biggest thing you won as the find', () => {
    const passed = (ply: number, loss: number) => {
      const n = note(ply, 'weak', loss, 'develop');
      n.advice.betterMove = 'e2e4';
      return n;
    };
    const queen = note(20, 'best', 0, 'forcing');
    queen.advice.won = 9;
    expect(keyMoments([passed(2, 8), passed(4, 12), passed(6, 9), note(8, 'best', 0, 'guard'), queen]).map(n => n.ply)).toEqual([4, 8, 20]);
    expect(keyMoments([...slips([20, 20, 20]), note(8, 'best', 0, 'guard'), queen]).map(n => n.ply)).toEqual([0, 2, 4, 20]);
  });
});

it('counts days across the end of a month', () => {
  expect(day(1, new Date(2026, 11, 31, 23, 30))).toBe('2027-01-01');
});
