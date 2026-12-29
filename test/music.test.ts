import { describe, expect, it } from 'vitest';
import { compose, RATE, read, TRACKS, TRACK_IDS, type Track } from '../src/music.ts';

/** How strongly one pitch sounds in a stretch of a wave. */
function strength(wave: Float32Array, hz: number): number {
  const turn = 2 * Math.cos((2 * Math.PI * hz) / RATE);
  let [a, b] = [0, 0];
  for (const v of wave) [a, b] = [v + turn * a - b, a];
  return a * a + b * b - turn * a * b;
}
const energy = (wave: Float32Array) => wave.reduce((sum, v) => sum + v * v, 0) / wave.length;

describe('music', () => {
  it('has a default and at least five others', () => expect(TRACK_IDS.length).toBeGreaterThanOrEqual(6));

  it.each(TRACK_IDS)('%s has a chord and full bars for its whole length', id => {
    const track: Track = TRACKS[id];
    for (const chord of track.chords) expect(chord).toMatch(/^([A-G]\d ?)+$/);
    for (const { tune } of track.tunes) {
      const bars = read(tune);
      expect(bars.length).toBe(track.chords.length);
      for (const bar of bars) expect(bar.reduce((sum, n) => sum + n.beats, 0)).toBe(track.beats);
    }
  });

  it.each(TRACK_IDS)('%s is soft, even, in key, and repeats without a seam', id => {
    const sides = compose(id);
    const [left, right] = sides;
    expect(left.length).toBe(right.length);
    expect(left.length / RATE).toBeGreaterThan(85);
    let most = 0;
    let step = 0;
    for (const side of sides)
      for (let i = 1; i < side.length; i++) {
        most = Math.max(most, Math.abs(side[i]));
        step = Math.max(step, Math.abs(side[i] - side[i - 1]));
      }
    expect(most).toBeGreaterThan(0.1);
    expect(most).toBeLessThan(0.75);
    // The jump from the end to the start is no bigger than any other.
    for (const side of sides) expect(Math.abs(side[0] - side.at(-1)!)).toBeLessThan(step);
    // Nothing falls silent, and nothing suddenly shouts.
    const parts = Array.from({ length: Math.floor(left.length / RATE / 5) }, (_, i) => Math.sqrt(energy(left.subarray(i * 5 * RATE, (i + 1) * 5 * RATE))));
    expect(Math.max(...parts) / Math.min(...parts)).toBeLessThan(3);
    // The black keys are only ever an echo of the white ones.
    const middle = left.subarray(0, 40 * RATE);
    const heard = (steps: number[]) => [4, 5].flatMap(octave => steps.map(s => strength(middle, 440 * 2 ** ((s + 12 * (octave + 1) - 69) / 12)))).reduce((a, b) => a + b);
    expect(heard([1, 3, 6, 8, 10])).toBeLessThan(heard([0, 2, 4, 5, 7, 9, 11]) / 50);
  });
});
