import type { HabitId } from './habits.ts';

const PATHS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  undo: '<path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 6 6"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9.5C7.5 20 4 17 4 12V6z"/>',
  bolt: '<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>',
  scale: '<path d="M12 4v16M7 20h10M4 7h16M4 7l-2 7h5L4 7zM20 7l-3 7h5l-2-7z"/>',
  sun: '<path d="M4 17h16M7 17a5 5 0 0 1 10 0M12 5v3M4.5 9.5l2 1.5M19.5 9.5l-2 1.5"/>'
};

export const icon = (name: keyof typeof PATHS) => `<svg viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;

const HABIT_ICON: Record<HabitId, keyof typeof PATHS> = {
  threat: 'eye',
  guard: 'shield',
  forcing: 'bolt',
  count: 'scale',
  develop: 'sun'
};

export const habitIcon = (id: HabitId) => icon(HABIT_ICON[id]);
