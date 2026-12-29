/* Composes and draws the background music as waves, so there are no files to load. Nothing here touches the page: src/music-worker.ts runs it. */

/** Soft music has nothing to say above 12 kHz, and a low rate keeps two minutes of it small. */
export const RATE = 24000;

type Stereo = [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];

/** One ringing part of a note: multiple of the pitch, loudness, and seconds until it has all but gone. */
type Part = [times: number, level: number, length: number];
interface Voice {
  parts: (pitch: number) => Part[];
  /** Seconds a note takes to speak. */
  attack: number;
  /** The soft knock of a hammer or a finger. */
  knock?: number;
  /** How far one of two strings is from the other, as a share of the pitch. */
  detune?: number;
}

const series = (count: number, part: (n: number) => Part) => Array.from({ length: count }, (_, i) => part(i + 1));

/** Struck and plucked instruments. Low notes ring longer than high ones, and high parts of a note fade first. */
const VOICES = {
  /** An upright piano with felt between hammer and string. */
  piano: {
    parts: f => series(9, n => [n * Math.sqrt(1 + 0.0004 * n * n), Math.exp(-0.62 * (n - 1) * (f / 330) ** 0.35) / n ** 0.4, (7 * (262 / f) ** 0.5) / (1 + 0.45 * (n - 1))]),
    attack: 0.009, knock: 0.05, detune: 0.0007
  },
  /** Nylon strings, plucked over the sound hole. */
  guitar: {
    parts: f => series(12, n => [n * Math.sqrt(1 + 0.00008 * n * n), Math.abs(Math.sin(n * Math.PI * 0.27)) / n ** 1.25, (4.2 * (196 / f) ** 0.45) / (1 + 0.3 * (n - 1))]),
    attack: 0.003, knock: 0.06, detune: 0.0003
  },
  harp: {
    parts: f => series(7, n => [n, Math.abs(Math.sin(n * Math.PI * 0.42)) / n ** 1.7, (4.5 * (262 / f) ** 0.5) / (1 + 0.5 * (n - 1))]),
    attack: 0.004, knock: 0.02, detune: 0.0005
  },
  /** An electric piano: a tine that chimes for a moment over a round tone. */
  keys: {
    parts: f => [[1, 1, 3.6 * (262 / f) ** 0.4], [2, 0.22, 2], [3, 0.12, 1.1], [4, 0.04, 0.7], [6.9, 0.035, 0.25]],
    attack: 0.006, knock: 0.015, detune: 0.0009
  },
  kalimba: { parts: f => [[1, 1, 1.9 * (440 / f) ** 0.4], [2.01, 0.12, 0.7], [5.4, 0.07, 0.16]], attack: 0.003, knock: 0.03 },
  box: { parts: f => [[1, 1, 2.6 * (880 / f) ** 0.4], [2.005, 0.16, 1.4], [3.9, 0.06, 0.5]], attack: 0.004, knock: 0.01, detune: 0.0008 },
  bell: { parts: () => [[1, 1, 5.5], [2.002, 0.3, 3.2], [2.99, 0.12, 1.8], [4.2, 0.05, 0.9]], attack: 0.02, detune: 0.0012 },
  /** A double bass, played with a finger. */
  bass: { parts: () => [[1, 1, 1.5], [2, 0.55, 1.1], [3, 0.3, 0.7], [4, 0.14, 0.45], [5, 0.06, 0.3]], attack: 0.012, knock: 0.05 }
} satisfies Record<string, Voice>;
type VoiceName = keyof typeof VOICES;

/** Loudness of each harmonic of the held sounds. */
const HELD = { pad: [1, 0.42, 0.2, 0.09, 0.04], strings: [1, 0.6, 0.42, 0.27, 0.17, 0.1, 0.06] };

interface Layer {
  level: number;
  /** Where it sits, from -1 (left) to 1. */
  pan?: number;
  /** How much of it the room answers. */
  room?: number;
}
interface Tune extends Layer {
  voice: VoiceName;
  /** Notes such as `E5/2`: pitch and beats. `-` rests, `|` ends a bar. */
  tune: string;
  /** Beats a note rings on after the next one starts. */
  ring?: number;
}
interface Picking extends Layer {
  voice: VoiceName;
  /** Which note of the chord to play on each step of the bar, `-` for none, and `+` joins notes played together. */
  steps: string;
}

