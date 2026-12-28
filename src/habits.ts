export type HabitId = 'threat' | 'guard' | 'forcing' | 'count' | 'develop';

export interface Habit {
  name: string;
  /** The line to remember. */
  line: string;
  /** A question to ask yourself before moving. */
  ask: string;
  about: string;
}

export const HABITS: Record<HabitId, Habit> = {
  threat: {
    name: 'Threat? Forcing? Safe?',
    line: 'Ask what their last move wants.',
    ask: 'What does their last move want?',
    about:
      'Before every move, ask three things. What are they threatening? Do I have a check, capture or threat? Is my move safe?'
  },
  guard: {
    name: 'Guard your pieces',
    line: 'Loose pieces get taken.',
    ask: 'Can they take one of your pieces?',
    about: 'Before you let go of a piece, look at every square they could capture on.'
  },
  forcing: {
    name: 'Look for forcing moves',
    line: 'Checks, captures, threats.',
    ask: 'Do you have a check, a capture or a threat?',
    about: 'Forcing moves leave them few choices, so look at those first on every turn.'
  },
  count: {
    name: 'Count the trade',
    line: 'Count before you capture.',
    ask: 'If you capture, what do they take back?',
    about: 'A pawn is worth 1, knights and bishops 3, a rook 5 and a queen 9. Add up both sides of the trade first.'
  },
  develop: {
    name: 'Bring everyone out',
    line: 'New move, new piece.',
    ask: 'Which piece is still asleep at home?',
    about: 'In the first ten moves, use each turn to bring out a new knight or bishop, or to castle.'
  }
};
