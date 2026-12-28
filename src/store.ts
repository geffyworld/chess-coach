/* Everything is saved on this device only. */
import type { Color } from 'chess.js';
import type { Advice } from './coach.ts';
import type { DrillId } from './drills.ts';
import type { HabitId } from './habits.ts';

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
}

export interface SavedGame {
  me: Color;
  level: number;
  mode: Mode;
  moves: string[];
  notes: Note[];
}

export interface FinishedGame extends Omit<SavedGame, 'notes'> {
  id: string;
  result: Result;
  /** Your moves judged, and how many of them were good. */
  judged: number;
  good: number;
  /** Your winning chance after each of your moves. */
  chances: { ply: number; after: number }[];
  key: Note[];
}

export interface Settings {
  name: string;
  color: Color;
  level: number;
  mode: Mode;
}

/** A mistake of yours that comes back as a drill. */
export interface Mistake {
  fen: string;
  move: string;
  advice: Advice;
  /** How many times in a row you have solved it. */
  solved: number;
  due: string;
}

export interface Today {
  day: string;
  lesson?: string;
  drill?: DrillId;
  game?: boolean;
}

/** Whether you kept each habit, newest last. */
export type Habits = Partial<Record<HabitId, boolean[]>>;
export type DrillScores = Partial<Record<DrillId, { rounds: number; best: number; last: number }>>;

const PREFIX = 'chess-coach.';
const RECENT = 20;
const GAMES = 40;
const MISTAKES = 60;
/** Days until a solved mistake comes back. After the last one it is learned. */
export const RETURN_AFTER = [1, 3, 7];

function load<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null') as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Private browsing or full storage: the app still works, it just doesn't remember.
  }
}

/** The local date, such as 2026-12-29, `add` days from now. */
export function day(add = 0, now = new Date()): string {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + add);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

/** The first version counted habits without their order. */
function oldTally(): Habits {
  const habits: Habits = {};
  const old = load<Partial<Record<HabitId, { kept: number; missed: number }>>>('habits', {});
  for (const [id, { kept, missed }] of Object.entries(old))
    habits[id as HabitId] = [...Array<boolean>(missed).fill(false), ...Array<boolean>(kept).fill(true)].slice(-RECENT);
  return habits;
}

export const store = {
  game(): SavedGame | null {
    const game = load<SavedGame | null>('game', null);
    return game && { ...game, notes: game.notes ?? [] };
  },
  saveGame: (game: SavedGame | null) => save('game', game),

  settings: (): Settings => ({ name: '', color: 'w', level: 0, mode: 'guide', ...load<Partial<Settings>>('settings', {}) }),
  saveSettings: (settings: Settings) => save('settings', settings),

  habits: () => load<Habits | null>('recent-habits', null) ?? oldTally(),
  record(habit: HabitId, kept: boolean) {
    const habits = store.habits();
    habits[habit] = [...(habits[habit] ?? []), kept].slice(-RECENT);
    save('recent-habits', habits);
  },

  games: () => load<FinishedGame[]>('games', []),
  addGame: (game: FinishedGame) => save('games', [game, ...store.games()].slice(0, GAMES)),

  lessons: () => load<string[]>('lessons', []),
  finishLesson(id: string) {
    if (!store.lessons().includes(id)) save('lessons', [...store.lessons(), id]);
    store.didToday({ lesson: id });
  },

  drills: () => load<DrillScores>('drills', {}),
  finishDrill(id: DrillId, right: number) {
    const drills = store.drills();
    const old = drills[id];
    drills[id] = { rounds: (old?.rounds ?? 0) + 1, best: Math.max(old?.best ?? 0, right), last: right };
    save('drills', drills);
    store.didToday({ drill: id });
  },
  /** Puzzles already shown, so that a new round brings new ones. */
  seen: (id: DrillId) => load<Partial<Record<DrillId, number[]>>>('seen', {})[id] ?? [],
  saveSeen: (id: DrillId, seen: number[]) => save('seen', { ...load('seen', {}), [id]: seen }),

  mistakes: () => load<Mistake[]>('mistakes', []),
  dueMistakes: () => store.mistakes().filter(m => m.due <= day()),
  addMistakes(notes: Note[]) {
    const known = store.mistakes();
    const fresh = notes
      .filter(n => n.advice.betterMove && !known.some(m => m.fen === n.fen))
      .map(n => ({ fen: n.fen, move: n.move, advice: n.advice, solved: 0, due: day(1) }));
    save('mistakes', [...known, ...fresh].slice(-MISTAKES));
  },
  answerMistake(fen: string, right: boolean) {
    const list = store.mistakes().flatMap(m => {
      if (m.fen !== fen) return [m];
      if (!right) return [{ ...m, solved: 0, due: day(1) }];
      const solved = m.solved + 1;
      return solved > RETURN_AFTER.length ? [] : [{ ...m, solved, due: day(RETURN_AFTER[solved - 1]) }];
    });
    save('mistakes', list);
  },

  today(): Today {
    const today = load<Today | null>('today', null);
    return today?.day === day() ? today : { day: day() };
  },
  didToday: (what: Partial<Today>) => save('today', { ...store.today(), ...what }),

  backup(): string {
    const data: Record<string, unknown> = {};
    for (const key of Object.keys(localStorage))
      if (key.startsWith(PREFIX)) data[key.slice(PREFIX.length)] = JSON.parse(localStorage.getItem(key)!);
    return JSON.stringify({ app: 'chess-coach', version: 1, saved: new Date().toISOString(), data });
  },
  /** False if the file isn't a backup from this app. */
  restore(text: string): boolean {
    try {
      const file = JSON.parse(text);
      if (file?.app !== 'chess-coach' || typeof file.data !== 'object' || !file.data) return false;
      store.erase();
      for (const [key, value] of Object.entries(file.data)) save(key, value);
      return true;
    } catch {
      return false;
    }
  },
  erase() {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
  }
};
