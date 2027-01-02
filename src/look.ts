/* How the app looks. The colours are in look.css; this file names the choices and switches between them. */

interface Choice {
  id: string;
  name: string;
}
export interface Theme extends Choice {
  dark?: boolean;
  /** What picking the theme puts on the table. Each can be changed afterwards. */
  board: string;
  pieces: string;
  scene: string;
}

export const THEMES: Theme[] = [
  { id: 'daylight', name: 'Daylight', board: 'steel', pieces: 'classic', scene: 'plain' },
  { id: 'midnight', name: 'Midnight', dark: true, board: 'slate', pieces: 'porcelain', scene: 'stars' },
  { id: 'club', name: 'Club room', dark: true, board: 'walnut', pieces: 'wood', scene: 'table' },
  { id: 'final', name: 'Grand final', dark: true, board: 'onyx', pieces: 'metal', scene: 'rays' },
  { id: 'meadow', name: 'Meadow', board: 'green', pieces: 'bold', scene: 'hills' },
  { id: 'coast', name: 'Coast', board: 'sea', pieces: 'bold', scene: 'waves' },
  { id: 'palace', name: 'Palace', board: 'marble', pieces: 'marble', scene: 'contours' },
  { id: 'library', name: 'Library', dark: true, board: 'cherry', pieces: 'ivory', scene: 'table' },
  { id: 'blossom', name: 'Blossom', board: 'rose', pieces: 'porcelain', scene: 'dots' },
  { id: 'sunset', name: 'Sunset', board: 'sand', pieces: 'candy', scene: 'hills' },
  { id: 'arcade', name: 'Arcade', dark: true, board: 'night', pieces: 'neon', scene: 'checks' },
  { id: 'clear', name: 'High contrast', board: 'grey', pieces: 'classic', scene: 'plain' }
];
export const ACCENTS: Choice[] = [
  { id: 'theme', name: 'Theme' },
  { id: 'blue', name: 'Blue' },
  { id: 'teal', name: 'Teal' },
  { id: 'green', name: 'Green' },
  { id: 'gold', name: 'Gold' },
  { id: 'orange', name: 'Orange' },
  { id: 'pink', name: 'Pink' },
  { id: 'violet', name: 'Violet' }
];
export const SCENES: Choice[] = [
  { id: 'plain', name: 'Plain' },
  { id: 'glow', name: 'Glow' },
  { id: 'pieces', name: 'Pieces' },
  { id: 'checks', name: 'Checks' },
  { id: 'table', name: 'Tabletop' },
  { id: 'hills', name: 'Hills' },
  { id: 'waves', name: 'Waves' },
  { id: 'contours', name: 'Contours' },
  { id: 'stars', name: 'Stars' },
  { id: 'rays', name: 'Rays' },
  { id: 'dots', name: 'Dots' },
  { id: 'stripes', name: 'Stripes' }
];
export const BOARDS: Choice[] = [
  { id: 'steel', name: 'Steel blue' },
  { id: 'walnut', name: 'Walnut' },
  { id: 'cherry', name: 'Cherry' },
  { id: 'driftwood', name: 'Driftwood' },
  { id: 'marble', name: 'Marble' },
  { id: 'onyx', name: 'Onyx' },
  { id: 'slate', name: 'Slate' },
  { id: 'felt', name: 'Felt' },
  { id: 'green', name: 'Tournament' },
  { id: 'sea', name: 'Sea' },
  { id: 'sand', name: 'Sand' },
  { id: 'rose', name: 'Rose' },
  { id: 'lilac', name: 'Lilac' },
  { id: 'grey', name: 'Newsprint' },
  { id: 'night', name: 'Night' }
];
export const PIECES: Choice[] = [
  { id: 'classic', name: 'Classic' },
  { id: 'wood', name: 'Wood' },
  { id: 'marble', name: 'Marble' },
  { id: 'metal', name: 'Gold and steel' },
  { id: 'ivory', name: 'Ivory and red' },
  { id: 'porcelain', name: 'Porcelain' },
  { id: 'bold', name: 'Bold' },
  { id: 'candy', name: 'Candy' },
  { id: 'neon', name: 'Neon' }
];
export const FRAMES: Choice[] = [
  { id: 'none', name: 'None' },
  { id: 'thin', name: 'Thin' },
  { id: 'wide', name: 'Wide' }
];
export const LASTS: Choice[] = [
  { id: 'yellow', name: 'Yellow' },
  { id: 'blue', name: 'Blue' },
  { id: 'green', name: 'Green' },
  { id: 'orange', name: 'Orange' },
  { id: 'pink', name: 'Pink' },
  { id: 'none', name: 'Off' }
];
/** How long a piece takes to reach its square, in milliseconds. */
export const SPEEDS: (Choice & { time: number })[] = [
  { id: 'none', name: 'Instant', time: 0 },
  { id: 'quick', name: 'Quick', time: 120 },
  { id: 'normal', name: 'Normal', time: 220 },
  { id: 'slow', name: 'Slow', time: 480 }
];
const SWITCH: Choice[] = [
  { id: 'on', name: 'On' },
  { id: 'off', name: 'Off' }
];

