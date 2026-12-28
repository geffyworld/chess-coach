/* The drills. Their positions come from practice games and were confirmed by Stockfish: see scripts/make-puzzles.ts. */
import { Chess, type Square } from 'chess.js';
import puzzles from './puzzles.json' with { type: 'json' };
import { NAME, VALUE, captureGain, forkTargets, gainOf, moveFrom, passTurn, playUci, say } from './board-facts.ts';
import type { HabitId } from './habits.ts';

export type DrillId = 'safe' | 'threat' | 'free' | 'count' | 'fork' | 'pin' | 'mate' | 'mixed' | 'mistakes' | 'blunder';
export type PuzzleKind = Exclude<DrillId, 'mixed' | 'mistakes'>;
/** Where a puzzle lives in puzzles.json. Devices save these, so only ever add rows at the end. */
export type PuzzleId = [kind: PuzzleKind, index: number];

export interface Drill {
  name: string;
  habit: HabitId;
}

export const DRILLS: Record<DrillId, Drill> = {
  safe: { name: 'Is it safe?', habit: 'guard' },
  blunder: { name: 'Safe or not?', habit: 'guard' },
  threat: { name: "What's the threat?", habit: 'threat' },
  free: { name: 'Take what is free', habit: 'forcing' },
  count: { name: 'Count the trade', habit: 'count' },
  fork: { name: 'Find the fork', habit: 'fork' },
  pin: { name: 'Spot the pin', habit: 'pin' },
  mate: { name: 'Checkmate in one', habit: 'forcing' },
  mixed: { name: 'A bit of everything', habit: 'threat' },
  mistakes: { name: 'Your own mistakes', habit: 'threat' }
};

export const DRILL_GROUPS: { name: string; drills: DrillId[] }[] = [
  { name: 'Stay safe', drills: ['blunder', 'safe', 'threat', 'count'] },
  { name: 'Win something', drills: ['free', 'fork', 'pin', 'mate'] },
  { name: 'Mix it up', drills: ['mixed', 'mistakes'] }
];

export const ROUND = 8;

export interface Puzzle {
  kind: 'tap' | 'move' | 'choice';
  ask: string;
  fen: string;
  /** The move that led here. */
  last: string;
  options?: string[];
  /** Squares, moves or the number of the right option. */
  /** A tap question where the right answer may be 'none': show a "Nothing" button that answers 'none'. */
  nothing?: boolean;
  answers: string[];
  /** Drawn from the start. */
  arrow?: string;
  /** Drawn once you have answered. */
  solution?: string;
  why: string;
}

type Row = [fen: string, answer: string, last: string];
const ROWS = puzzles as unknown as Record<PuzzleKind, Row[]>;
const KINDS = Object.keys(ROWS) as PuzzleKind[];

const cap = (text: string) => text[0].toUpperCase() + text.slice(1);

/** Their capture on `square` that comes out best for them. */
function taker(fen: string, square: string) {
  const theirs = new Chess(passTurn(fen)!);
  const captures = theirs.moves({ verbose: true }).filter(m => m.to === square && m.captured);
  const move = captures.reduce((a, b) => (gainOf(theirs, b) > gainOf(theirs, a) ? b : a));
  return { move, free: captureGain(theirs, square as Square) === VALUE[move.captured!] };
}

