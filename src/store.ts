/* Everything is saved on this device only. */
import { Chess, type Color } from 'chess.js';
import { playUci } from './board-facts.ts';
import type { Advice } from './coach.ts';
import { DRILLS, puzzleAt, puzzleCount, PUZZLE_KINDS, type DrillId, type PuzzleId, type PuzzleKind } from './drills.ts';
import { HABITS, type HabitId } from './habits.ts';
import { LESSONS } from './lessons.ts';
import { LEVELS } from './opponent.ts';

export type Mode = 'guide' | 'think' | 'own';
export type Result = 'win' | 'loss' | 'draw' | 'stopped';

/** One of your moves, with what the coach said about it. */
export interface Note {
  /** How many moves had been played before this one. */
  ply: number;
  fen: string;
  move: string;
  advice: Advice;
  /** You took the move back. */
  undone?: boolean;
  /** Your first try, with nothing given away by the coach. */
  free?: boolean;
}

export interface SavedGame {
  me: Color;
  level: number;
  mode: Mode;
  moves: string[];
  notes: Note[];
  /** When the coach last asked about their threat, and how often. */
  asked?: { ply: number; times: number };
}

export interface FinishedGame extends Omit<SavedGame, 'notes' | 'asked'> {
  id: string;
  result: Result;
  /** Your moves judged, and how many of them were good. */
  judged: number;
  good: number;
  /** Your winning chance after each of your moves. */
  chances: { ply: number; after: number }[];
  key: Note[];
  /** Moves you chose without help, and how many of them gave something away. */
  free?: number;
  given?: number;
  /** How often each habit slipped. */
  slips?: Partial<Record<HabitId, number>>;
  /** Key moments you solved afterwards. */
  fixed?: number;
}

export interface Settings {
  name: string;
  color: Color;
  level: number;
  mode: Mode;
  sound: boolean;
}

/** A mistake of yours that comes back as a question. */
export interface Mistake {
  fen: string;
  move: string;
  advice: Advice;
  /** How many times in a row you have solved it. */
  solved: number;
  due: string;
}

/** A drill position you got wrong. `fen` makes sure the position is still the same one. */
export interface Miss {
  kind: PuzzleKind;
  i: number;
  fen: string;
  solved: number;
  due: string;
}

/** A lesson question you got wrong the first time. */
export interface LessonMiss {
  id: string;
  step: number;
  due: string;
}

export interface CheckUp {
  day: string;
  right: number;
  of: number;
}

export interface Today {
  day: string;
  warmup?: boolean;
  checkup?: boolean;
  lesson?: string;
  /** The drill that took the place of a lesson. */
  drill?: DrillId;
  /** Your own moves in games today. */
  moves?: number;
  game?: boolean;
  /** Mistakes answered today. */
  mistakes?: number;
}

/** Whether you kept each habit, newest last. */
export type Skills = Partial<Record<HabitId, { d: string; ok: boolean }[]>>;
export type DrillScores = Partial<Record<DrillId, { rounds: number; best: number; last: number }>>;

const PREFIX = 'chess-coach.';
const VERSION = 2;
const RECENT = 40;
const GAMES = 40;
const DAYS = 60;
/** The queue stays short enough to empty. New ones wait until there is room. */
const MISTAKES = 20;
const MISTAKES_A_GAME = 2;
const MISTAKES_A_DAY = 4;
const MISSES = 20;
/** A slip smaller than this isn't worth coming back to. */
const WORTH = 10;
/** Days until a solved question comes back. After the last one it is learned. */
export const RETURN_AFTER = [1, 3, 7];
const MISS_AFTER = [1, 4];
/** Your own moves in a day that count as having played. */
export const MOVES_A_DAY = 12;

/** What each saved value must look like. Anything else counts as no data. */
const SHAPE: Record<string, 'list' | 'object' | 'number'> = {
  version: 'number', game: 'object', settings: 'object', skills: 'object', games: 'list', played: 'number', lessons: 'list',
  'lesson-misses': 'list', drills: 'object', seen: 'object', misses: 'list', mistakes: 'list', learned: 'number', checkups: 'list',
  finishes: 'object', finishing: 'object', today: 'object', days: 'list', focus: 'object', offers: 'object', 'focus-run': 'object',
  // From the first version.
  habits: 'object', 'recent-habits': 'object'
};
const shapeOf = (value: unknown) => (Array.isArray(value) ? 'list' : value === null ? 'nothing' : typeof value);

