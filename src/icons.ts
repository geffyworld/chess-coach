import type { HabitId } from './habits.ts';

const PATHS = {
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  book: '<path d="M12 6c-2-1.6-5-2-9-2v14c4 0 7 .4 9 2 2-1.6 5-2 9-2V4c-4 0-7 .4-9 2zM12 6v14"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  chart: '<path d="M5 20v-7M12 20V4M19 20v-10"/>',
  gear: '<path d="M3 7h9M18 7h3M3 17h3M12 17h9"/><circle cx="15" cy="7" r="3"/><circle cx="9" cy="17" r="3"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  forward: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  undo: '<path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 6 6"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  check: '<path d="M5 13l4.5 4.5L19 7"/>',
  cross: '<path d="M6 6l12 12M18 6L6 18"/>',
  flag: '<path d="M5 21V4M5 4h13l-3 4.5 3 4.5H5"/>',
  again: '<path d="M20 11a8 8 0 1 0-2.3 6.7M20 5v6h-6"/>',
  star: '<path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2-5.6-3-5.6 3 1.2-6.2L3 9.5l6.3-.8z"/>',
  alert: '<path d="M12 4v10M12 19.5v.01"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9.5C7.5 20 4 17 4 12V6z"/>',
  bolt: '<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>',
  scale: '<path d="M12 4v16M7 20h10M4 7h16M4 7l-2 7h5L4 7zM20 7l-3 7h5l-2-7z"/>',
  sun: '<path d="M4 17h16M7 17a5 5 0 0 1 10 0M12 5v3M4.5 9.5l2 1.5M19.5 9.5l-2 1.5"/>',
  castle: '<path d="M6 20h12M7 20l1-9h8l1 9M6 11V5h3v2h2V5h2v2h2V5h3v6z"/>',
  fork: '<path d="M12 21v-7M12 14L5 7M12 14l7-7M5 12V7h5M19 12V7h-5"/>',
  pin: '<path d="M12 15v6M8 3h8M9 3v6l-3 4v2h12v-2l-3-4V3"/>',
  window: '<path d="M5 4h14v16H5zM12 4v16M5 12h14"/>',
  swap: '<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  up: '<path d="M12 20V5M6 11l6-6 6 6"/>'
};
export type IconName = keyof typeof PATHS;

export const icon = (name: IconName) => `<svg viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;

const HABIT_ICON: Record<HabitId, IconName> = {
  threat: 'eye', guard: 'shield', forcing: 'bolt', count: 'scale', develop: 'sun', king: 'castle',
  fork: 'fork', pin: 'pin', air: 'window', trade: 'swap', endgame: 'up', finish: 'flag'
};
export const habitIcon = (id: HabitId | null) => icon(id ? HABIT_ICON[id] : 'star');
