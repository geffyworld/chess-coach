/* The five opponents. Flat robot heads on one 64 by 64 grid: a coloured disc, a white head and a dark screen with two lights. Each has its own outline. */
import { LEVELS } from './opponent.ts';

const INK = '#14233b';

interface Face {
  disc: string;
  /** The head and what sits on it. */
  head: string;
  screen: string;
  /** How far down the two lights sit. */
  lights: number;
  /** Moves the drawing down, so that head and hat together sit in the middle of the disc. */
  drop: number;
}

const FACES: Record<string, Face> = {
  // A ball with one aerial.
  pip: {
    disc: '#ffd257',
    head: `<path d="M30.5 12h3v7h-3z" fill="${INK}"/><circle cx="32" cy="11" r="3.5" fill="${INK}"/><circle cx="32" cy="34" r="17" fill="#fff"/>`,
    screen: '<rect x="19" y="26" width="26" height="16" rx="8"/>',
    lights: 34,
    drop: 2
  },
  // A soft box with two aerials.
  nell: {
    disc: '#f3b9a6',
    head: `<path d="M23 20l-5-8M41 20l5-8" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><rect x="14" y="19" width="36" height="30" rx="11" fill="#fff"/>`,
    screen: '<rect x="19" y="26" width="26" height="16" rx="6"/>',
    lights: 34,
    drop: 1
  },
  // A dome with a block at each side.
  maya: {
    disc: '#a9d6c1',
    head: `<path d="M9 28h6v12H9zM49 28h6v12h-6z" fill="${INK}"/><path d="M32 14c12 0 18 8 18 18v12a5 5 0 0 1-5 5H19a5 5 0 0 1-5-5V32c0-10 6-18 18-18z" fill="#fff"/>`,
    screen: '<rect x="19" y="26" width="26" height="16" rx="8"/>',
    lights: 34,
    drop: 0.5
  },
  // Eight sides and a flat cap.
  omar: {
    disc: '#9db9f5',
    head: `<path d="M24 12h16v7H24z" fill="${INK}"/><path d="M22 17h20l10 10v13l-10 10H22L12 40V27z" fill="#fff"/>`,
    screen: '<rect x="18" y="26" width="28" height="16" rx="3"/>',
    lights: 34,
    drop: 1
  },
  // A shield with a crown.
  vera: {
    disc: '#d9c8ec',
    head: `<path d="M16 22V10l8 7 8-9 8 9 8-7v12z" fill="${INK}"/><path d="M14 20h36v17L40 51H24L14 37z" fill="#fff"/>`,
    screen: '<path d="M19 26h26v9l-5 7H24l-5-7z"/>',
    lights: 33,
    drop: 2
  }
};

/** A round picture. The name beside it says who it is. The outline that icons get is turned off, or it would cut into the disc's edge. */
export function face(level: number): string {
  const { disc, head, screen, lights, drop } = FACES[LEVELS[level].id];
  const light = (x: number) => `<rect x="${x}" y="${lights - 3.5}" width="5" height="7" rx="2.5" fill="${disc}"/>`;
  return `<svg class="face" viewBox="0 0 64 64" aria-hidden="true"><g stroke="none"><rect width="64" height="64" fill="${disc}"/><g transform="translate(0 ${drop})">${head}<g fill="${INK}">${screen}</g>${light(23.5)}${light(35.5)}</g></g></svg>`;
}
