import type { HabitId } from './habits.ts';

/* Every icon sits in the middle of its 24 by 24 grid, so that it is centred in whatever holds it. A star is centred on its points, not on its box. */
const PATHS = {
  home: '<path class="d" d="M4 10.6a2 2 0 0 1 .75-1.56l6-4.85a2 2 0 0 1 2.5 0l6 4.85a2 2 0 0 1 .75 1.56V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path class="k" d="M12 20v-5"/>',
  play: '<path class="d" d="M7.5 5.9a1.5 1.5 0 0 1 2.27-1.29l10 6.1a1.5 1.5 0 0 1 0 2.58l-10 6.1A1.5 1.5 0 0 1 7.5 18.100z"/>',
  book: '<path class="d" d="M12 6.500C10 5 7 4.500 3 4.500v13.500c4 0 7 .5 9 2 2-1.500 5-2 9-2V4.500c-4 0-7 .5-9 2z"/><path class="k" d="M12 6.500V20"/>',
  target: '<circle class="d" cx="12" cy="12" r="9"/><circle class="k" cx="12" cy="12" r="4.500"/><path class="k" d="M12 12v.01"/>',
  chart: '<rect class="d" x="3" y="12.500" width="4.500" height="7.500" rx="1.500"/><rect class="d" x="9.750" y="4" width="4.500" height="16" rx="1.500"/><rect class="d" x="16.500" y="9" width="4.500" height="11" rx="1.500"/>',
  gear: '<path d="M10.46 4.86L10.44 2.12A10 10 0 0 1 13.56 2.12L13.54 4.86A7.3 7.3 0 0 1 15.96 5.87L17.88 3.91A10 10 0 0 1 20.09 6.12L18.13 8.04A7.3 7.3 0 0 1 19.14 10.46L21.88 10.44A10 10 0 0 1 21.88 13.56L19.14 13.54A7.3 7.3 0 0 1 18.13 15.96L20.09 17.88A10 10 0 0 1 17.88 20.09L15.96 18.13A7.3 7.3 0 0 1 13.54 19.14L13.56 21.88A10 10 0 0 1 10.44 21.88L10.46 19.14A7.3 7.3 0 0 1 8.04 18.13L6.12 20.09A10 10 0 0 1 3.91 17.88L5.87 15.96A7.3 7.3 0 0 1 4.86 13.54L2.12 13.56A10 10 0 0 1 2.12 10.44L4.86 10.46A7.3 7.3 0 0 1 5.87 8.04L3.91 6.12A10 10 0 0 1 6.12 3.91L8.04 5.87A7.3 7.3 0 0 1 10.46 4.86z"/><circle cx="12" cy="12" r="3"/>',
  back: '<path d="M15.5 5l-7 7 7 7"/>',
  next: '<path d="M8.5 5l7 7-7 7"/>',
  forward: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  undo: '<path d="M9 6.5l-5 5 5 5"/><path d="M4 11.5h10a6 6 0 0 1 6 6"/>',
  eye: '<path class="d" d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  check: '<path d="M5 12.75l4.5 4.5L19 6.75"/>',
  cross: '<path d="M6 6l12 12M18 6L6 18"/>',
  flag: '<path class="d" d="M6 3.500h13L16 8l3 4.500H6z"/><path d="M6 20.500v-17"/>',
  again: '<path d="M20 11a8 8 0 1 0-2.3 6.7M20 5v6h-6"/>',
  star: '<path fill="currentColor" stroke-width="1.6" d="M12 2.40L14.53 8.52L21.13 9.03L16.09 13.33L17.64 19.77L12 16.30L6.36 19.77L7.91 13.33L2.87 9.03L9.47 8.52z"/>',
  alert: '<path d="M12 4.25v10M12 19.75v.01"/>',
  shield: '<path class="d" d="M12 2.750l8 3v6c0 5-3.500 8-8 9.500-4.500-1.500-8-4.500-8-9.500v-6z"/>',
  bolt: '<path class="d" d="M13.500 2l-8 12h6l-1 8 8-12h-6z"/>',
  scale: '<path d="M12 4v16M7 20h10M4 7h16M4 7l-2 7h5L4 7zM20 7l-3 7h5l-2-7z"/>',
  sun: '<path class="d" d="M7 17a5 5 0 0 1 10 0z"/><path d="M4 17h16M12 5v3M4.500 9.500l2 1.500M19.500 9.500l-2 1.500"/>',
  castle: '<path class="d" d="M6 19.500h12M7 19.500l1-9h8l1 9M6 10.500v-6h3v2h2v-2h2v2h2v-2h3v6z"/>',
  fork: '<path d="M12 21v-7M12 14L5 7M12 14l7-7M5 12V7h5M19 12V7h-5"/>',
  pin: '<path d="M12 15v6M8 3h8M9 3v6l-3 4v2h12v-2l-3-4V3"/>',
  line: '<circle cx="5" cy="12" r="2.5"/><circle cx="12" cy="12" r="2.5"/><circle cx="19" cy="12" r="2.5"/>',
  window: '<path class="d" d="M5 4h14v16H5z"/><path d="M12 4v16M5 12h14"/>',
  branch: '<path d="M4 12h6l9-7M10 12l9 7M14 5h5v5M14 19h5v-5"/>',
  swap: '<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  chat: '<path class="d" d="M5.500 4.500h13a2.500 2.500 0 0 1 2.500 2.500v7a2.500 2.500 0 0 1-2.500 2.500H13L8.500 20v-3.500h-3A2.500 2.500 0 0 1 3 14V7a2.500 2.500 0 0 1 2.500-2.500z"/><path d="M8 10.500h.01M12 10.500h.01M16 10.500h.01"/>',
  bulb: '<path class="d" d="M9 17c0-2-3-3.500-3-7.500a6 6 0 0 1 12 0c0 4-3 5.500-3 7.500z"/><path d="M10 21h4"/>',
  person: '<circle class="d" cx="12" cy="8" r="4"/><path class="d" d="M4.500 20a7.500 7.500 0 0 1 15 0z"/>',
  up: '<path d="M12 19.5v-15M6 10.5l6-6 6 6"/>'
};
export type IconName = keyof typeof PATHS;

export const icon = (name: IconName) => `<svg viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;

const HABIT_ICON: Record<HabitId, IconName> = {
  threat: 'eye', guard: 'shield', forcing: 'bolt', count: 'scale', develop: 'sun', king: 'castle',
  fork: 'fork', pin: 'pin', behind: 'line', air: 'window', trade: 'swap', endgame: 'up', finish: 'flag'
};
export const habitIcon = (id: HabitId | null) => icon(id ? HABIT_ICON[id] : 'star');
