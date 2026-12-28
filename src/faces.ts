/* The five opponents. Flat drawings on one 64 by 64 grid: a coloured disc, one line weight, and a different outline for each. */
import { LEVELS } from './opponent.ts';

const INK = '#14233b';
const eyes = (y: number, gap = 7) => `<g fill="${INK}"><circle cx="${32 - gap}" cy="${y}" r="1.9"/><circle cx="${32 + gap}" cy="${y}" r="1.9"/></g>`;
const line = (d: string) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
const body = (color: string) => `<path d="M10 66c0-12 9-18 22-18s22 6 22 18z" fill="${color}"/>`;
const neck = (skin: string) => `<path d="M26 40h12v9a6 6 0 0 1-12 0z" fill="${skin}"/>`;

interface Face {
  disc: string;
  art: string;
}

const FACES: Record<string, Face> = {
  // Round face, a tuft and a big grin.
  pip: {
    disc: '#ffd257',
    art: `${body('#2456e6')}${neck('#f0b48c')}<path d="M27 17c-3-6 0-10 5-11-1 3 0 4 2 5 2-2 5-2 7-1-3 1-4 4-4 7z" fill="#a34a1f"/><ellipse cx="32" cy="31" rx="15" ry="14.5" fill="#f6c39d"/><path d="M17 30c0-11 6-16 15-16s15 5 15 16c-3-7-8-9-15-9s-12 2-15 9z" fill="#a34a1f"/>${eyes(32)}${line('M26 38c3 4 9 4 12 0')}`
  },
  // Two buns and a fringe.
  nell: {
    disc: '#f3b9a6',
    art: `${body('#1d7a55')}${neck('#8f5638')}<circle cx="17" cy="16" r="7.5" fill="#2b1c1a"/><circle cx="47" cy="16" r="7.5" fill="#2b1c1a"/><ellipse cx="32" cy="29" rx="16" ry="15" fill="#2b1c1a"/><ellipse cx="32" cy="32" rx="13.5" ry="13" fill="#a86a47"/><path d="M18 30c1-9 7-13 14-13s13 4 14 13c-6-1-10-3-14-7-4 4-8 6-14 7z" fill="#2b1c1a"/>${eyes(34, 6)}${line('M28 40c2 2 6 2 8 0')}`
  },
  // A long bob and round glasses.
  maya: {
    disc: '#a9d6c1',
    art: `<path d="M14 48V28c0-12 8-18 18-18s18 6 18 18v20c-4 3-32 3-36 0z" fill="#3a2a4d"/>${body('#c9401b')}${neck('#d99a6c')}<ellipse cx="32" cy="31" rx="13" ry="14" fill="#e9b084"/><path d="M18 29c0-10 6-14 14-14s14 4 14 14c-7 0-13-3-16-7-2 4-6 7-12 7z" fill="#3a2a4d"/>${eyes(33, 6.5)}<g fill="none" stroke="${INK}" stroke-width="2.2"><circle cx="25.5" cy="33" r="5"/><circle cx="38.5" cy="33" r="5"/><path d="M30.5 33h3"/></g>${line('M29 41c2 1.5 4 1.5 6 0')}`
  },
  // A full beard and a flat cap.
  omar: {
    disc: '#9db9f5',
    art: `${body('#a56200')}<path d="M17 27h30v8c0 10-6 17-15 17s-15-7-15-17z" fill="#3b2a22"/><path d="M19 24h26v9c0 5-3 7-6 7-3 0-4-2-7-2s-4 2-7 2c-3 0-6-2-6-7z" fill="#c98a5e"/><path d="M14 24c0-10 8-15 18-15s18 5 18 14c0 2-2 3-4 2-9-3-20-3-30 1-1 0-2-1-2-2z" fill="${INK}"/><path d="M12 25c6-5 26-7 39-2 2 1 1 4-1 4-12-3-25-2-35 1-3 1-5-1-3-3z" fill="#2c4263"/>${eyes(30)}${line('M28 43c2 2 6 2 8 0').replace(INK, '#f6e3d2')}`
  },
  // Silver hair swept up, pearl earrings and one raised eyebrow.
  vera: {
    disc: '#d9c8ec',
    art: `${body(INK)}${neck('#e2b190')}<path d="M13 27C10 13 20 5 32 6c13-1 22 8 19 21-1 6-4 9-6 10H19c-3-1-5-4-6-10z" fill="#8fa0b5"/><path d="M19 28c0-6 6-10 13-10s13 4 13 10c0 11-6 18-13 18S19 39 19 28z" fill="#f2c9ab"/><path d="M18 29c0-9 9-6 14-12 3 6 14 4 14 12 3-10-3-17-14-17S15 19 18 29z" fill="#b9c5d3"/>${eyes(32, 6)}${line('M22.5 27.500c2-1 4-1 5.5 0M36 26c2-2 4-2 5.5-.5')}${line('M28 39.500c3 1.5 6 1 8-1')}<circle cx="18" cy="38" r="2.4" fill="#fff"/><circle cx="46" cy="38" r="2.4" fill="#fff"/>`
  }
};

/** A round portrait. The name beside it says who it is. */
export function face(level: number): string {
  const { disc, art } = FACES[LEVELS[level].id];
  return `<svg class="face" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="${disc}" stroke="none"/>${art}</svg>`;
}
