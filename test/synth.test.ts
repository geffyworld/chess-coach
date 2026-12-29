import { describe, expect, it } from 'vitest';
import { draw, type Sound } from '../src/synth.ts';

const SOUNDS: Sound[] = ['move', 'reply', 'capture', 'castle', 'back', 'check', 'promote', 'slip', 'right', 'wrong', 'done', 'win', 'loss', 'draw'];

describe('sounds', () => {
  it.each(SOUNDS)('%s is audible, never distorts, and ends in silence', sound => {
    for (const rate of [44100, 48000])
      for (const take of [0, 1, 2, 3]) {
        const wave = draw('wood', sound, rate, take);
        const peak = Math.max(...wave.map(Math.abs));
        expect(peak).toBeGreaterThan(0.05);
        expect(peak).toBeLessThanOrEqual(0.901);
        expect(Math.abs(wave.at(-1)!)).toBeLessThan(0.001);
        expect(wave.length / rate).toBeLessThan(2.5);
      }
  });
  it('draws the same take the same way, and another take differently', () => {
    expect(draw('wood', 'move', 48000, 1)).toEqual(draw('wood', 'move', 48000, 1));
    expect(draw('wood', 'move', 48000, 1)).not.toEqual(draw('wood', 'move', 48000, 2));
  });
});
