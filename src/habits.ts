import type { DrillId } from './drills.ts';

export type HabitId =
  | 'threat' | 'guard' | 'forcing' | 'count' | 'develop' | 'king' | 'fork' | 'pin' | 'behind' | 'air' | 'trade' | 'endgame' | 'finish';

export interface Habit {
  name: string;
  /** The line to remember. */
  line: string;
  /** A question to ask yourself before moving. */
  ask: string;
  lesson: string;
  drill: DrillId;
  /** No drill trains this one: practise it with its lesson, or by playing out this won position. */
  practise?: 'lesson' | 'finish';
}

export const HABITS: Record<HabitId, Habit> = {
  threat: { name: 'See the threat', line: 'Ask what their move wants', ask: 'What does their last move want?', lesson: 'routine', drill: 'threat' },
  guard: { name: 'Guard your pieces', line: 'Check what they can take', ask: 'What can they take?', lesson: 'loose', drill: 'blunder' },
  forcing: { name: 'Look for checks and captures', line: 'Checks, captures, threats', ask: 'Any check, capture or threat?', lesson: 'routine', drill: 'free' },
  count: { name: 'Count the trade', line: 'Count before you capture', ask: 'If you capture, what do they take back?', lesson: 'count', drill: 'count' },
  develop: { name: 'Bring everyone out', line: 'New move, new piece', ask: 'Which piece has not moved yet?', lesson: 'opening', drill: 'mixed', practise: 'lesson' },
  king: { name: 'Hide the king', line: 'Castle early, sleep well', ask: 'Is your king safe yet?', lesson: 'opening', drill: 'mixed', practise: 'lesson' },
  fork: { name: 'Hit two things', line: 'One move, two targets', ask: 'Can one move attack two things?', lesson: 'fork', drill: 'fork' },
  pin: { name: 'Spot the pin', line: 'Pinned pieces are stuck', ask: 'Is a piece stuck?', lesson: 'pin', drill: 'pin' },
  behind: { name: 'Look along the lines', line: 'Look behind the piece', ask: 'What stands behind their piece?', lesson: 'skewer', drill: 'mixed', practise: 'lesson' },
  air: { name: 'Give the king air', line: 'Open a window', ask: 'Can your king get out?', lesson: 'backrank', drill: 'mate' },
  trade: { name: 'Trade when ahead', line: 'Up pieces? Swap pieces', ask: 'Ahead? Can you swap?', lesson: 'ahead', drill: 'count' },
  endgame: { name: 'Use the king at the end', line: 'King up, pawns go', ask: 'Can your king step up?', lesson: 'endgame', drill: 'mixed', practise: 'finish' },
  finish: { name: 'Finish the game', line: 'Box in their king', ask: 'Where can their king still go?', lesson: 'queen-mate', drill: 'mate', practise: 'finish' }
};

export const HABIT_IDS = Object.keys(HABITS) as HabitId[];
