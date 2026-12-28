/* What to do next: today's steps, the habit to work on, and whether you are getting better. */
import { CHECKUPS, DRILLS, type DrillId, type PuzzleKind } from './drills.ts';
import { HABITS, HABIT_IDS, type HabitId } from './habits.ts';
import { LESSONS, type Lesson } from './lessons.ts';
import { LEVELS } from './opponent.ts';
import { MOVES_A_DAY, day, store, type FinishedGame, type Mode, type Skills } from './store.ts';

export interface Score {
  id: HabitId;
  kept: number;
  total: number;
  /** The last ten chances, oldest first. */
  tries: boolean[];
}

const LAST = 10;
/** Fewer chances than this say little about a habit. */
export const ENOUGH = 8;
/** A habit kept this often in ten chances has stuck. */
const STUCK = 8;
/** Days between check-ups. */
const CHECKUP_EVERY = 14;
/** After this many days away, start gently. */
const AWAY = 3;

/** How often you kept each habit in your last ten chances. */
export function scores(skills: Skills = store.skills()): Score[] {
  return HABIT_IDS.map(id => {
    const tries = (skills[id] ?? []).slice(-LAST).map(t => t.ok);
    return { id, tries, kept: tries.filter(Boolean).length, total: tries.length };
  });
}

const rate = (s: Score) => s.kept / s.total;
export const weakest = (skills?: Skills): Score | undefined =>
  scores(skills)
    .filter(s => s.total >= ENOUGH && s.kept < s.total)
    .sort((a, b) => rate(a) - rate(b) || b.total - a.total)[0];

const stuck = (s: Score) => s.total >= LAST && s.kept >= STUCK;

/** The one habit to work on: the one your last game showed, or else your weakest. */
export function focus(): { habit: HabitId; score: Score; stuck: boolean } | null {
  const habit = store.focus() ?? weakest()?.id;
  if (!habit) return null;
  const score = scores().find(s => s.id === habit)!;
  return { habit, score, stuck: stuck(score) };
}

export const lesson = (id: string): Lesson => LESSONS.find(l => l.id === id)!;
export const nextLesson = (): Lesson | undefined => LESSONS.find(l => !store.lessons().includes(l.id));
export const drillOf = (l: Lesson): DrillId => l.drill ?? Object.values(HABITS).find(h => h.lesson === l.id)?.drill ?? 'mixed';

const apart = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Is it time for a check-up? The first comes on your second day, so that day one stays easy. */
export function checkupDue(today = day()): boolean {
  const last = store.checkups().at(-1);
  if (last) return apart(last.day, today) >= CHECKUP_EVERY;
  return store.days().some(d => d < today);
}
export const checkupForm = () => store.checkups().length % CHECKUPS;

/** The kinds of question your finished lessons have covered. */
export function learnedKinds(): PuzzleKind[] {
  const drills = store.lessons().map(id => drillOf(lesson(id)));
  const kinds = [...new Set(drills)].filter((d): d is PuzzleKind => d !== 'mixed' && d !== 'mistakes');
  return kinds.length ? kinds : ['safe'];
}

/** The drill that takes the lesson's place once every lesson is done. Never the same one three days running. */
export function focusDrill(): DrillId {
  const run = store.focusRun();
  const tired = (drill: DrillId) => run.drill === drill && (run.days ?? 0) >= 2 && run.last !== day();
  const chosen = [focus()?.habit, ...scores().filter(s => s.total).sort((a, b) => rate(a) - rate(b)).map(s => s.id), ...HABIT_IDS]
    .filter((id): id is HabitId => !!id)
    .map(id => HABITS[id].drill)
    .find(drill => !tired(drill));
  return chosen ?? 'mixed';
}

export interface PlanStep {
  id: 'warmup' | 'checkup' | 'lesson' | 'drill' | 'play';
  name: string;
  path: string;
  done: boolean;
  /** How far along it is, such as "5 of 12 moves". */
  part?: string;
}

