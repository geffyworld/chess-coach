/* Everything is saved on this device only. */
import { Chess, type Color } from 'chess.js';
import { playUci } from './board-facts.ts';
import { isSlip, type Advice } from './coach.ts';
import { DRILLS, puzzleAt, puzzleCount, PUZZLE_KINDS, ROUND, type DrillId, type PuzzleId, type PuzzleKind } from './drills.ts';
import { HABITS, type HabitId } from './habits.ts';
import { FINISHES } from './finish.ts';
import { PLAIN, cleanLook, type Look } from './look.ts';
import { LESSONS } from './lessons.ts';
import { TRACKS, type TrackId } from './music.ts';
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
  /** Where the checkmate helper spoke up: moves played so far, and how many moves away checkmate was. */
  mates?: Record<number, number>;
  /** When the coach last asked about their threat, and how often. */
  asked?: { ply: number; times: number };
  /** The coach has already said that this game can't be saved. */
  gone?: boolean;
  /** Where the game starts, if not from move one. */
  start?: string;
  /** Going over a key moment: nothing is saved or counted. */
  practice?: boolean;
}

export interface FinishedGame extends Omit<SavedGame, 'notes' | 'asked' | 'mates' | 'gone' | 'start' | 'practice'> {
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
  /** Every move that gave something away, with or without help. */
  dropped?: number;
  /** Moves you needed after the game was won. */
  extra?: number;
  /** How often each habit slipped. */
  slips?: Partial<Record<HabitId, number>>;
  /** Key moments you solved afterwards. */
  fixed?: number;
}

export interface Settings {
  name: string;
  /** The side you play. Random is drawn afresh for each game. */
  color: Color | 'random';
  level: number;
  mode: Mode;
  sound: boolean;
  /** Shows where their king can go when you can force checkmate soon. */
  mates: boolean;
  /** Background music: whether it plays, which track, and how loud from 0 to 100. */
  music: boolean;
  track: TrackId;
  volume: number;
  look: Look;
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
  /** Only tests of the same series can be compared. */
  series?: number;
  /** The kinds you got no question right in. */
  weak?: PuzzleKind[];
}