export interface Track {
  name: string;
  /** Beats a minute, and beats in a bar. */
  pace: number;
  beats: number;
  /** How late the second half of a beat comes, as a share of the beat. */
  swing?: number;
  /** One chord for each bar, lowest note first. */
  chords: string[];
  tunes: Tune[];
  picking: Picking[];
  held?: Layer & { sound: keyof typeof HELD; /** Bars before a chord changes. */ bars?: number };
  brushes?: number;
  rain?: number;
}

const CHORDS = {
  C: 'C3 G3 D4 E4 G4', 'C/E': 'E3 G3 C4 E4 G4', CM: 'C3 G3 B3 D4 E4', Dm: 'D3 A3 C4 F4 A4', Em: 'E3 B3 D4 G4 B4', F: 'F2 C3 A3 E4 G4', F6: 'F2 C3 A3 C4 F4',
  G: 'G2 D3 B3 D4 G4', Gs: 'G2 D3 C4 D4 G4', 'G/B': 'B2 G3 B3 D4 G4', Am: 'A2 E3 C4 E4 G4',
  // As a guitar holds them.
  gAm: 'A2 E3 A3 C4 E4', gF: 'F2 C3 A3 C4 E4', gC: 'C3 G3 C4 E4 G4', gG: 'G2 D3 G3 B3 D4', gEm: 'E2 B2 G3 B3 E4', gDm: 'D3 A3 D4 F4 A4',
  // Late at night: the bass, its fifth, then the hand of the piano.
  jDm: 'D2 A2 F3 A3 C4 E4', jG: 'G2 D3 F3 A3 B3 E4', jC: 'C2 G2 E3 G3 B3 D4', jAm: 'A2 E2 G3 B3 C4 E4', jF: 'F2 C2 E3 G3 A3 C4', jEm: 'E2 B2 E3 G3 B3 D4',
  // High and light.
  hC: 'C4 G4 C5 E5', hEm: 'E4 G4 B4 E5', hF: 'F4 A4 C5 F5', hDm: 'D4 A4 D5 F5', hG: 'G4 B4 D5 G5', hAm: 'A4 C5 E5 A5'
};
const bars = (list: string) => list.split(' ').map(name => CHORDS[name as keyof typeof CHORDS] ?? name);
const REST = (count: number, beats = 4) => Array(count).fill(`-/${beats}`).join(' | ');
const join = (...parts: string[]) => parts.join(' | ');

