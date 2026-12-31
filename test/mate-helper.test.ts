import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nodeEngine } from '../scripts/node-engine.ts';
import { wayOut } from '../src/board-facts.ts';
import { huntMarks } from '../src/board.ts';
import { Game } from '../src/game.ts';
import { store, type Mode } from '../src/store.ts';

const engine = nodeEngine();
/** Two rooks against a bare king: rook b1 to b8 is checkmate. */
const LADDER = '4k3/R7/8/8/8/8/8/1R4K1 w - - 0 1';

describe('where their king can go', () => {
  it.each([
    ['both sides of the back row', LADDER, ['d8', 'f8']],
    ['along the back row, behind its own pawns', '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['f8', 'h8']],
    ['nowhere at all', '6rk/6pp/8/4N3/8/8/8/6K1 w - - 0 1', []],
    ['nowhere, in the middle of the board', '8/ppQ2p2/4k3/2pN2p1/3PP2p/8/PPPBN1P1/2KR3R w - - 1 25', []],
    ['a loose piece it can take', '7k/6Q1/8/8/8/8/8/6K1 w - - 0 1', ['g7']],
    ['the same when you are in check yourself', '4k3/R7/8/8/8/8/6q1/1R4K1 w - - 0 1', ['d8', 'f8']],
    ['the king of the side not to move, as Black', '1r4k1/8/8/8/8/8/r7/4K3 b - - 0 1', ['d1', 'f1']]
  ])('%s', (_name, fen, squares) => expect(wayOut(fen).sort()).toEqual(squares));
});

describe('how the squares are drawn', () => {
  it('joins squares that touch, and turns round for Black', () => {
    const hunt = { king: 'e8', out: ['d8', 'e7'] };
    expect(Object.fromEntries(huntMarks(hunt, 'w'))).toEqual({ e8: 'hunted join-l join-b', d8: 'way-out join-r', e7: 'way-out join-t' });
    expect(Object.fromEntries(huntMarks(hunt, 'b'))).toEqual({ e8: 'hunted join-r join-t', d8: 'way-out join-l', e7: 'way-out join-b' });
  });
  it('colours the king when it is trapped', () => expect(huntMarks({ king: 'e6', out: [] }, 'w').get('e6')).toBe('hunted trapped'));
});

describe('the checkmate helper', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  const mateIn = async (start: string, mode: Mode) => {
    const game = new Game(engine, { me: 'w', level: 0, mode, moves: [], notes: [], start, practice: true } as never, () => undefined, () => undefined);
    game.start();
    // Searches run in order, so the game's own study is done once this one is.
    await engine.search(start, { depth: 1 });
    await new Promise(resolve => setTimeout(resolve));
    game.stop();
    expect(game.saved.mates?.[0] ?? null).toBe(game.mateIn);
    return game.mateIn;
  };

  it('speaks up when checkmate is there, with help on', async () => {
    expect(await mateIn(LADDER, 'guide')).toBe(1);
    expect(await mateIn(LADDER, 'think')).toBe(1);
  });
  it('says nothing on your own', async () => expect(await mateIn(LADDER, 'own')).toBeNull());
  it('says nothing when it is off', async () => {
    store.saveSettings({ ...store.settings(), mates: false });
    expect(await mateIn(LADDER, 'guide')).toBeNull();
  });
  it('says nothing when checkmate is far away', async () => expect(await mateIn('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'guide')).toBeNull());
  it('is on for someone who saved settings before it existed', () => {
    localStorage.setItem('chess-coach.settings', JSON.stringify({ name: 'x' }));
    expect(store.settings().mates).toBe(true);
  });
});