function load<T>(key: string, fallback: T): T {
  try {
    const value = JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null');
    return shapeOf(value) === SHAPE[key] ? value : fallback;
  } catch {
    return fallback;
  }
}

/** Lists drop the entries that make no sense, instead of breaking a screen. */
function list<T>(key: string, sound: (entry: T) => unknown): T[] {
  return load<T[]>(key, []).filter(entry => {
    try {
      return !!sound(entry);
    } catch {
      return false;
    }
  });
}

/** Called when the device has no room left, so that nothing is lost in silence. */
let onFull: () => void = () => undefined;
export const whenFull = (tell: () => void) => (onFull = tell);

function save(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    // Private browsing or full storage: the app still works, it just doesn't remember.
    onFull();
    return false;
  }
}

/** The local date, such as 2026-12-29, `add` days from now. */
export function day(add = 0, now = new Date()): string {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + add);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

const legal = (fen: string, move: string) => !!playUci(new Chess(fen), move);
const soundNote = (n: Note) => !!n.advice.grade && (!n.advice.habit || !!HABITS[n.advice.habit]) && legal(n.fen, n.move);
/** The questions closest to being learned come first, then the oldest. */
const closest = (a: { solved: number; due: string }, b: { solved: number; due: string }) => b.solved - a.solved || a.due.localeCompare(b.due);

/** What is worth learning from a game: its costliest slips, with different habits if possible. */
export function worthLearning(notes: Note[]): Note[] {
  const slips = notes.filter(n => n.advice.betterMove && n.advice.habit && n.advice.loss >= WORTH).sort((a, b) => b.advice.loss - a.advice.loss);
  const first = slips[0];
  if (!first) return [];
  const other = slips.find(n => n !== first && n.advice.habit !== first.advice.habit) ?? slips[1];
  return [first, other].filter(Boolean).slice(0, MISTAKES_A_GAME);
}

