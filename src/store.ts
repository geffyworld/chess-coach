/* Everything is saved on this device only. */
import type { Color } from 'chess.js';
import type { Advice } from './coach.ts';
import type { HabitId } from './habits.ts';

export type Mode = 'guide' | 'think' | 'own';

export interface Moment {
  fen: string;
  move: string;
  advice: Advice;
}

export interface SavedGame {
  me: Color;
  level: number;
  mode: Mode;
  moves: string[];
  moments: Moment[];
}

export interface Settings {
  color: Color;
  level: number;
  mode: Mode;
}

export type Tally = Partial<Record<HabitId, { kept: number; missed: number }>>;

function load<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(`chess-coach.${key}`) ?? 'null') as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(`chess-coach.${key}`, JSON.stringify(value));
  } catch {
    // Private browsing or full storage: the game still works, it just isn't remembered.
  }
}

export const store = {
  game: () => load<SavedGame | null>('game', null),
  saveGame: (game: SavedGame | null) => save('game', game),
  settings: () => load<Settings>('settings', { color: 'w', level: 0, mode: 'guide' }),
  saveSettings: (settings: Settings) => save('settings', settings),
  tally: () => load<Tally>('habits', {}),
  record(habit: HabitId, kept: boolean) {
    const tally = store.tally();
    const entry = (tally[habit] ??= { kept: 0, missed: 0 });
    entry[kept ? 'kept' : 'missed']++;
    save('habits', tally);
  }
};