/** Every choice there is. The first theme is today's look, and the rest default to it. */
export const LOOKS = { theme: THEMES, accent: ACCENTS, scene: SCENES, board: BOARDS, pieces: PIECES, frame: FRAMES, last: LASTS, coords: SWITCH, dots: SWITCH, speed: SPEEDS };
export type Look = Record<keyof typeof LOOKS, string>;
export const PLAIN: Look = { theme: 'daylight', accent: 'theme', scene: 'plain', board: 'steel', pieces: 'classic', frame: 'none', last: 'yellow', coords: 'on', dots: 'on', speed: 'normal' };

/** A saved look with anything unknown put back to the usual one. */
export function cleanLook(saved: unknown): Look {
  const from = (saved && typeof saved === 'object' ? saved : {}) as Partial<Look>;
  return Object.fromEntries(Object.entries(LOOKS).map(([key, choices]) => [key, choices.some(c => c.id === from[key as keyof Look]) ? from[key as keyof Look] : PLAIN[key as keyof Look]])) as Look;
}

/** The look after one choice. A theme brings its own board, pieces, background and colour. */
export function choose(look: Look, key: keyof Look, id: string): Look {
  const theme = key === 'theme' && THEMES.find(t => t.id === id);
  return cleanLook({ ...look, [key]: id, ...(theme && { accent: 'theme', board: theme.board, pieces: theme.pieces, scene: theme.scene }) });
}

let current = PLAIN;

/** The picture of a piece, such as "wn" for the white knight. */
export const pieceSrc = (piece: string, set = current.pieces) => (set === 'classic' ? `pieces/${piece}.svg` : `pieces/${set}/${piece}.webp`);
export const moveTime = () => SPEEDS.find(s => s.id === current.speed)!.time;

const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

/** Puts a look on the page. */
export function applyLook(look: Look): void {
  current = look;
  const root = document.documentElement;
  const { pieces: _, speed: __, ...shown } = look;
  const marks: Record<string, string> = { ...shown, tone: THEMES.find(t => t.id === look.theme)!.dark ? 'dark' : 'light' };
  for (const [key, value] of Object.entries(marks)) root.dataset[key] = value;
  try {
    // index.html puts these back before the first paint, so that a dark theme never flashes white.
    localStorage.setItem('chess-coach.paint', JSON.stringify(marks));
  } catch {
    // The app still works without it.
  }
  let style = document.querySelector<HTMLStyleElement>('#pieces');
  if (!style) {
    style = document.createElement('style');
    style.id = 'pieces';
    document.head.append(style);
  }
  const all = (['white', 'black'] as const).flatMap(side => Object.entries(NAMES).map(([key, name]) => ({ side, name, src: new URL(pieceSrc(side[0] + key), document.baseURI).href })));
  style.textContent = all.map(p => `.cg-wrap piece.${p.name}.${p.side}{background-image:url("${p.src}")}`).join('');
  // Pieces that aren't on the board yet, such as the ones a pawn may become, are ready too.
  for (const p of all) new Image().src = p.src;
  const logo = document.querySelector<HTMLImageElement>('nav[aria-label="Main"] > img');
  if (logo) logo.src = pieceSrc('wn');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--page').trim());
}