export const store = {
  game(): SavedGame | null {
    const game = load<SavedGame | null>('game', null);
    try {
      const chess = new Chess();
      for (const uci of game!.moves) playUci(chess, uci);
      if (!LEVELS[game!.level] || !'wb'.includes(game!.me)) return null;
      return { ...game!, notes: Array.isArray(game!.notes) ? game!.notes.filter(n => n?.advice?.grade) : [] };
    } catch {
      return null;
    }
  },
  saveGame: (game: SavedGame | null) => save('game', game),

  settings(): Settings {
    const settings: Settings = { name: '', color: 'w', level: 0, mode: 'guide', sound: true, ...load<Partial<Settings>>('settings', {}) };
    if (!LEVELS[settings.level]) settings.level = 0;
    if (!['guide', 'think', 'own'].includes(settings.mode)) settings.mode = 'guide';
    if (settings.color !== 'b') settings.color = 'w';
    settings.name = String(settings.name);
    return settings;
  },
  saveSettings: (settings: Settings) => save('settings', settings),

  skills(): Skills {
    const skills = load<Skills>('skills', {});
    return Object.fromEntries(Object.entries(skills).filter(([id, tries]) => id in HABITS && Array.isArray(tries) && tries.every(t => typeof t?.ok === 'boolean')));
  },
  record(habit: HabitId, ok: boolean) {
    const skills = store.skills();
    skills[habit] = [...(skills[habit] ?? []), { d: day(), ok }].slice(-RECENT);
    save('skills', skills);
  },

  games: () => list<FinishedGame>('games', g => g.id && LEVELS[g.level] && Array.isArray(g.moves) && Array.isArray(g.chances) && g.key.every(soundNote)),
  addGame(game: FinishedGame) {
    save('played', store.played() + 1);
    save('games', [game, ...store.games()].slice(0, GAMES));
  },
  /** Every game so far. The list above only keeps the newest. */
  played: () => load('played', store.games().length),
  fixGame: (id: string, fixed: number) => save('games', store.games().map(g => (g.id === id ? { ...g, fixed } : g))),

  lessons: () => list<string>('lessons', id => LESSONS.some(l => l.id === id)),
  finishLesson(id: string, missed: number[] = []) {
    if (!store.lessons().includes(id)) save('lessons', [...store.lessons(), id]);
    save('lesson-misses', [...store.lessonMisses().filter(m => m.id !== id), ...missed.map(step => ({ id, step, due: day(1) }))]);
    store.didToday({ lesson: id });
  },
  lessonMisses: () => list<LessonMiss>('lesson-misses', m => LESSONS.find(l => l.id === m.id)!.steps[m.step] && m.due),
  answerLessonMiss: (miss: LessonMiss, right: boolean) =>
    save(
      'lesson-misses',
      store.lessonMisses().flatMap(m => (m.id !== miss.id || m.step !== miss.step ? [m] : right ? [] : [{ ...m, due: day(1) }]))
    ),

  drills: () => load<DrillScores>('drills', {}),
  /** True if this beats your best round so far. */
  finishDrill(id: DrillId, right: number): boolean {
    const drills = store.drills();
    const old = drills[id];
    drills[id] = { rounds: (old?.rounds ?? 0) + 1, best: Math.max(old?.best ?? 0, right), last: right };
    save('drills', drills);
    store.didToday({ drill: id });
    return !!old && right > old.best;
  },
  /** Puzzles already shown, so that a new round brings new ones. */
  seen(id: DrillId): number[] {
    const seen = load<Partial<Record<DrillId, number[]>>>('seen', {})[id];
    return Array.isArray(seen) ? seen : [];
  },
  saveSeen: (id: DrillId, seen: number[]) => save('seen', { ...load('seen', {}), [id]: seen }),

  misses: () => list<Miss>('misses', m => PUZZLE_KINDS.includes(m.kind) && m.i < puzzleCount(m.kind) && puzzleAt(m.kind, m.i).fen === m.fen && m.due),
  /** Keeps a missed puzzle for later, and lets go of one you have solved often enough. */
  answerPuzzle([kind, i]: PuzzleId, right: boolean) {
    const misses = store.misses();
    const known = misses.find(m => m.kind === kind && m.i === i);
    const rest = misses.filter(m => m !== known);
    if (!right) {
      if (!known && rest.length >= MISSES) return;
      save('misses', [...rest, { kind, i, fen: puzzleAt(kind, i).fen, solved: 0, due: day(MISS_AFTER[0]) }]);
    } else if (known) {
      const solved = known.solved + 1;
      save('misses', solved >= MISS_AFTER.length ? rest : [...rest, { ...known, solved, due: day(MISS_AFTER[solved]) }]);
    }
  },

  mistakes: () => list<Mistake>('mistakes', m => m.advice.betterMove && m.due && m.solved >= 0 && soundNote(m as unknown as Note)),
  /** What to go over today: a few at a time. */
  dueMistakes: () =>
    store
      .mistakes()
      .filter(m => m.due <= day())
      .sort(closest)
      .slice(0, Math.max(0, MISTAKES_A_DAY - (store.today().mistakes ?? 0))),
  addMistakes(notes: Note[]) {
    const known = store.mistakes();
    const fresh = worthLearning(notes.filter(n => !known.some(m => m.fen === n.fen))).map(n => ({ fen: n.fen, move: n.move, advice: n.advice, solved: 0, due: day(1) }));
    save('mistakes', [...known, ...fresh].slice(0, Math.max(MISTAKES, known.length)));
  },
  answerMistake(fen: string, right: boolean) {
    const kept = store.mistakes().flatMap(m => {
      if (m.fen !== fen) return [m];
      const solved = right ? m.solved + 1 : Math.max(0, m.solved - 1);
      if (solved < RETURN_AFTER.length) return [{ ...m, solved, due: day(right ? RETURN_AFTER[solved] : 1) }];
      save('learned', store.learned() + 1);
      return [];
    });
    save('mistakes', kept);
    store.didToday({ mistakes: (store.today().mistakes ?? 0) + 1 });
  },
  learned: () => load('learned', 0),

  checkups: () => list<CheckUp>('checkups', c => c.day && c.of > 0 && c.right >= 0),
  addCheckup(right: number, of: number) {
    save('checkups', [...store.checkups(), { day: day(), right, of }]);
    store.didToday({ checkup: true, warmup: true });
  },

  /** The fewest moves you have needed to finish each won position. */
  finishes: () => load<Record<string, number>>('finishes', {}),
  addFinish(id: string, moves: number) {
    const finishes = store.finishes();
    save('finishes', { ...finishes, [id]: Math.min(moves, finishes[id] ?? Infinity) });
  },

  /** Won positions you left halfway: the moves so far. */
  finishing(id: string): string[] {
    const moves = load<Record<string, string[]>>('finishing', {})[id];
    return Array.isArray(moves) ? moves : [];
  },
  saveFinishing(id: string, moves: string[]) {
    const { [id]: _, ...rest } = load<Record<string, string[]>>('finishing', {});
    save('finishing', moves.length ? { ...rest, [id]: moves } : rest);
  },

  /** The habit to work on, taken from your last game. */
  focus(): HabitId | null {
    const { habit } = load<{ habit?: HabitId }>('focus', {});
    return habit && habit in HABITS ? habit : null;
  },
  saveFocus: (habit: HabitId | null) => save('focus', { habit, since: day() }),
  /** The drill that filled the lesson's place lately, and on how many days running. */
  focusRun: () => load<{ drill?: DrillId; days?: number; last?: string }>('focus-run', {}),
  saveFocusRun: (drill: DrillId) => {
    const run = store.focusRun();
    if (run.last !== day()) save('focus-run', { drill, last: day(), days: run.drill === drill ? (run.days ?? 0) + 1 : 1 });
  },

  /** How many games you had played when the coach last suggested each change. */
  offers: () => load<{ mode?: number; level?: number }>('offers', {}),
  saveOffer: (what: 'mode' | 'level') => save('offers', { ...store.offers(), [what]: store.played() }),

  today(): Today {
    const today = load<Today | null>('today', null);
    if (today?.day !== day()) return { day: day() };
    return { ...today, lesson: LESSONS.some(l => l.id === today.lesson) ? today.lesson : undefined, drill: today.drill! in DRILLS ? today.drill : undefined };
  },
  didToday(what: Partial<Today>) {
    save('today', { ...store.today(), ...what });
    const days = store.days();
    if (!days.includes(day())) {
      save('days', [...days, day()].slice(-DAYS));
      // Asks Safari not to clear a site that is in use.
      void globalThis.navigator?.storage?.persist?.().catch(() => undefined);
    }
  },
  didMove: () => store.didToday({ moves: (store.today().moves ?? 0) + 1 }),
  /** Days with some practice, oldest first. */
  days: () => list<string>('days', d => /^\d{4}-\d\d-\d\d$/.test(d)),

  backup(): string {
    const data: Record<string, unknown> = {};
    for (const key of Object.keys(SHAPE)) {
      const value = load<unknown>(key, null);
      if (value !== null) data[key] = value;
    }
    return JSON.stringify({ app: 'chess-coach', version: VERSION, saved: new Date().toISOString(), data });
  },
  restore(text: string): 'done' | 'wrong file' | 'full' {
    let data: Record<string, unknown>;
    try {
      const file = JSON.parse(text);
      if (file?.app !== 'chess-coach' || shapeOf(file.data) !== 'object') return 'wrong file';
      data = file.data;
    } catch {
      return 'wrong file';
    }
    const entries = Object.entries(data).filter(([key, value]) => value !== null && key in SHAPE);
    if (!entries.length || entries.some(([key, value]) => shapeOf(value) !== SHAPE[key])) return 'wrong file';
    const old = Object.keys(localStorage).filter(key => key.startsWith(PREFIX)).map(key => [key, localStorage.getItem(key)!]);
    store.erase();
    if (entries.every(([key, value]) => save(key, value))) {
      upgrade();
      return 'done';
    }
    store.erase();
    for (const [key, value] of old) localStorage.setItem(key, value);
    return 'full';
  },
  erase() {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
  }
};

/** Brings data from an older version up to date. Safe to run every time. */
export function upgrade(): void {
  if (load('version', 1) >= VERSION) return;
  // Ending a game could save it more than once.
  const games = store.games();
  const once = games.filter((g, i) => !games.slice(i + 1).some(o => o.moves.join() === g.moves.join() && Math.abs(Date.parse(o.id) - Date.parse(g.id)) < 600_000));
  if (once.length < games.length) save('games', once);
  // Every game used to add up to eight mistakes. Keep the ones that teach the most.
  const mistakes = store.mistakes();
  if (mistakes.length)
    save(
      'mistakes',
      mistakes
        .filter(m => m.advice.habit)
        .sort((a, b) => b.solved - a.solved || b.advice.loss - a.advice.loss)
        .slice(0, MISTAKES)
    );
  // The first version didn't count days, but its games have dates.
  if (!store.days().length && games.length) save('days', [...new Set(games.map(g => day(0, new Date(g.id))))].sort().slice(-DAYS));
  save('version', VERSION);
}
