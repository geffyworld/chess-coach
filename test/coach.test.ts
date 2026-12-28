import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { nodeEngine } from '../scripts/node-engine.ts';
import { captureGain, gainOf, moveFrom, say } from '../src/board-facts.ts';
import { hint, judge, study } from '../src/coach.ts';
import { parseInfo, winChance } from '../src/engine.ts';
import { LEVELS, pickMove } from '../src/opponent.ts';

const engine = nodeEngine();
const after = (sans: string) => {
  const chess = new Chess();
  for (const san of sans.split(' ').filter(Boolean)) chess.move(san);
  return chess.fen();
};
const coach = async (sans: string, uci: string) => {
  const fen = after(sans);
  return judge(engine, fen, await study(engine, fen), uci);
};

describe('board facts', () => {
  it('counts captures on one square', () => {
    const chess = new Chess(after('e4 e5 Nf3 Nc6'));
    expect(gainOf(chess, moveFrom(chess.fen(), 'f3e5'))).toBe(-2);
    expect(captureGain(chess, 'e5')).toBe(0);
    expect(captureGain(new Chess(after('e4 e5 Nf3 Nf6')), 'e5')).toBe(1);
  });
  it('says moves in plain English', () => {
    expect(say(moveFrom(after('e4 e5 Qh5 Nc6 Bc4 Nf6'), 'h5f7'))).toBe('queen takes f7, checkmate');
    const knights = after('d4 d5 Nf3 e6 e3 c5');
    expect(say(moveFrom(knights, 'b1d2'))).toBe('knight on b1 to d2');
    expect(say(moveFrom(knights, 'f3e5'))).toBe('knight to e5');
  });
});

describe('engine lines', () => {
  it('reads scores and skips bounds', () => {
    expect(parseInfo('info depth 9 multipv 2 score cp -31 nodes 5 pv e7e5 g1f3')).toEqual({
      index: 2,
      line: { pv: ['e7e5', 'g1f3'], cp: -31, mate: null }
    });
    expect(parseInfo('info depth 9 score cp 12 lowerbound nodes 5 pv e2e4')).toBeNull();
    expect(winChance({ cp: 0, mate: null })).toBe(50);
  });
  it('keeps the easiest opponent from choosing its very worst moves', () => {
    const lines = [0, -100, -2000].map((cp, i) => ({ pv: [`m${i}`], cp, mate: null }));
    for (let r = 0; r < 1; r += 0.05) expect(pickMove(lines, LEVELS[1], () => r)).not.toBe('m2');
  });
});

describe('coach', () => {
  it('warns about a checkmate threat', async () => {
    const advice = await coach('e4 e5 Qh5 Nc6 Bc4', 'g8f6');
    expect(advice).toMatchObject({ grade: 'bad', habit: 'threat', reply: 'h5f7' });
    expect(advice.why).toContain('checkmate');
  });
  it('sees that threat before the move', async () => {
    const fen = after('e4 e5 Qh5 Nc6 Bc4');
    const help = await hint(engine, fen, await study(engine, fen));
    expect(help.threat).toBe('They threaten checkmate with queen takes f7.');
  });
  it('praises stopping it', async () => {
    expect(await coach('e4 e5 Qh5 Nc6 Bc4', 'g7g6')).toMatchObject({ grade: 'best', habit: 'threat', better: null });
  });
  it('explains a bad trade', async () => {
    expect(await coach('e4 e5 Nf3 Nc6', 'f3e5')).toMatchObject({ grade: 'bad', habit: 'count', reply: 'c6e5' });
  });
  it('explains a loose piece', async () => {
    const advice = await coach('e4 e5', 'd1g4');
    expect(advice.habit).not.toBe('count');
    expect(await coach('e4 e5 Nf3 d6', 'f3g5')).toMatchObject({ grade: 'bad', habit: 'guard' });
  });
  it('points out a missed checkmate', async () => {
    expect(await coach('e4 e5 Qh5 Nc6 Bc4 Nf6', 'b1c3')).toMatchObject({ habit: 'forcing', betterMove: 'h5f7' });
  });
  it('praises a new piece', async () => {
    expect(await coach('e4 e5', 'g1f3')).toMatchObject({ grade: 'best', habit: 'develop' });
  });
});
