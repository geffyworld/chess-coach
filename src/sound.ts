/* Short, quiet sounds made with Web Audio, so there are no files to load. */
import { store } from './store.ts';

export type Sound = 'move' | 'capture' | 'right' | 'wrong' | 'win';

let audio: AudioContext | null = null;

/** Safari only allows sound after a touch, and may stop it again in the background. */
export function unlockSound(): void {
  if (!store.settings().sound || typeof AudioContext === 'undefined') return;
  try {
    if (!audio) {
      audio = new AudioContext();
      // Mixes with music and follows the silent switch, where Safari supports it.
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'ambient';
    }
    if (audio.state !== 'running') void audio.resume().catch(() => undefined);
  } catch {
    // No sound on this device.
  }
}

function tone(at: number, frequency: number, volume: number, length: number): void {
  const wave = audio!.createOscillator();
  const level = audio!.createGain();
  wave.frequency.value = frequency;
  level.gain.setValueAtTime(0, at);
  level.gain.linearRampToValueAtTime(volume, at + 0.006);
  level.gain.exponentialRampToValueAtTime(0.0001, at + length);
  wave.connect(level).connect(audio!.destination);
  wave.start(at);
  wave.stop(at + length + 0.02);
}

function knock(at: number, frequency: number, volume: number, length: number): void {
  const rate = audio!.sampleRate;
  const buffer = audio!.createBuffer(1, rate * 0.08, rate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (rate * 0.008));
  const noise = audio!.createBufferSource();
  noise.buffer = buffer;
  const wood = audio!.createBiquadFilter();
  wood.type = 'bandpass';
  wood.frequency.value = frequency;
  wood.Q.value = 1.2;
  const level = audio!.createGain();
  level.gain.value = volume;
  noise.connect(wood).connect(level).connect(audio!.destination);
  noise.start(at);
  tone(at, frequency / 9, volume * 0.5, length);
}

const SOUNDS: Record<Sound, (at: number) => void> = {
  move: at => knock(at, 1700, 0.5, 0.07),
  capture: at => {
    knock(at, 1300, 0.65, 0.09);
    knock(at + 0.055, 2100, 0.35, 0.06);
  },
  right: at => {
    tone(at, 659, 0.14, 0.16);
    tone(at + 0.09, 880, 0.14, 0.26);
  },
  wrong: at => tone(at, 233, 0.16, 0.22),
  win: at => [523, 659, 784, 1047].forEach((f, i) => tone(at + i * 0.11, f, 0.13, 0.45))
};

export function play(sound: Sound): void {
  if (audio?.state === 'running' && store.settings().sound) SOUNDS[sound](audio.currentTime);
}
