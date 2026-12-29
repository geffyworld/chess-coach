import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOOKS, PIECES, PLAIN, THEMES, choose, cleanLook, pieceSrc, type Look } from '../src/look.ts';

const css = readFileSync('src/look.css', 'utf8');

describe('the look', () => {
  it('starts as Daylight, with every choice known', () => {
    expect(cleanLook(undefined)).toEqual(PLAIN);
    for (const [key, id] of Object.entries(PLAIN)) expect(LOOKS[key as keyof Look].map(c => c.id)).toContain(id);
    expect(choose(PLAIN, 'theme', 'daylight')).toEqual(PLAIN);
  });

  it('puts back anything it does not know', () => {
    expect(cleanLook({ theme: 'club', board: 'cheese', pieces: 7 })).toEqual({ ...PLAIN, theme: 'club' });
    expect(cleanLook('dark')).toEqual(PLAIN);
  });

  it('lets a theme bring its own board, pieces and background, and keeps the rest', () => {
    const mine: Look = { ...PLAIN, accent: 'pink', speed: 'slow', frame: 'wide' };
    const club = choose(mine, 'theme', 'club');
    expect(club).toEqual({ ...mine, theme: 'club', accent: 'theme', board: 'walnut', pieces: 'wood', scene: 'table' });
    expect(choose(club, 'board', 'sea')).toEqual({ ...club, board: 'sea' });
    for (const t of THEMES) expect(choose(PLAIN, 'theme', t.id)).toMatchObject({ theme: t.id, board: t.board, pieces: t.pieces, scene: t.scene });
  });

  it('has a picture for every piece, and colours for every choice', () => {
    for (const { id } of PIECES) for (const side of 'wb') for (const type of 'kqrbnp') expect(existsSync(`public/${pieceSrc(side + type, id)}`), `${id} ${side}${type}`).toBe(true);
    for (const [, file] of css.matchAll(/url\('(\/[^']+)'\)/g)) expect(existsSync(`public${file}`), file).toBe(true);
    for (const key of ['theme', 'accent', 'scene', 'board', 'last'] as const)
      for (const { id } of LOOKS[key]) if (!['daylight', 'steel'].includes(id) && !(key === 'accent' && id === 'theme')) expect(css).toContain(`[data-${key}='${id}']`);
  });
});
