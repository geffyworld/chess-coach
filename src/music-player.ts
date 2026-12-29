/* Plays the background music. src/music.ts composes it. */
import { RATE, type TrackId } from './music.ts';
import { store } from './store.ts';

/** Seconds for music to come in, and to make way for the next track. */
const FADE_IN = 2.5;
const FADE_OUT = 0.5;
/** What is left of the music while the coach plays a little tune. */
const DUCKED = 0.45;

let audio: AudioContext | null = null;
let volume: GainNode;
let duck: GainNode;
/** What should be playing. It may still be on its way. */
let current: TrackId | null = null;
let playing: { source: AudioBufferSourceNode; fade: GainNode } | null = null;
let worker: Worker | null = null;

/** Ears hear loudness in steps, so the slider does too. */
const loudness = (percent: number) => (percent / 100) ** 1.6;

/** Brings what plays in line with the settings. Safe to call as often as you like. */
export function syncMusic(context: AudioContext | null): void {
  if (!context) return;
  const settings = store.settings();
  if (!audio) {
    audio = context;
    volume = audio.createGain();
    volume.gain.value = loudness(settings.volume);
    duck = audio.createGain();
    volume.connect(duck).connect(audio.destination);
  }
  volume.gain.setTargetAtTime(loudness(settings.volume), audio.currentTime, 0.05);
  const wanted = settings.music ? settings.track : null;
  if (wanted === current) return;
  current = wanted;
  stop();
  if (wanted) fetchTrack(wanted);
}

function stop(): void {
  worker?.terminate();
  worker = null;
  if (!playing) return;
  const { source, fade } = playing;
  playing = null;
  const now = audio!.currentTime;
  fade.gain.cancelScheduledValues(now);
  fade.gain.setTargetAtTime(0, now, FADE_OUT / 4);
  source.stop(now + FADE_OUT * 2);
}

function fetchTrack(id: TrackId): void {
  try {
    worker = new Worker(new URL('./music-worker.ts', import.meta.url), { type: 'module' });
  } catch {
    // No music on this device. The game goes on.
    return;
  }
  const mine = worker;
  mine.onmessage = ({ data }: MessageEvent<Float32Array<ArrayBuffer>[]>) => {
    mine.terminate();
    if (worker !== mine) return;
    worker = null;
    start(data);
  };
  mine.postMessage(id);
}

function start(sides: Float32Array<ArrayBuffer>[]): void {
  const buffer = audio!.createBuffer(2, sides[0].length, RATE);
  sides.forEach((side, i) => buffer.copyToChannel(side, i));
  const source = audio!.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const fade = audio!.createGain();
  fade.gain.value = 0;
  fade.gain.setTargetAtTime(1, audio!.currentTime, FADE_IN / 4);
  source.connect(fade).connect(volume);
  source.start();
  playing = { source, fade };
}

/** The music steps back while the coach's tune plays, then returns. */
export function stepBack(at: number, seconds: number): void {
  if (!playing) return;
  duck.gain.cancelScheduledValues(at);
  duck.gain.setTargetAtTime(DUCKED, at, 0.03);
  duck.gain.setTargetAtTime(1, at + seconds, 0.4);
}
