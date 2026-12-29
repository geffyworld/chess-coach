import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nodeEngine } from '../scripts/node-engine.ts';
import { Tryout, type From } from '../src/tryout.ts';

const engine = nodeEngine();
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const from: From = { fen: START, me: 'w', under: '' };
const until = (ready: () => boolean) => vi.waitFor(() => expect(ready()).toBe(true), { timeout: 20000, interval: 20 });

beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false })));

describe('trying out moves', () => {
  it('judges your move, then answers it', async () => {
    const t = new Tryout(engine, from, () => undefined);
    t.play('e2e4');
    expect(t.board().open).toBe(false);
    await until(() => t.tried.length === 2);
    expect(t.tried[0].advice?.grade).toMatch(/best|good/);
    expect(t.at).toBe(2);
    expect(t.board().open).toBe(true);
    t.takeBack();
    expect([t.tried.length, t.board().fen]).toEqual([0, START]);
  });

  it('drops an answer to a move that is gone', async () => {
    const t = new Tryout(engine, from, () => undefined);
    t.play('e2e4');
    await until(() => !!t.tried[0].advice);
    t.afresh();
    t.play('d2d4');
    await until(() => t.tried.length === 2);
    await new Promise(resolve => setTimeout(resolve, 1500));
    expect(t.moves).toHaveLength(2);
    expect(t.moves[0]).toBe('d2d4');
  });

  it('lets you move for both sides, and branch from an earlier move', async () => {
    const t = new Tryout(engine, from, () => undefined);
    t.switch();
    for (const uci of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) t.play(uci);
    expect(t.card()).toContain('Checkmate. They win.');
    expect(t.board().open).toBe(false);
    t.look(3);
    t.play('b8c6');
    expect(t.moves).toEqual(['f2f3', 'e7e5', 'g2g4', 'b8c6']);
    t.takeBack();
    expect(t.moves).toHaveLength(3);
    // With Stockfish answering again, it is their turn.
    t.switch();
    await until(() => t.tried.length === 4);
    expect(t.moves[3]).toBe('d8h4');
    expect(t.failed).toBe(false);
  });

  it('keeps the better move to itself while you are looking for it', async () => {
    const t = new Tryout(engine, { ...from, open: true }, () => undefined);
    t.play('g2g4');
    await until(() => !!t.tried[0].advice);
    expect(t.card()).not.toContain('class="better"');
  });
});