export interface Today {
  day: string;
  warmup?: boolean;
  checkup?: boolean;
  lesson?: string;
  /** The drill that took the place of a lesson. */
  drill?: DrillId;
  /** The won position that took the place of a lesson. */
  finish?: string;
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
const VERSION = 3;
/** Counts up when an opponent is added in the middle of the list. */
const LEVELS_VERSION = 2;
const RECENT = 60;
const GAMES = 40;
const DAYS = 60;
/** The queue stays short enough to empty. A new mistake takes the place of an old one that isn't solved yet. */
const MISTAKES = 12;
/** With fewer waiting than this, a game may add two instead of one. */
const FEW_MISTAKES = 6;
const MISTAKES_A_DAY = 3;
const MISSES = 20;
/** A slip smaller than this isn't worth coming back to. */
const WORTH = 10;
/** Days until a solved question comes back. After the last one it is learned. */
export const RETURN_AFTER = [1, 3, 7];
const MISS_AFTER = [1, 4];
/** Your own moves in a day that count as having played. */
export const MOVES_A_DAY = 12;
/** Days after a lesson when one of its questions comes back. */
const RECALL_AFTER = [7, 30];
/** The current series of check-ups. The first one named what to look for, so its scores can't be compared. */
export const SERIES = 2;
/** Moves in a game that a "given away" rate needs before it means something. */
const FREE = 10;
const USUAL_GAME = 30;
/** Games at the start that say where you began. */
export const START_GAMES = 3;

/** What each saved value must look like. Anything else counts as no data. */
const SHAPE: Record<string, 'list' | 'object' | 'number'> = {
  version: 'number', game: 'object', settings: 'object', skills: 'object', games: 'list', played: 'number', lessons: 'list',
  'lesson-misses': 'list', drills: 'object', seen: 'object', misses: 'list', mistakes: 'list', learned: 'number', checkups: 'list',
  finishes: 'object', finishing: 'object', 'finish-days': 'object', today: 'object', yesterday: 'object', 'last-warmup': 'object',
  'lesson-days': 'object', practised: 'object', boost: 'object', stuck: 'list', levels: 'number', wins: 'number', start: 'number', days: 'list', focus: 'object', offers: 'object', 'focus-run': 'object',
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

/** `date` with `add` days added. */
export function later(date: string, add: number): string {
  const [year, month, dayOfMonth] = date.split('-').map(Number);
  return day(add, new Date(year, month - 1, dayOfMonth));
}

const tidy = (t: Today): Today => ({
  ...t,
  lesson: LESSONS.some(l => l.id === t.lesson) ? t.lesson : undefined,
  drill: t.drill! in DRILLS ? t.drill : undefined,
  finish: FINISHES.some(f => f.id === t.finish) ? t.finish : undefined
});

const legal = (fen: string, move: string) => !!playUci(new Chess(fen), move);
const soundNote = (n: Note) => !!n.advice.grade && (!n.advice.habit || !!HABITS[n.advice.habit]) && legal(n.fen, n.move);
/** The questions closest to being learned come first, then the oldest. */
const closest = (a: { solved: number; due: string }, b: { solved: number; due: string }) => b.solved - a.solved || a.due.localeCompare(b.due);

/** What is worth learning from a game: its costliest slips, with different habits if possible. */
export function worthLearning(notes: Note[], most = 2): Note[] {
  const slips = notes.filter(n => n.advice.betterMove && n.advice.habit && n.advice.loss >= WORTH).sort((a, b) => b.advice.loss - a.advice.loss);
  const first = slips[0];
  if (!first) return [];
  const other = slips.find(n => n !== first && n.advice.habit !== first.advice.habit) ?? slips[1];
  return [first, other].filter(Boolean).slice(0, most);
}

/** Did this move give a piece away or allow checkmate, when there was something better? */
export const gaveAway = ({ advice }: Note): boolean => advice.given >= 2 || (isSlip(advice.grade) && advice.before > 0 && advice.after === 0);

/** How often you gave a piece away for every 30 moves, or null if too few moves were your own. Help hides mistakes, so guided games don't count. */
export const givenRate = (g: FinishedGame): number | null => (g.mode !== 'guide' && (g.free ?? 0) >= FREE ? ((g.given ?? 0) / g.free!) * USUAL_GAME : null);
export const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

/** Puts back what a full queue would lose: the new entry takes the place of the oldest one with the least progress. */
function squeeze<T extends { solved: number; due: string }>(waiting: T[], fresh: T, most: number): T[] {
  if (waiting.length < most) return [...waiting, fresh];
  const out = [...waiting].sort((a, b) => a.solved - b.solved || a.due.localeCompare(b.due))[0];
  return [...waiting.filter(m => m !== out), fresh];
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
    const settings: Settings = { name: '', color: 'w', level: 0, mode: 'guide', sound: true, mates: true, look: PLAIN, music: true, track: 'morning', volume: 60, ...load<Partial<Settings>>('settings', {}) };
    if (!LEVELS[settings.level]) settings.level = 0;
    if (!['guide', 'think', 'own'].includes(settings.mode)) settings.mode = 'guide';
    if (!['w', 'b', 'random'].includes(settings.color)) settings.color = 'w';
    settings.mates = settings.mates !== false;
    settings.name = String(settings.name);
    if (!Object.hasOwn(TRACKS, settings.track)) settings.track = 'morning';
    if (!(settings.volume >= 0 && settings.volume <= 100)) settings.volume = 60;
    settings.look = cleanLook(settings.look);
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
    if (game.result === 'win') save('wins', store.wins() + 1);
    save('games', [game, ...store.games()].slice(0, GAMES));
    const rates = store.games().map(givenRate).filter(r => r !== null);
    if (store.start() === null && rates.length >= START_GAMES) save('start', mean(rates.slice(-START_GAMES)));
  },
  wins: () => load('wins', store.games().filter(g => g.result === 'win').length),
  /** Where you began: pieces given away in your first games without the guide. Never changes. */
  start: () => load<number | null>('start', null),
  /** Every game so far. The list above only keeps the newest. */
  played: () => load('played', store.games().length),
  fixGame: (id: string, fixed: number) => save('games', store.games().map(g => (g.id === id ? { ...g, fixed } : g))),

  lessons: () => list<string>('lessons', id => LESSONS.some(l => l.id === id)),
  finishLesson(id: string, missed: number[] = []) {
    const fresh = !store.lessons().includes(id);
    if (fresh) {
      save('lessons', [...store.lessons(), id]);
      save('lesson-days', { ...store.lessonDays(), [id]: { day: day(), asked: 0 } });
    }
    save('lesson-misses', [...store.lessonMisses().filter(m => m.id !== id), ...missed.map(step => ({ id, step, due: day(1) }))]);
    // Going over an old lesson doesn't use up today's new one.
    store.didToday(fresh ? { lesson: id } : {});
  },
  lessonDays(): Record<string, { day: string; asked: number }> {
    const days = load<Record<string, { day: string; asked: number }>>('lesson-days', {});
    return Object.fromEntries(Object.entries(days).filter(([, d]) => typeof d?.day === 'string' && d.asked >= 0));
  },
  /** A question from a lesson you finished a week or a month ago. */
  recall(): LessonMiss | null {
    const days = store.lessonDays();
    const due = LESSONS.flatMap(l => {
      const known = days[l.id];
      if (!known || known.asked >= RECALL_AFTER.length) return [];
      const date = later(known.day, RECALL_AFTER[known.asked]);
      const steps = l.steps.flatMap((s, i) => (s.kind === 'show' ? [] : [i]));
      return date <= day() && steps.length ? [{ id: l.id, step: steps[(steps.length - 1 + known.asked) % steps.length], due: date }] : [];
    });
    return due.sort((a, b) => a.due.localeCompare(b.due))[0] ?? null;
  },
  answerRecall({ id, step }: LessonMiss, right: boolean) {
    const days = store.lessonDays();
    save('lesson-days', { ...days, [id]: { ...days[id], asked: days[id].asked + 1 } });
    if (!right && !store.lessonMisses().some(m => m.id === id && m.step === step)) save('lesson-misses', [...store.lessonMisses(), { id, step, due: day(1) }]);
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
    save('practised', { ...load('practised', {}), [kind]: store.practised(kind) + 1 });
    const misses = store.misses();
    const known = misses.find(m => m.kind === kind && m.i === i);
    const rest = misses.filter(m => m !== known);
    if (!right) {
      save('misses', squeeze(rest, { kind, i, fen: puzzleAt(kind, i).fen, solved: 0, due: day(MISS_AFTER[0]) }, MISSES));
    } else if (known) {
      const solved = known.solved + 1;
      save('misses', solved >= MISS_AFTER.length ? rest : [...rest, { ...known, solved, due: day(MISS_AFTER[solved]) }]);
    }
  },

  /** How many questions of a kind you have answered. */
  practised(kind: PuzzleKind): number {
    const count = load<Partial<Record<PuzzleKind, number>>>('practised', {})[kind];
    return typeof count === 'number' ? count : (store.drills()[kind]?.rounds ?? 0) * ROUND;
  },
  /** What to go over today: missed puzzles and lesson questions in turn, the ones closest to being learned first. */
  dueMisses(): ({ lesson: LessonMiss } | { puzzle: Miss })[] {
    const lessons = store.lessonMisses().filter(m => m.due <= day());
    const puzzles = store.misses().filter(m => m.due <= day()).sort(closest);
    return Array.from({ length: Math.max(lessons.length, puzzles.length) }).flatMap((_, i) => [
      ...(puzzles[i] ? [{ puzzle: puzzles[i] }] : []),
      ...(lessons[i] ? [{ lesson: lessons[i] }] : [])
    ]);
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
    const fresh = worthLearning(notes.filter(n => !known.some(m => m.fen === n.fen)), known.length < FEW_MISTAKES ? 2 : 1);
    save('mistakes', fresh.reduce((all, n) => squeeze<Mistake>(all, { fen: n.fen, move: n.move, advice: n.advice, solved: 0, due: day(1) }, MISTAKES), known));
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
  addCheckup(right: number, of: number, weak: PuzzleKind[] = []) {
    save('checkups', [...store.checkups(), { day: day(), right, of, series: SERIES, weak }]);
    save('boost', { kinds: weak, left: 3 });
    store.didToday({ checkup: true, warmup: true });
  },
  /** What the last check-up showed is worth extra practice, for the next few warm-ups. */
  boost(): PuzzleKind[] {
    const { kinds, left } = load<{ kinds?: PuzzleKind[]; left?: number }>('boost', {});
    return left && Array.isArray(kinds) ? kinds.filter(k => PUZZLE_KINDS.includes(k)) : [];
  },
  finishWarmup() {
    const { kinds, left } = load<{ kinds?: PuzzleKind[]; left?: number }>('boost', {});
    if (left) save('boost', { kinds, left: left - 1 });
    store.didToday({ warmup: true });
  },
  /** The last day you did a warm-up or a check-up. */
  lastWarmup: () => load<{ day?: string }>('last-warmup', {}).day ?? null,

  /** The fewest moves you have needed to finish each won position. */
  finishes: () => load<Record<string, number>>('finishes', {}),
  addFinish(id: string, moves: number) {
    const finishes = store.finishes();
    save('finishes', { ...finishes, [id]: Math.min(moves, finishes[id] ?? Infinity) });
  },

  /** Practising a won position counts once you have won it or tried for long enough. */
  didFinish(id: string) {
    save('finish-days', { ...store.finishDays(), [id]: day() });
    store.didToday({ finish: id });
  },
  finishDays: () => load<Record<string, string>>('finish-days', {}),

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
  /** Habits you have already been told have stuck. */
  stuck: () => list<HabitId>('stuck', id => id in HABITS),
  saveStuck: (ids: HabitId[]) => save('stuck', ids),
  /** The drill that filled the lesson's place lately, and on how many days running. */
  focusRun: () => load<{ drill?: DrillId; days?: number; last?: string }>('focus-run', {}),
  saveFocusRun: (drill: DrillId) => {
    const run = store.focusRun();
    if (run.last !== day()) save('focus-run', { drill, last: day(), days: run.drill === drill ? (run.days ?? 0) + 1 : 1 });
  },

  /** How many games you had played when the coach last suggested each change. */
  offers: () => load<{ mode?: number; level?: number; finish?: number }>('offers', {}),
  saveOffer: (what: 'mode' | 'level' | 'finish') => save('offers', { ...store.offers(), [what]: store.played() }),

  today(): Today {
    const today = load<Today | null>('today', null);
    if (today?.day !== day()) return { day: day() };
    return tidy(today);
  },
  /** What you did on the last day you practised before today. */
  lastTime(): Today | null {
    const today = load<Today | null>('today', null);
    const last = today && today.day !== day() ? today : load<Today | null>('yesterday', null);
    return last && typeof last.day === 'string' && last.day < day() ? tidy(last) : null;
  },
  didToday(what: Partial<Today>) {
    const last = load<Today | null>('today', null);
    if (last && last.day !== day()) save('yesterday', last);
    if (what.warmup) save('last-warmup', { day: day() });
    save('today', { ...store.today(), ...what });
    const days = store.days();
    if (!days.includes(day())) {
      save('days', [...days, day()].slice(-DAYS));
      // Asks Safari not to clear a site that is in use.
      void globalThis.navigator?.storage?.persist?.().catch(() => undefined);
    }
  },
  /** True for the move that makes it enough for today. */
  didMove(): boolean {
    const moves = (store.today().moves ?? 0) + 1;
    store.didToday({ moves });
    return moves === MOVES_A_DAY && !store.today().game;
  },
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
  },
  /** Erases everything and marks the empty data as up to date, so that nothing is moved up again next time. */
  startOver() {
    store.erase();
    upgrade();
  }
};

/** Opponents used to be numbered 0 to 3. The new one in the middle moves the last two up. */
function moveLevels(): void {
  if (load('levels', 1) >= LEVELS_VERSION) return;
  const up = <T extends { level?: number } | null>(saved: T): T => (saved && typeof saved.level === 'number' && saved.level >= 2 ? { ...saved, level: saved.level + 1 } : saved);
  for (const key of ['game', 'settings']) {
    const saved = load<{ level?: number } | null>(key, null);
    if (saved) save(key, up(saved));
  }
  const games = load<({ level?: number } | null)[]>('games', []);
  if (games.length) save('games', games.map(up));
  save('levels', LEVELS_VERSION);
}

/** Brings data from an older version up to date. Safe to run every time. */
export function upgrade(): void {
  moveLevels();
  if (load('version', 1) >= VERSION) return;
  // Lessons had no dates. Their questions come back a week from now.
  const known = store.lessonDays();
  save('lesson-days', Object.fromEntries(store.lessons().map(id => [id, known[id] ?? { day: day(), asked: 0 }])));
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
