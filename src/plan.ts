/* What to do next: today's steps, the habit to work on, and whether you are getting better. */
import { Chess } from 'chess.js';
import { playUci } from './board-facts.ts';
import { CHECKUPS, DRILLS, PUZZLE_KINDS, type DrillId, type PuzzleKind } from './drills.ts';
import { FINISHES, type Finish } from './finish.ts';
import { HABITS, HABIT_IDS, type HabitId } from './habits.ts';
import { LESSONS, type Lesson } from './lessons.ts';
import { LEVELS } from './opponent.ts';
import { MOVES_A_DAY, SERIES, START_GAMES, day, givenRate, mean, store, type FinishedGame, type Mode, type Skills } from './store.ts';

export interface Score {
  id: HabitId;
  kept: number;
  total: number;
  /** The latest chances, oldest first. */
  tries: boolean[];
}

/** Chances shown for a habit. Some habits are tested on almost every move, so ten would be less than one game. */
export const windowOf = (id: HabitId) => (id === 'guard' || id === 'threat' ? 20 : 10);
/** Fewer chances than this say little about a habit. */
export const ENOUGH = 8;
/** A habit has stuck once it held in nearly all of this many chances, on different days. */
const STUCK = { chances: 20, days: 3, share: 0.9 };
/** Days between check-ups. */
const CHECKUP_EVERY = 14;
/** After this many days away, the check-up waits. */
const AWAY = 7;
/** Practice days without a warm-up before it comes first. */
const NO_WARMUP = 4;
/** Practice days between two won positions, once the lessons are done. */
const FINISH_EVERY = 3;

/** How often you kept each habit lately. */
export function scores(skills: Skills = store.skills()): Score[] {
  return HABIT_IDS.map(id => {
    const tries = (skills[id] ?? []).slice(-windowOf(id)).map(t => t.ok);
    return { id, tries, kept: tries.filter(Boolean).length, total: tries.length };
  });
}

const rate = (s: Score) => s.kept / s.total;

/** Habits you now keep without thinking. */
export function stuckHabits(skills: Skills = store.skills()): HabitId[] {
  return HABIT_IDS.filter(id => {
    const tries = skills[id] ?? [];
    const last = tries.slice(-STUCK.chances);
    if (last.length < STUCK.chances || new Set(tries.map(t => t.d)).size < STUCK.days) return false;
    if (last.filter(t => t.ok).length < STUCK.share * STUCK.chances) return false;
    // Keeping pieces safe shows in whole games, not only in single moves.
    return id !== 'guard' || (givenAway()?.now ?? Infinity) <= 1;
  });
}

export function weakest(skills: Skills = store.skills()): Score | undefined {
  const stuck = stuckHabits(skills);
  return scores(skills)
    .filter(s => s.total >= ENOUGH && s.kept < s.total && !stuck.includes(s.id))
    .sort((a, b) => rate(a) - rate(b) || b.total - a.total)[0];
}

/** The one habit to work on: the one your last game showed, or else your weakest. Never one that has stuck. */
export function focus(): { habit: HabitId; score: Score } | null {
  const last = store.focus();
  const habit = last && !stuckHabits().includes(last) ? last : weakest()?.id;
  return habit ? { habit, score: scores().find(s => s.id === habit)! } : null;
}

