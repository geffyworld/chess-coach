/* Plays the app's sounds. src/synth.ts draws them. */
import type { Chess, Move } from 'chess.js';
import { stepBack, syncMusic } from './music-player.ts';
import { moveTime } from './look.ts';
import { store } from './store.ts';
import { draw, type Sound } from './synth.ts';
import { calm } from './ui.ts';

/** Pieces land differently each time. The coach's tunes are always the same. */
const TAKES = 4;
/** How long a sound needs to itself before the coach may speak, in seconds. */
const ROOM: Record<Sound, number> = {
  move: 0.2, reply: 0.2, capture: 0.26, castle: 0.32, back: 0.3,
  check: 0.35, promote: 0.45, slip: 0.4, right: 0.35, wrong: 0.35, done: 0.45, win: 0.9, loss: 0.7, draw: 0.5
};
const BOARD: Sound[] = ['move', 'reply', 'capture', 'castle', 'back'];
const CUES: Sound[] = ['check', 'slip', 'right', 'wrong', 'promote', 'done', 'win', 'loss', 'draw'];
/** Their pieces glide to their square. The sound belongs to the moment they arrive. */
const glide = () => (moveTime() / 1000) * 0.68;

let audio: AudioContext | null = null;
const drawn = new Map<string, AudioBuffer>();
/** When the last sound has had its room. */
let free = 0;
let turn = 0;

/** Safari only allows sound after a touch, and may stop it again in the background. */
export function unlockSound(): void {
  const { sound, music } = store.settings();
  if (typeof AudioContext === 'undefined' || !(sound || music || audio)) return;
  try {
    if (!audio) {
      audio = new AudioContext();
      // Mixes with music and follows the silent switch, where Safari supports it.
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'ambient';
      getReady();
      // Nobody wants music from an app they have left.
      document.addEventListener('visibilitychange', () => void (document.visibilityState === 'hidden' ? audio!.suspend() : audio!.resume()).catch(() => undefined));
    }
    if (audio.state !== 'running') void audio.resume().catch(() => undefined);
    syncMusic(audio);
  } catch {
    // No sound on this device.
  }
}

function buffer(sound: Sound, take: number): AudioBuffer {
  const key = `${sound}${take}`;
  let made = drawn.get(key);
  if (!made) {
    const wave = draw(sound, audio!.sampleRate, take);
    made = audio!.createBuffer(1, wave.length, audio!.sampleRate);
    made.copyToChannel(wave, 0);
    drawn.set(key, made);
  }
  return made;
}

/** Draws the sounds one at a time between other work, so that the first move isn't late. */
function getReady(): void {
  const list = [...BOARD.map(s => [s, 0] as const), ...CUES.map(s => [s, 0] as const), ...BOARD.flatMap(s => Array.from({ length: TAKES - 1 }, (_, i) => [s, i + 1] as const))];
  const next = () => {
    const one = list.shift();
    if (!one) return;
    buffer(...one);
    setTimeout(next, 30);
  };
  setTimeout(next, 0);
}

/** A piece sounds at once, or after `delay` seconds. The coach waits for the sound before it to finish. */
export function play(sound: Sound, delay = 0): void {
  if (audio?.state !== 'running' || !store.settings().sound) return;
  const board = BOARD.includes(sound);
  const now = audio.currentTime + delay;
  const at = board ? now : Math.max(now, free);
  const source = audio.createBufferSource();
  source.buffer = buffer(sound, board ? turn++ % TAKES : 0);
  source.connect(audio.destination);
  source.start(at);
  free = at + ROOM[sound];
  if (!board) stepBack(at, ROOM[sound]);
}

/** The sound of a move that was just played on `after`. Checkmate is left to the end of the game. */
export function playMove(move: Move, after: Chess, { theirs = false } = {}): void {
  if (!audio) return;
  const castled = move.isKingsideCastle() || move.isQueensideCastle();
  play(move.captured ? 'capture' : castled ? 'castle' : theirs ? 'reply' : 'move', theirs && !calm() ? glide() : 0);
  if (after.isCheckmate()) return;
  if (move.promotion) play('promote');
  else if (after.isCheck()) play('check');
}
