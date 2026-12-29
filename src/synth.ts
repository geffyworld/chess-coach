/* Draws every sound as a wave, so there are no files to load. Nothing here touches the page. */

/** Played by a piece on the board. */
export type BoardSound = 'move' | 'reply' | 'capture' | 'castle' | 'back';
/** Said by the coach. Each has its own little tune. */
export type Cue = 'check' | 'promote' | 'slip' | 'right' | 'wrong' | 'done' | 'win' | 'loss' | 'draw';
export type Sound = BoardSound | Cue;
export type Kit = 'wood' | 'glass' | 'stone';

/** One ringing part of a sound: pitch in Hz, loudness, and how long until it has all but gone, in seconds. */
type Part = [pitch: number, level: number, length: number];
/** Notes of a tune: when, which (as a MIDI number), how loud. */
type Tune = [at: number, note: number, level: number][];

interface Voice {
  /** A piece touching the board: its parts, and how much of the click of the contact comes through. */
  piece: Part[];
  click: { level: number; tone: number; length: number };
  /** Two pieces touching. */
  clack: Part[];
  /** The instrument for the coach's tunes. Pitches are multiples of the note. */
  note: Part[];
  /** Seconds a note takes to speak. */
  attack: number;
  /** How much the room answers. */
  room: number;
  /** Semitones to move every tune by. */
  shift: number;
}

const VOICES: Record<Kit, Voice> = {
  // Weighted wooden pieces with felt under them, and a marimba.
  wood: {
    piece: [[196, 0.55, 0.12], [415, 0.9, 0.1], [742, 0.6, 0.07], [1180, 0.42, 0.045], [1930, 0.24, 0.028], [2870, 0.12, 0.018]],
    click: { level: 0.5, tone: 2600, length: 0.004 },
    clack: [[1240, 0.6, 0.05], [2080, 0.55, 0.035], [3150, 0.3, 0.022]],
    note: [[1, 1, 0.75], [3.93, 0.26, 0.16], [9.2, 0.07, 0.05], [0.5, 0.1, 0.4]],
    attack: 0.003,
    room: 0.16,
    shift: 0
  },
  // Soft rounded taps, and small glass bells.
  glass: {
    piece: [[262, 0.8, 0.11], [524, 0.75, 0.085], [1046, 0.26, 0.05], [1570, 0.1, 0.03]],
    click: { level: 0.14, tone: 1500, length: 0.006 },
    clack: [[1046, 0.5, 0.07], [1568, 0.4, 0.06], [2350, 0.14, 0.04]],
    note: [[1, 1, 1.3], [2.002, 0.3, 0.9], [2.76, 0.16, 0.5], [5.4, 0.07, 0.22]],
    attack: 0.005,
    room: 0.3,
    shift: 5
  },
  // Heavy stone pieces on a thick board, and a piano with felt on its hammers.
  stone: {
    piece: [[148, 0.7, 0.1], [610, 0.45, 0.05], [1390, 0.5, 0.04], [2540, 0.42, 0.03], [3980, 0.26, 0.02], [5600, 0.12, 0.012]],
    click: { level: 0.6, tone: 4800, length: 0.0025 },
    clack: [[2210, 0.6, 0.06], [3620, 0.5, 0.045], [5480, 0.26, 0.03]],
    note: [[1, 1, 1.5], [2.001, 0.42, 0.95], [3.004, 0.2, 0.6], [4.01, 0.09, 0.4], [5.02, 0.04, 0.25]],
    attack: 0.009,
    room: 0.22,
    shift: -5
  }
};

/** Good news climbs, bad news steps down gently, a draw is two equal notes, and only a win gets a long tune. All in one key, so that no two clash. */
const TUNES: Record<Cue, Tune> = {
  check: [[0, 79, 0.75], [0.075, 74, 0.45]],
  promote: [[0, 67, 0.4], [0.06, 72, 0.5], [0.12, 76, 0.6], [0.18, 79, 0.75]],
  slip: [[0, 72, 0.7], [0.17, 67, 0.65]],
  right: [[0, 72, 0.65], [0.09, 79, 0.8]],
  wrong: [[0, 64, 0.65], [0.11, 60, 0.55]],
  done: [[0, 72, 0.6], [0.1, 76, 0.65], [0.2, 79, 0.8]],
  win: [[0, 67, 0.55], [0.12, 72, 0.6], [0.24, 76, 0.7], [0.36, 79, 0.75], [0.56, 72, 0.5], [0.565, 76, 0.55], [0.575, 84, 0.85]],
  loss: [[0, 79, 0.5], [0.2, 76, 0.5], [0.4, 72, 0.6], [0.41, 64, 0.4]],
  draw: [[0, 72, 0.5], [0.01, 67, 0.45], [0.26, 72, 0.5], [0.27, 67, 0.45]]
};

/** How loud each sound is at its loudest moment. The board leads, and the coach speaks a little under it. */
const LEVEL: Record<Sound, number> = {
  move: 0.105, reply: 0.08, capture: 0.13, castle: 0.105, back: 0.05,
  check: 0.075, promote: 0.085, slip: 0.08, right: 0.08, wrong: 0.065, done: 0.085, win: 0.1, loss: 0.07, draw: 0.07
};