/** Where to practise a habit: a won position, a drill, or its lesson when no drill is about it. */
export function practice(habit: HabitId): { path: string; name: string } {
  const won: Partial<Record<HabitId, string[]>> = { finish: ['two-rooks', 'queen', 'rook'], trade: ['queen-up', 'rook-up', 'knight-up'], endgame: ['pawn', 'extra-rook'] };
  const ids = won[habit];
  if (ids) {
    const finish = FINISHES.find(f => f.id === (ids.find(id => !store.finishes()[id]) ?? ids[0]))!;
    return { path: `finish/${finish.id}`, name: finish.name };
  }
  const { drill, lesson: id } = HABITS[habit];
  return drill === 'mixed' ? { path: `lesson/${id}`, name: lesson(id).name } : { path: `drill/${drill}`, name: DRILLS[drill].name };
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
/** The short first check-up doesn't use up one of the full ones. */
export const checkupForm = () => Math.max(0, store.checkups().length - 1) % CHECKUPS;
/** The newest earlier check-up that tested the same things. */
export const comparable = (of: number, list = store.checkups()) => list.filter(c => c.series === SERIES && c.of === of).at(-1);

/** The kinds of question your finished lessons have covered. Seeing danger needs no lesson. */
export function learnedKinds(): PuzzleKind[] {
  const drills = store.lessons().map(id => drillOf(lesson(id)));
  return [...new Set<DrillId>([...drills, 'safe', 'blunder'])].filter((d): d is PuzzleKind => PUZZLE_KINDS.includes(d as PuzzleKind));
}

/** The drill that takes the lesson's place once every lesson is done. Never the same one three days running. */
export function focusDrill(): DrillId {
  const run = store.focusRun();
  const stuck = stuckHabits();
  const tired = (drill: DrillId) => run.drill === drill && (run.days ?? 0) >= 2 && run.last !== day();
  const chosen = [focus()?.habit, ...scores().filter(s => s.total).sort((a, b) => rate(a) - rate(b)).map(s => s.id), ...HABIT_IDS]
    .filter((id): id is HabitId => !!id && !stuck.includes(id))
    .map(id => HABITS[id].drill)
    .find(drill => !tired(drill));
  return chosen ?? 'mixed';
}

/** The won position to practise today instead of a drill, every third day: one you haven't won yet, or else the one you left alone longest. */
export function finishDue(today = day()): Finish | null {
  const days = store.finishDays();
  const last = Object.values(days).sort().at(-1);
  if (last && store.days().filter(d => d > last && d < today).length < FINISH_EVERY - 1) return null;
  const done = store.finishes();
  return [...FINISHES].sort((a, b) => Number(!!done[a.id]) - Number(!!done[b.id]) || (days[a.id] ?? '').localeCompare(days[b.id] ?? ''))[0];
}

export interface PlanStep {
  id: 'warmup' | 'checkup' | 'lesson' | 'drill' | 'finish' | 'play';
  name: string;
  path: string;
  done: boolean;
  /** How far along it is, such as "5 of 12 moves". */
  part?: string;
}

const enoughMoves = (t: { game?: boolean; moves?: number }) => !!t.game || (t.moves ?? 0) >= MOVES_A_DAY;

export function todayPlan(): { steps: PlanStep[]; done: boolean; back: boolean } {
  const today = store.today();
  const days = store.days().filter(d => d < today.day);
  const [before, before2] = [days.at(-1), days.at(-2)];
  const firstDay = !before;
  const away = (from?: string, to?: string) => !!from && !!to && apart(from, to) >= AWAY;
  // Someone who practises once a week isn't coming back from a break every time.
  const back = away(before, today.day) && !away(before2, before);

  const steps: PlanStep[] = [];
  if (!firstDay) {
    if (today.checkup || (!today.warmup && !back && checkupDue(today.day)))
      steps.push({ id: 'checkup', name: store.checkups().length > (today.checkup ? 1 : 0) ? 'Check-up' : 'Find your starting point', path: 'checkup', done: !!today.checkup });
    else steps.push({ id: 'warmup', name: 'Warm-up', path: 'warmup', done: !!today.warmup });
  }
  // A checkmate you have only read about is soon gone. The day after its lesson you play it out.
  const last = store.lastTime();
  const taught = last?.lesson ? lesson(last.lesson)?.finish : undefined;
  const mate = FINISHES.find(f => f.id === taught && f.goal === 'mate');
  const mateDue = !!mate && !today.lesson && (today.finish === mate.id || !store.finishDays()[mate.id]);
  const next = today.lesson ? lesson(today.lesson) : nextLesson();
  if (mateDue) steps.push({ id: 'finish', name: `Finish the win: ${mate.name}`, path: `finish/${mate.id}`, done: today.finish === mate.id });
  else if (next) steps.push({ id: 'lesson', name: next.name, path: `lesson/${next.id}`, done: !!today.lesson });
  if (!mateDue && (firstDay || !next)) {
    // On day one the drill practises the lesson. Later it takes the lesson's place.
    const won = next || today.drill ? null : today.finish ? FINISHES.find(f => f.id === today.finish)! : finishDue(today.day);
    const drill = today.drill ?? (next ? drillOf(next) : focusDrill());
    steps.push(
      won
        ? { id: 'finish', name: `Finish the win: ${won.name}`, path: `finish/${won.id}`, done: !!today.finish }
        : { id: 'drill', name: DRILLS[drill].name, path: `drill/${drill}`, done: !!today.drill }
    );
  }
  const moves = today.moves ?? 0;
  const played = enoughMoves(today);
  steps.push({ id: 'play', name: 'Play', path: 'play', done: played, part: moves && !played ? `${moves} of ${MOVES_A_DAY} moves` : undefined });

  // What you had no time for last time comes first, so that a few minutes a day still get you through everything.
  const missed = (s: PlanStep): number => {
    if (!last || firstDay) return 3;
    if (s.id === 'play') return enoughMoves(last) ? 3 : 1;
    if (s.id === 'warmup' || s.id === 'checkup') return days.filter(d => d > (store.lastWarmup() ?? '')).length >= NO_WARMUP ? 0 : 3;
    return last.lesson || last.drill || last.finish ? 3 : 1;
  };
  const order = steps.map((step, i) => ({ step, i, rank: missed(step) })).sort((a, b) => a.rank - b.rank || a.i - b.i);
  return { steps: order.map(o => o.step), done: steps.every(s => s.done), back };
}

/** The last seven days, oldest first. */
export const week = (): boolean[] => {
  const days = store.days();
  return Array.from({ length: 7 }, (_, i) => days.includes(day(i - 6)));
};

const TREND = 3;
const SHOWN = 10;

/** How often you gave a piece away, for every 30 moves you chose yourself. Oldest game first. Null until there are enough games. */
export function givenAway(games: FinishedGame[] = store.games()): { list: number[]; now: number; was: number | null } | null {
  const list = games.map(givenRate).filter(r => r !== null).reverse();
  if (list.length < START_GAMES) return null;
  const start = store.start() ?? mean(list.slice(0, START_GAMES));
  return { list: list.slice(-SHOWN), now: mean(list.slice(-TREND)), was: list.length > START_GAMES ? start : null };
}

/** "1.4" for small numbers, where the part after the point matters, and "7" for big ones. */
export const amount = (n: number) => (n < 2.95 ? String(Math.round(n * 10) / 10) : String(Math.round(n)));

export interface Offer {
  kind: 'mode' | 'level' | 'finish';
  text: string;
  yes: string;
  no: string;
  mode?: Mode;
  level?: number;
  /** A page to open. */
  path?: string;
}

/** Games to wait before asking about the same thing again. */
const WAIT = 3;

/** Own moves after which a game you ended still says who was winning. */
const LONG = MOVES_A_DAY;
const DECIDED = 90;
/** Moves you chose yourself before a game says how careful you are. */
const CAREFUL_MOVES = 15;
/** Moves to finish a won game before the coach suggests practising it. */
const SLOW_WIN = 15;

/** How the game went, even if you stopped it with the result already clear. */
export function outcome(g: FinishedGame): 'win' | 'loss' | 'draw' | null {
  if (g.result !== 'stopped') return g.result;
  const last = g.chances.at(-1)?.after;
  if (g.judged < LONG || last === undefined) return null;
  return last >= DECIDED ? 'win' : last <= 100 - DECIDED ? 'loss' : 'draw';
}

const stalemate = (g: FinishedGame) => {
  const chess = new Chess();
  for (const uci of g.moves) playUci(chess, uci);
  return chess.isStalemate();
};

/** A gentle next step after a game: less help or more, or another opponent. Never taken without asking. */
export function offer(games: FinishedGame[] = store.games()): Offer | null {
  // A won game that ended in a draw is worth practising while it still hurts.
  if (games[0]?.result === 'draw' && games[0].chances.some(c => c.after >= DECIDED)) {
    const { path, name } = stalemate(games[0]) ? { path: 'finish/queen', name: 'King and queen' } : practice('finish');
    return { kind: 'finish', text: 'You were winning this one. Practise the finish?', yes: name, no: 'Not now', path };
  }
  const { mode, level } = store.settings();
  const asked = store.offers();
  const free = (what: Offer['kind']) => asked[what] === undefined || store.played() - asked[what]! >= WAIT;
  const full = games.filter(outcome);
  const careless = (g: FinishedGame) => (g.free ?? 0) >= CAREFUL_MOVES && givenRate(g)! > 3;
  const careful = (g: FinishedGame) => (g.free ?? 0) >= CAREFUL_MOVES && givenRate(g)! <= 2;
  const recent = full.filter(g => g.mode !== 'guide' && g.level === level).slice(0, 4);
  const who = LEVELS[level].who;
  const down = LEVELS[level - 1];

  if (free('mode') && mode === 'own') {
    const alone = full.filter(g => g.mode === 'own');
    if (full[0]?.mode === 'own' && ((alone.length >= 2 && alone.slice(0, 2).every(g => outcome(g) === 'loss')) || careless(alone[0])))
      return { kind: 'mode', text: 'Want the coach back for a game?', yes: 'Yes, Think first', no: 'No thanks', mode: 'think' };
  }
  if (free('level') && down && recent.length >= 3 && recent.slice(0, 3).every(g => outcome(g) === 'loss'))
    return { kind: 'level', text: `${who} is tough right now. Win one against ${down.who}?`, yes: `Play ${down.who}`, no: `Stay with ${who}`, level: level - 1 };
  const up = LEVELS[level + 1];
  if (free('level') && up && recent.filter(g => outcome(g) === 'win').length >= 3)
    return {
      kind: 'level',
      text: `You are beating ${who}. Ready for ${up.who}?${mode === 'own' ? ' The coach will help again for a few games.' : ''}`,
      yes: `Play ${up.who}`,
      no: `Stay with ${who}`,
      level: level + 1,
      mode: 'think'
    };
  if (free('mode')) {
    if (mode === 'guide' && full.filter(g => g.mode === 'guide').length >= 2)
      return { kind: 'mode', text: 'You know the questions now. Ask them yourself next game.', yes: 'Think first', no: 'Keep the guide', mode: 'think' };
    const thinking = full.filter(g => g.mode === 'think');
    if (mode === 'think' && thinking.length >= 5 && thinking.slice(0, 3).every(g => g.level === level) && thinking.slice(0, 3).filter(careful).length >= 2)
      return { kind: 'mode', text: 'Try one on your own. We go over it after.', yes: 'On my own', no: 'Keep the tips', mode: 'own' };
  }
  const { extra } = games[0] ?? {};
  if (free('finish') && extra && extra > SLOW_WIN) {
    const { path, name } = practice('finish');
    return { kind: 'finish', text: `The game was won ${extra} moves before the end. Practise finishing it?`, yes: name, no: 'Not now', path };
  }
  return null;
}
