/* What to do next: today's three steps, and the habits that go best and worst. */
import type { DrillId } from './drills.ts';
import { HABITS, HABIT_IDS, type HabitId } from './habits.ts';
import { LESSONS, type Lesson } from './lessons.ts';
import { store, type Habits } from './store.ts';

export interface Score {
  id: HabitId;
  kept: number;
  total: number;
}

const LAST = 10;
/** Fewer chances than this say little about a habit. */
const ENOUGH = 3;

/** How often you kept each habit in your last ten chances. */
export function scores(habits: Habits = store.habits()): Score[] {
  return HABIT_IDS.map(id => {
    const recent = (habits[id] ?? []).slice(-LAST);
    return { id, kept: recent.filter(Boolean).length, total: recent.length };
  });
}

const rate = (s: Score) => s.kept / s.total;
const known = (habits?: Habits) => scores(habits).filter(s => s.total >= ENOUGH);

export const strongest = (habits?: Habits): Score | undefined => known(habits).sort((a, b) => rate(b) - rate(a) || b.total - a.total)[0];
export const weakest = (habits?: Habits): Score | undefined =>
  known(habits)
    .filter(s => s.kept < s.total)
    .sort((a, b) => rate(a) - rate(b) || b.total - a.total)[0];

export const lesson = (id: string): Lesson => LESSONS.find(l => l.id === id)!;

export function todayPlan(): { lesson: Lesson; lessonDone: boolean; drill: DrillId; drillDone: boolean; gameDone: boolean } {
  const today = store.today();
  const done = store.lessons();
  const weak = weakest();
  const next = LESSONS.find(l => !done.includes(l.id)) ?? lesson(weak ? HABITS[weak.id].lesson : 'routine');
  const learned = [...done].reverse().map(id => Object.values(HABITS).find(h => h.lesson === id)).find(Boolean);
  const drill = store.dueMistakes().length ? 'mistakes' : weak ? HABITS[weak.id].drill : learned ? learned.drill : 'safe';
  return {
    lesson: today.lesson ? lesson(today.lesson) : next,
    lessonDone: !!today.lesson,
    drill: today.drill ?? drill,
    drillDone: !!today.drill,
    gameDone: !!today.game
  };
}