/** The same small differences on every device: `take` picks which. */
function chance(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 4294967296) * 2 - 1;
  };
}

/**
 * One sound, as a wave between -1 and 1. No two pieces land quite alike, so ask for a different `take` each time.
 */
export function draw(kit: Kit, sound: Sound, rate: number, take = 0): Float32Array<ArrayBuffer> {
  const voice = VOICES[kit];
  const tune = TUNES[sound as Cue];
  const random = chance(take + 1);
  const last = tune ? tune.at(-1)![0] + Math.max(...voice.note.map(p => p[2])) : 0.3;
  const wave = new Float32Array(Math.ceil((last + 0.15) * rate));

  const ring = (at: number, [pitch, level, length]: Part, attack: number) => {
    if (pitch > rate * 0.45) return;
    const from = Math.round(at * rate);
    const count = Math.min(Math.round((length + attack) * rate), wave.length - from);
    const step = (2 * Math.PI * pitch) / rate;
    for (let i = 0; i < count; i++) {
      const t = i / rate;
      // 6.9 falls by 60 dB over `length`. The last part eases to nothing, so that the end never clicks.
      const fade = Math.exp((-6.9 * t) / length) * Math.min(1, (count - i) / (0.004 * rate));
      wave[from + i] += Math.sin(step * i) * level * fade * (t < attack ? 0.5 - 0.5 * Math.cos((Math.PI * t) / attack) : 1);
    }
  };
  const noise = (at: number, level: number, tone: number, length: number, swell = 0) => {
    const from = Math.round(at * rate);
    const keep = Math.exp((-2 * Math.PI * tone) / rate);
    let [low, lower] = [0, 0];
    for (let i = 0; i < (swell + length * 7) * rate && from + i < wave.length; i++) {
      low = low * keep + random() * (1 - keep);
      lower = lower * 0.97 + low * 0.03;
      const t = i / rate;
      wave[from + i] += (low - lower) * level * (t < swell ? (t / swell) ** 2 : Math.exp((swell - t) / length));
    }
  };
  const land = (at: number, level: number, pitch = 1) => {
    pitch *= 1 + random() * 0.025;
    for (const [p, l, length] of voice.piece) ring(at, [p * pitch * (1 + random() * 0.006), l * level * (1 + random() * 0.15), length], 0.0008);
    noise(at, voice.click.level * level * 2, voice.click.tone, voice.click.length);
  };
  /** A real piece rocks once before it stands still. */
  const settle = (at: number, level: number, pitch = 1) => {
    land(at, level, pitch);
    land(at + 0.034 + random() * 0.005, level * 0.17, pitch * 1.12);
  };

  if (tune)
    for (const [at, note, level] of tune) {
      const pitch = 440 * 2 ** ((note + voice.shift - 69) / 12);
      for (const [times, l, length] of voice.note) ring(at, [pitch * times, l * level, length], voice.attack);
    }
  else if (sound === 'capture') {
    for (const part of voice.clack) ring(0, [part[0] * (1 + random() * 0.02), part[1] * 0.75, part[2]], 0.0006);
    noise(0, voice.click.level, voice.click.tone * 1.3, voice.click.length);
    settle(0.062, 1, 0.94);
  } else if (sound === 'castle') {
    settle(0, 0.85);
    settle(0.125, 1, 0.9);
  } else if (sound === 'back') {
    // Slides home, then stands.
    noise(0, 0.9, 1400, 0.02, 0.1);
    land(0.115, 0.6, 1.08);
  } else settle(0, 1, sound === 'reply' ? 0.92 : 1);

  // A small room: a few early echoes, each duller than the one before.
  const dry = wave.slice();
  [0.013, 0.021, 0.034, 0.047, 0.071].forEach((delay, n) => {
    const shift = Math.round(delay * rate);
    let low = 0;
    for (let i = shift; i < wave.length; i++) {
      low += (dry[i - shift] - low) * 0.35;
      wave[i] += low * voice.room * 0.8 ** n;
    }
  });
  const level = Math.min(LEVEL[sound] / loudness(wave, rate), 0.9 / wave.reduce((most, v) => Math.max(most, Math.abs(v)), 0));
  const tail = Math.round(0.01 * rate);
  for (let i = 0; i < wave.length; i++) wave[i] *= level * Math.min(1, (wave.length - 1 - i) / tail);
  return wave;
}

/** The loudest twentieth of a second, leaving out the deep part that ears and tablet speakers barely pass on. */
function loudness(wave: Float32Array, rate: number): number {
  const block = Math.round(rate / 20);
  const keep = Math.exp((-2 * Math.PI * 300) / rate);
  const sums = new Float64Array(Math.ceil(wave.length / block));
  let low = 0;
  for (let i = 0; i < wave.length; i++) {
    low = low * keep + wave[i] * (1 - keep);
    sums[Math.floor(i / block)] += (wave[i] - low) ** 2;
  }
  return Math.sqrt(Math.max(...sums) / block);
}