export function puzzle(kind: PuzzleKind, index: number): Puzzle {
  const [fen, answer, last] = ROWS[kind][index];
  const base = { fen, last, answers: [answer] };
  if (kind === 'safe' || kind === 'threat') {
    const { move, free } = taker(fen, answer);
    return {
      ...base,
      kind: 'tap',
      ask: kind === 'safe' ? 'Tap your piece that is in danger.' : 'They just moved. Tap the piece they want to take.',
      solution: move.from + move.to,
      why: `Their ${NAME[move.piece]} can take your ${NAME[move.captured!]} on ${answer}${free ? ' for free' : ' and come out ahead'}.`
    };
  }
  if (kind === 'pin') {
    const chess = new Chess(fen);
    const name = NAME[chess.get(answer as Square)!.type];
    return { ...base, kind: 'tap', ask: "Tap their piece that is stuck in front of its king.", why: `That ${name} is pinned. If it leaves the line, their king is in check.` };
  }
  if (kind === 'blunder') {
    const good = answer.endsWith('+');
    return { fen, last, kind: 'choice', ask: 'You want to play this. Is it safe?', options: ['Safe', 'Not safe'], answers: [good ? '0' : '1'], arrow: answer.slice(0, 4), why: '' };
  }
  if (kind === 'count') {
    const uci = answer.slice(0, -1);
    const good = answer.endsWith('+');
    const chess = new Chess(fen);
    const move = moveFrom(fen, uci);
    const gain = gainOf(chess, move);
    return {
      fen,
      last,
      kind: 'choice',
      ask: `Should your ${NAME[move.piece]} take the ${NAME[move.captured!]} on ${move.to}?`,
      options: ['Take it', 'Leave it'],
      answers: [good ? '0' : '1'],
      arrow: uci,
      why: good
        ? `Yes. After all the captures on ${move.to}, you are ${gain} ahead.`
        : `No. After all the captures on ${move.to}, you have lost ${-gain}.`
    };
  }
  const move = moveFrom(fen, answer);
  if (kind === 'mate') return { ...base, kind: 'move', ask: 'Give checkmate in one move.', solution: answer, why: `${cap(say(move))}.` };
  if (kind === 'free') return { ...base, kind: 'move', ask: 'Win a piece with one capture.', solution: answer, why: `${cap(say(move))}, and you come out ahead.` };
  const chess = new Chess(fen);
  playUci(chess, answer);
  const targets = forkTargets(chess, move.to);
  return {
    ...base,
    kind: 'move',
    ask: 'Attack two things with one move.',
    solution: answer,
    why: `${cap(say(move))}. It attacks the ${NAME[targets[0]]} and the ${NAME[targets[1]]}.`
  };
}

export const puzzleAt = puzzle;

/** How many check-ups there are before positions repeat. */
export const CHECKUPS = 3;
/** A test on positions that the drills never show. `form` counts up from 0. */
export const checkup = (form: number): Puzzle[] => KINDS.flatMap(kind => [0, 1].map(i => puzzle(kind, puzzleCount(kind) - 1 - i - 2 * (form % CHECKUPS))));

export const puzzleCount = (kind: PuzzleKind) => ROWS[kind].length;
export const PUZZLE_KINDS = KINDS;

/** A round of puzzles, with the ones you haven't seen first. Returns the new list of seen ones too. */
export function round(
  id: Exclude<DrillId, 'mistakes'>,
  seen: number[],
  random: () => number = Math.random
): { puzzles: Puzzle[]; ids: PuzzleId[]; seen: number[] } {
  const all = id === 'mixed' ? KINDS.flatMap(kind => ROWS[kind].map((_, i) => [kind, i] as const)) : ROWS[id].map((_, i) => [id, i] as const);
  const shuffle = (list: number[]) => list.map(i => [random(), i]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const fresh = shuffle(all.map((_, i) => i).filter(i => !seen.includes(i)));
  const again = fresh.length >= ROUND ? [] : shuffle(seen.filter(i => i < all.length));
  let picked = [...fresh, ...again];
  if (id === 'mixed') {
    // One of each kind first, so that you have to work out what to look for.
    const first = KINDS.map(kind => picked.find(i => all[i][0] === kind)!);
    picked = shuffle([...first, ...picked.filter(i => !first.includes(i)).slice(0, ROUND - first.length)]);
  }
  picked = picked.slice(0, ROUND);
  return {
    puzzles: picked.map(i => puzzle(all[i][0], all[i][1])),
    ids: picked.map(i => [...all[i]]),
    seen: again.length ? picked : [...seen, ...picked]
  };
}