/* Every track uses only the white keys, like the coach's little tunes, so the two never clash. */
export const TRACKS = {
  morning: {
    name: 'Quiet morning', pace: 63, beats: 4,
    chords: bars('C Em F C/E Am F Dm Gs C Em F C/E Am F G C Am Em F C Dm Em F Gs C Em F C/E Am F G C'),
    tunes: [{
      voice: 'piano', level: 0.62, pan: 0.12, room: 0.5, ring: 2,
      tune: join(
        '- G4 C5 D5 | E5/3 D5 | C5/2 A4/2 | G4/4 | - C5 D5 E5 | G5/2 E5/2 | D5/2 F5 E5 | D5/4',
        '- G4 C5 D5 | E5/3 G5 | A5/2 G5 E5 | G5/4 | - E5 D5 C5 | A4/2 C5/2 | D5/2 C5 B4 | C5/4',
        'A5/2 G5 E5 | G5/2 D5/2 | C5 E5 A5 G5 | E5/4 | F5/2 E5 D5 | G5/2 E5/2 | A5/2 G5 F5 | D5/4',
        '- G4 C5 D5 | E5/4 | C5/2 A4/2 | G4/4 | -/2 D5 E5 | C5/2 A4/2 | G4/2 B4/2 | C5/4'
      )
    }],
    picking: [{ voice: 'piano', level: 0.3, pan: -0.15, room: 0.4, steps: '0 1 2 3 2 1 2 1' }],
    held: { sound: 'pad', level: 0.1, room: 0.5 }
  },
  fireside: {
    name: 'Fireside guitar', pace: 78, beats: 4,
    chords: bars('gAm gF gC gG gAm gF gC gG gAm gF gC gG gAm gF gC gG gF gG gEm gAm gF gC gG gAm gAm gF gC gG gAm gF gG gAm'),
    tunes: [{
      voice: 'guitar', level: 0.55, pan: 0.25, room: 0.4, ring: 1,
      tune: join(
        REST(2), '-/2 E5 D5 | B4/4 | C5/2 D5 E5 | F5/2 E5 C5 | D5/2 E5 C5 | B4/2 D5/2',
        '- E5 D5 C5 | A4/4 | - G4 C5 E5 | D5/4 | - E5 D5 C5 | F5/2 C5/2 | E5/2 D5 C5 | D5/4',
        'A5/2 G5 F5 | G5/2 D5/2 | E5/2 G5 E5 | C5/4 | A4 C5 F5 E5 | E5/2 G5/2 | D5/2 C5 B4 | A4/4',
        'E5/2 - C5 | A4/2 C5/2 | G4/2 E5 D5 | B4/4 | C5/2 E5/2 | A4/2 C5/2 | B4/2 G4/2 | A4/4'
      )
    }],
    picking: [{ voice: 'guitar', level: 0.4, pan: -0.25, room: 0.3, steps: '0 2 3 1 4 1 3 2' }],
    held: { sound: 'strings', level: 0.045, room: 0.7 }
  },
  cafe: {
    name: 'Late café', pace: 72, beats: 4, swing: 0.14,
    chords: bars('jDm jG jC jAm jDm jG jC jC jDm jG jC jAm jDm jG jC jAm jF jEm jDm jG jF jEm jDm jG jDm jG jC jAm jDm jG jC jC'),
    tunes: [{
      voice: 'keys', level: 0.4, pan: 0.2, room: 0.45, ring: 1,
      tune: join(
        '-/2 E5 D5 | B4/3 - | - G4 B4 D5 | C5/2 B4 A4 | -/2 E5/.5 F5/.5 A5 | E5/2 D5 B4 | G4/4 | -/4',
        '-/4 | -/2 B4/.5 D5/.5 E5 | D5/4 | -/4 | - A4 C5/.5 D5/.5 F5 | E5/3 - | B4/2 G4/2 | -/4',
        '- A4 C5 E5 | G5/3 E5 | F5/2 E5 C5 | D5/4 | - A4 C5 E5 | D5/2 B4/2 | C5/2 A4/2 | B4/4',
        '-/2 E5 D5 | B4/3 - | - G4 B4 D5 | C5/2 B4 A4 | -/2 F5/.5 E5/.5 C5 | D5/2 B4/2 | G4/4 | -/4'
      )
    }],
    picking: [
      { voice: 'keys', level: 0.22, pan: -0.2, room: 0.35, steps: '2+3+4+5 - - 3+4+5 - - - -' },
      { voice: 'bass', level: 0.4, room: 0.08, steps: '0 - - - 1 - - 0' }
    ],
    brushes: 0.1
  },
  rain: {
    name: 'Rainy afternoon', pace: 60, beats: 4,
    chords: bars('CM Am F G CM Am F Gs Em F CM G Em F Dm Gs CM Am F G Am Em F G F Em Dm C'),
    tunes: [{
      voice: 'kalimba', level: 0.4, pan: 0.3, room: 0.6, ring: 2,
      tune: join(
        REST(2), '-/2 C5 E5 | D5/4 | - G5 E5 D5 | E5/4 | C5/2 A4/2 | G4/4',
        '- B4 D5 G5 | A5/2 E5/2 | G5/4 | -/4 | B4/2 D5/2 | C5/2 E5/2 | F5 E5 D5 C5 | D5/4',
        '-/4 | - E5 G5 E5 | A5/2 G5 E5 | D5/4 | C5/2 E5/2 | G5/2 D5/2 | E5 D5 C5 A4 | B4/4',
        'C5/2 A4/2 | B4/2 G4/2 | A4/2 F4/2 | G4/4'
      )
    }],
    picking: [{ voice: 'harp', level: 0.42, pan: -0.2, room: 0.6, steps: '0 1 2 3 4 - 3 -' }],
    held: { sound: 'pad', level: 0.09, room: 0.6 }, rain: 0.05
  },
  stars: {
    name: 'Night sky', pace: 50, beats: 4,
    chords: bars('F F C/E C/E Am Am G G F F Em Em Dm Dm G G Am Am F F C C G G'),
    tunes: [{
      voice: 'bell', level: 0.26, pan: 0.3, room: 0.9, ring: 4,
      tune: join(
        '-/2 E5/2 | -/3 C5 | G5/4 | -/4 | - E5 B4/2 | -/4 | -/2 D5/2 | G4/4',
        '-/2 A5/2 | -/3 G5 | E5/4 | -/4 | - F5 C5/2 | -/4 | -/2 G5/2 | D5/4',
        '- C5 E5/2 | -/4 | -/2 A5 G5 | C5/4 | -/2 E5/2 | -/3 D5 | C5/4 | B4/4'
      )
    }],
    picking: [{ voice: 'harp', level: 0.13, pan: -0.35, room: 0.9, steps: '- 2 - 3 - 4 - 1' }],
    held: { sound: 'pad', level: 0.3, room: 0.7, bars: 2 }
  },
  library: {
    name: 'Old library waltz', pace: 86, beats: 3,
    chords: bars('Am Am Dm Dm G G C C F6 F6 Dm Dm Em Em Am Am C G/B Am Em F6 C/E Dm G C G/B Am Em F6 Dm G C Am Am Dm Dm G G C C F6 F6 Dm Dm Em Em Am Am'),
    tunes: [{
      voice: 'piano', level: 0.58, pan: 0.1, room: 0.55, ring: 1,
      tune: join(
        'E5/2 D5 | C5/3 | F5/2 E5 | D5/3 | B4/2 D5 | G5/3 | E5/2 D5 | C5/3 | A4 C5 F5 | A5/2 G5 | F5/2 D5 | A4/3 | G4 B4 E5 | D5/2 B4 | C5/2 B4 | A4/3',
        'E5 G5 C6 | B5/2 G5 | A5/2 E5 | G5/3 | F5 A5 C6 | G5/2 E5 | F5/2 A5 | G5/3 | E5 G5 C6 | D6/2 B5 | C6/2 A5 | B5/2 G5 | A5/2 F5 | D5 F5 A5 | G5/2 B4 | C5/3',
        'E5/2 D5 | C5/3 | F5/2 E5 | D5/3 | -/3 | B4 D5 G5 | E5/3 | -/3 | A4 C5 F5 | A5/2 G5 | F5/2 D5 | A4/3 | G4/2 B4 | D5/2 B4 | A4/3 | -/3'
      )
    }],
    picking: [{ voice: 'piano', level: 0.27, pan: -0.15, room: 0.45, steps: '0 - 1+2+3 - 1+2+3 -' }],
    held: { sound: 'strings', level: 0.075, room: 0.7 }
  },
  snow: {
    name: 'First snow', pace: 92, beats: 3,
    chords: bars('hC hEm hF hC hF hC hDm hG hC hEm hF hC hF hC hG hC hAm hAm hF hF hDm hC hDm hG hC hEm hF hC hF hC hDm hG hC hEm hF hC hF hC hG hC hF hEm hDm hC hF hEm hG hC'),
    tunes: [{
      voice: 'box', level: 0.36, pan: 0.2, room: 0.7, ring: 2,
      tune: join(
        'G5/2 E5 | B5/2 G5 | A5/2 C6 | G5/3 | F5 A5 C6 | E6/2 C6 | D6/2 A5 | B5/3',
        'G5/2 E5 | B5/2 G5 | A5/2 C6 | G5/3 | F5 A5 C6 | E6/2 D6 | D6/2 B5 | C6/3',
        'A5/2 C6 | E6/2 C6 | C6/2 A5 | F5/3 | F5/2 A5 | C6/2 E5 | D5 F5 A5 | G5/3',
        'G5/2 E5 | B5/2 G5 | A5/2 C6 | G5/3 | F5 A5 C6 | E6/2 C6 | D6/2 A5 | B5/3',
        'G5/2 E5 | B5/2 G5 | A5/2 C6 | G5/3 | F5 A5 C6 | E6/2 D6 | D6/2 B5 | C6/3',
        REST(8, 3)
      )
    }],
    picking: [{ voice: 'box', level: 0.15, pan: -0.25, room: 0.6, steps: '0 1 2 3 2 1' }],
    held: { sound: 'strings', level: 0.07, room: 0.7 }
  }
} satisfies Record<string, Track>;
export type TrackId = keyof typeof TRACKS;
export const TRACK_IDS = Object.keys(TRACKS) as TrackId[];

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = (name: string) => STEP[name[0]] + 12 * (Number(name[1]) + 1);
const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** Reads a tune into notes: the beat each starts on, its pitch and its length in beats. */
export function read(tune: string): { at: number; note: number; beats: number }[][] {
  return tune.split('|').map(bar => {
    let at = 0;
    return bar.trim().split(/\s+/).map(word => {
      const [name, beats = '1'] = word.split('/');
      const one = { at, note: name === '-' ? NaN : midi(name), beats: Number(beats) };
      at += one.beats;
      return one;
    });
  });
}