export function todayPlan(): { steps: PlanStep[]; done: boolean; back: boolean } {
  const today = store.today();
  const before = store.days().filter(d => d < today.day).at(-1);
  const back = !!before && apart(before, today.day) >= AWAY;
  const steps: PlanStep[] = [];

  const next = today.lesson ? lesson(today.lesson) : nextLesson();
  const firstDay = !before;
  if (!firstDay) {
    if (today.checkup || (!today.warmup && !back && checkupDue(today.day)))
      steps.push({ id: 'checkup', name: store.checkups().length > (today.checkup ? 1 : 0) ? 'Check-up' : 'Find your starting point', path: 'checkup', done: !!today.checkup });
    else steps.push({ id: 'warmup', name: 'Warm-up', path: 'warmup', done: !!today.warmup });
  }
  if (!back || today.lesson) {
    if (next) steps.push({ id: 'lesson', name: next.name, path: `lesson/${next.id}`, done: !!today.lesson });
    if (firstDay || !next) {
      // On day one the drill practises the lesson. Later it takes the lesson's place.
      const drill = today.drill ?? (next ? drillOf(next) : focusDrill());
      steps.push({ id: 'drill', name: DRILLS[drill].name, path: `drill/${drill}`, done: !!today.drill });
    }
  }
  const moves = today.moves ?? 0;
  const played = !!today.game || moves >= MOVES_A_DAY;
  steps.push({ id: 'play', name: 'Play', path: 'play', done: played, part: moves && !played ? `${moves} of ${MOVES_A_DAY} moves` : undefined });
  return { steps, done: steps.every(s => s.done), back };
}

/** The last seven days, oldest first. */
export const week = (): boolean[] => {
  const days = store.days();
  return Array.from({ length: 7 }, (_, i) => days.includes(day(i - 6)));
};

/** Moves in a game that a "given away" rate needs before it means something. */
const FREE = 10;
const USUAL_GAME = 30;
const TREND = 3;

/** How often you gave a piece away, for every 30 moves you chose yourself. Oldest game first. */
export function givenAway(games: FinishedGame[] = store.games()): { list: number[]; now: number; was: number | null } | null {
  const list = games
    .filter(g => (g.free ?? 0) >= FREE)
    .map(g => ((g.given ?? 0) / g.free!) * USUAL_GAME)
    .reverse();
  if (!list.length) return null;
  const mean = (part: number[]) => Math.round(part.reduce((a, b) => a + b, 0) / part.length);
  return { list: list.slice(-LAST), now: mean(list.slice(-TREND)), was: list.length >= 2 * TREND ? mean(list.slice(0, TREND)) : null };
}

export interface Offer {
  kind: 'mode' | 'level';
  text: string;
  yes: string;
  no: string;
  mode?: Mode;
  level?: number;
}

/** Games to wait before asking about the same thing again. */
const WAIT = 3;

/** A gentle next step after a game: less help, or another opponent. Never taken without asking. */
export function offer(games: FinishedGame[] = store.games()): Offer | null {
  const { mode, level } = store.settings();
  const asked = store.offers();
  const free = (what: 'mode' | 'level') => asked[what] === undefined || store.played() - asked[what]! >= WAIT;
  const full = games.filter(g => g.result !== 'stopped');
  if (free('mode')) {
    if (mode === 'guide' && full.filter(g => g.mode === 'guide').length >= 2)
      return { kind: 'mode', text: 'You know the questions now. Ask them yourself next game.', yes: 'Think first', no: 'Keep the guide', mode: 'think' };
    const thinking = full.filter(g => g.mode === 'think');
    if (mode === 'think' && thinking.length >= 5 && thinking.slice(0, 3).filter(g => (g.given ?? 9) <= 2).length >= 2)
      return { kind: 'mode', text: 'Try one on your own. We go over it after.', yes: 'On my own', no: 'Keep the tips', mode: 'own' };
  }
  if (free('level')) {
    const recent = full.filter(g => g.mode !== 'guide' && g.level === level).slice(0, 3);
    const up = LEVELS[level + 1];
    const down = LEVELS[level - 1];
    if (up && recent.filter(g => g.result === 'win').length >= 2)
      return { kind: 'level', text: `You are beating ${LEVELS[level].who}. Ready for ${up.who}?`, yes: `Play ${up.who}`, no: `Stay with ${LEVELS[level].who}`, level: level + 1 };
    if (down && recent.length === 3 && recent.every(g => g.result === 'loss'))
      return { kind: 'level', text: `${LEVELS[level].who} is tough right now. Win one against ${down.who}?`, yes: `Play ${down.who}`, no: `Stay with ${LEVELS[level].who}`, level: level - 1 };
  }
  return null;
}