/** Even noise that is the same on every device. */
function chance(seed: number): () => number {
  let s = seed;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 2147483648 - 1;
  };
}

/** Seconds of the end of the music that are run through the room first, so that its echo carries over into the start. */
const LEAD = 6;
/** Average loudness of every track, leaving out what a tablet barely passes on. */
const LEVEL = 0.04;

/** One track, ready to repeat for ever: whatever still rings at the end carries on at the start. */
export function compose(id: TrackId): Stereo {
  const track: Track = TRACKS[id];
  const beat = 60 / track.pace;
  const bar = beat * track.beats;
  const length = Math.round(track.chords.length * bar * RATE);
  const dry: Stereo = [new Float32Array(length), new Float32Array(length)];
  const send: Stereo = [new Float32Array(length), new Float32Array(length)];
  const random = chance(20261229);
  const chords = track.chords.map(c => c.split(' ').map(midi));

  const mix = (wave: Float32Array, at: number, level: number, pan = 0, room = 0) => {
    const angle = ((pan + 1) * Math.PI) / 4;
    const sides = [Math.cos(angle) * level, Math.sin(angle) * level];
    const from = ((Math.round(at * RATE) % length) + length) % length;
    for (const side of [0, 1]) {
      const [out, wet] = [dry[side], send[side]];
      for (let i = 0, k = from; i < wave.length; i++) {
        const v = wave[i] * sides[side];
        out[k] += v;
        wet[k] += v * room;
        if (++k === length) k = 0;
      }
    }
  };

  const made = new Map<string, Float32Array>();
  /** A struck note, left to ring. The same note is only drawn once. */
  const strike = (name: VoiceName, note: number): Float32Array => {
    const key = `${name}${note}`;
    const old = made.get(key);
    if (old) return old;
    const voice: Voice = VOICES[name];
    const pitch = hertz(note);
    const parts = voice.parts(pitch).filter(([times]) => times * pitch < RATE * 0.42);
    const wave = new Float32Array(Math.ceil(Math.min(7, Math.max(...parts.map(p => p[2]))) * RATE));
    for (const [times, level, seconds] of parts)
      for (const string of voice.detune ? [-0.5, 0.5] : [0]) {
        const turn = (2 * Math.PI * pitch * times * (1 + string * (voice.detune ?? 0))) / RATE;
        // Falls by 60 dB over `seconds`.
        const keep = Math.exp(-6.9 / (seconds * RATE));
        const [a, b] = [2 * keep * Math.cos(turn), keep * keep];
        let [y1, y2] = [0, (-Math.sin(turn) * level * (voice.detune ? 0.5 : 1)) / keep];
        for (let i = 0; i < Math.min(wave.length, seconds * 1.2 * RATE); i++) {
          const y = a * y1 - b * y2;
          y2 = y1;
          y1 = y;
          wave[i] += y2;
        }
      }
    if (voice.knock) {
      let [low, lower] = [0, 0];
      for (let i = 0; i < 0.05 * RATE; i++) {
        low += (random() - low) * 0.3;
        lower += (low - lower) * 0.06;
        wave[i] += (low - lower) * voice.knock * 2 * Math.exp(-i / (0.008 * RATE));
      }
    }
    const attack = voice.attack * RATE;
    for (let i = 0; i < attack; i++) wave[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / attack);
    const tail = 0.05 * RATE;
    for (let i = 0; i < tail; i++) wave[wave.length - 1 - i] *= i / tail;
    made.set(key, wave);
    return wave;
  };
  /** Plays a struck note and stops it after `seconds`, as a damper would. */
  const hit = (voice: VoiceName, note: number, at: number, seconds: number, layer: Layer) => {
    const whole = strike(voice, note);
    const fade = 0.35 * RATE;
    const count = Math.min(whole.length, Math.round(seconds * RATE + fade));
    const wave = whole.slice(0, count);
    if (count < whole.length) for (let i = 0; i < fade; i++) wave[count - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fade);
    // Hands are never quite even.
    mix(wave, at + random() * 0.009, layer.level * (1 + random() * 0.12), (layer.pan ?? 0) + (note - 64) * 0.008, layer.room);
  };

  for (const part of track.tunes)
    read(part.tune).forEach((notes, b) => {
      for (const { at, note, beats } of notes) {
        if (Number.isNaN(note)) continue;
        const late = at % 1 === 0.5 ? (track.swing ?? 0) : 0;
        hit(part.voice, note, b * bar + (at + late) * beat, (beats + (part.ring ?? 0)) * beat, { ...part, level: part.level * (at === 0 ? 1 : 0.88) });
      }
    });

  for (const part of track.picking) {
    const steps = part.steps.split(' ');
    chords.forEach((chord, b) =>
      steps.forEach((step, s) => {
        if (step === '-') return;
        const at = (s * track.beats) / steps.length;
        const late = at % 1 === 0.5 ? (track.swing ?? 0) : 0;
        step.split('+').forEach((n, i) => {
          const note = chord[Number(n)];
          // The hand rolls a chord a little, and the first note of a bar leads.
          hit(part.voice, note, b * bar + (at + late) * beat + i * 0.014, (track.beats - at + 0.2) * beat, { ...part, level: part.level * (s === 0 ? 1 : 0.8) });
        });
      })
    );
  }

  const { held } = track;
  if (held) {
    const harmonics = HELD[held.sound];
    const size = held.bars ?? 1;
    const swell = Math.min(1.6, bar * size * 0.4);
    // A note that stays in the next chord is held, instead of being played again.
    const notes = Array.from({ length: Math.ceil(chords.length / size) }, (_, i) => new Set(chords[i * size].slice(1, 4).map(n => (n > 67 ? n - 12 : n < 52 ? n + 12 : n))));
    notes.forEach((chord, i) => {
      for (const note of chord) {
        if (i && notes[i - 1].has(note)) continue;
        let end = i + 1;
        while (end < notes.length && notes[end].has(note)) end++;
        const seconds = (end - i) * size * bar;
        const count = Math.round((seconds + swell) * RATE);
        // Three players, each a little apart in pitch and place.
        for (const [player, away] of [-0.0022, 0.0004, 0.0019].entries()) {
          const wave = new Float32Array(count);
          harmonics.forEach((level, h) => {
            const turn = (2 * Math.PI * hertz(note) * (h + 1) * (1 + away)) / RATE;
            const a = 2 * Math.cos(turn);
            const phase = (random() + 1) * Math.PI;
            let [y1, y2] = [Math.sin(phase), Math.sin(phase - turn)];
            for (let k = 0; k < count; k++) {
              wave[k] += y1 * level;
              [y1, y2] = [a * y1 - y2, y1];
            }
          });
          const edge = swell * RATE;
          for (let k = 0; k < edge; k++) {
            const rise = Math.sin((Math.PI * k) / (2 * edge)) ** 2;
            wave[k] *= rise;
            wave[count - 1 - k] *= rise;
          }
          mix(wave, i * size * bar - swell * 0.3, held.level / 3, (player - 1) * 0.6, held.room);
        }
      }
    });
  }

  /** A breath of noise between two pitches. */
  const hiss = (seconds: number, bottom: number, top: number, shape: (t: number) => number): Float32Array => {
    const wave = new Float32Array(Math.round(seconds * RATE));
    const [a, b] = [1 - Math.exp((-2 * Math.PI * top) / RATE), 1 - Math.exp((-2 * Math.PI * bottom) / RATE)];
    let [low, lower] = [0, 0];
    for (let i = 0; i < wave.length; i++) {
      low += (random() - low) * a;
      lower += (low - lower) * b;
      wave[i] = (low - lower) * shape(i / RATE);
    }
    return wave;
  };
  if (track.brushes)
    for (let b = 0; b < chords.length * track.beats; b++) {
      const tap = b % 2 === 1;
      mix(hiss(beat, 1500, 5000, t => Math.sin((Math.PI * t) / beat) ** 2), b * beat, track.brushes * 0.35, tap ? 0.3 : 0.1, 0.2);
      if (tap) mix(hiss(0.25, 1200, 5000, t => Math.min(1, t / 0.004) * Math.exp(-t / 0.05)), b * beat + random() * 0.006, track.brushes, 0.2, 0.3);
    }
  if (track.rain) {
    // Overlapping showers, so that it breathes and has no seam.
    const shower = 8;
    const count = Math.floor(length / RATE / (shower / 2));
    const apart = length / RATE / count;
    for (let n = 0; n < count; n++)
      for (const pan of [-0.8, 0.8]) mix(hiss(apart * 2, 500, 3500, t => Math.sin((Math.PI * t) / (apart * 2))), n * apart, track.rain * (1 + random() * 0.2), pan, 0.1);
    for (let n = 0; n < (length / RATE) * 7; n++)
      mix(hiss(0.03, 900, 4500, t => Math.min(1, t / 0.001) * Math.exp(-t / 0.004)), ((random() + 1) / 2) * (length / RATE), track.rain * 2 * (0.5 + 0.5 * random()) ** 2, random() * 0.9, 0.5);
  }

  const out: Stereo = [room(send[0], 0), room(send[1], 23)];
  for (const side of [0, 1]) for (let i = 0; i < length; i++) out[side][i] = dry[side][i] + out[side][i];
  finish(out);
  return out;
}

/** A warm hall: eight echoes that feed themselves, each duller every time round, then smeared. */
function room(input: Float32Array, spread: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(input.length);
  const lead = Math.min(input.length, LEAD * RATE);
  const scale = RATE / 44100;
  const line = (size: number) => new Float32Array(Math.round((size + spread) * scale));
  const echoes = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116].map(size => ({ kept: line(size * 1.35), at: 0, low: 0 }));
  const smears = [556, 441, 341, 225].map(size => ({ kept: line(size), at: 0 }));
  for (let i = -lead; i < input.length; i++) {
    const v = input[i < 0 ? i + input.length : i] * 0.022;
    let sum = 0;
    for (const e of echoes) {
      const old = e.kept[e.at];
      sum += old;
      e.low = old * 0.62 + e.low * 0.38;
      e.kept[e.at] = v + e.low * 0.86;
      if (++e.at === e.kept.length) e.at = 0;
    }
    for (const s of smears) {
      const old = s.kept[s.at];
      s.kept[s.at] = sum + old * 0.5;
      sum = old - sum * 0.5;
      if (++s.at === s.kept.length) s.at = 0;
    }
    if (i >= 0) out[i] = sum * 3;
  }
  return out;
}

/** Takes the rumble off, and brings every track to the same loudness. */
function finish(out: Stereo): void {
  const length = out[0].length;
  const cut = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / RATE);
  let sum = 0;
  let peak = 0;
  for (const wave of out) {
    let [rumble, deep] = [0, 0];
    // Once round first, so that the filter is already settled at the start.
    for (let i = length - RATE; i < length; i++) rumble += (wave[i] - rumble) * cut(45);
    for (let i = 0; i < length; i++) {
      rumble += (wave[i] - rumble) * cut(45);
      wave[i] -= rumble;
      deep += (wave[i] - deep) * cut(300);
      sum += (wave[i] - deep) ** 2;
      peak = Math.max(peak, Math.abs(wave[i]));
    }
  }
  const level = Math.min(LEVEL / Math.sqrt(sum / length / 2), 0.9 / peak);
  for (const wave of out) for (let i = 0; i < length; i++) wave[i] *= level;
}
