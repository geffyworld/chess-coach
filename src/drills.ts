/* The drills. Their positions come from practice games and were confirmed by Stockfish: see scripts/make-puzzles.ts. */
import { Chess, type Square } from 'chess.js';
import puzzles from './puzzles.json' with { type: 'json' };
import { both, NAME, forkTargets, gainOf, isFree, moveFrom, passTurn, playUci, say } from './board-facts.ts';
import type { HabitId } from './habits.ts';

export type DrillId = 'safe' | 'threat' | 'free' | 'count' | 'fork' | 'pin' | 'mate' | 'mixed' | 'mistakes' | 'blunder';
export type PuzzleKind = Exclude<DrillId, 'mixed' | 'mistakes'>;
/** Where a puzzle lives in puzzles.json. Devices save these, so only ever add rows at the end. */
export type PuzzleId = [kind: PuzzleKind, index: number];

export interface Drill {
  name: string;
  habit: HabitId;
  /** The line to remember. */
  line: string;
}

export const DRILLS: Record<DrillId, Drill> = {
  safe: { name: 'Is it safe?', habit: 'guard', line: 'Look at every piece before you move' },
  blunder: { name: 'Safe or not?', habit: 'guard', line: 'Picture their answer first' },
  threat: { name: "What's the threat?", habit: 'threat', line: 'Every move wants something' },
  free: { name: 'Take what is free', habit: 'forcing', line: 'If nobody can take back, take it' },
  count: { name: 'Count the trade', habit: 'count', line: 'Count before you capture' },
  fork: { name: 'Find the fork', habit: 'fork', line: 'One move, two targets' },
  pin: { name: 'Spot the pin', habit: 'pin', line: 'Pinned pieces are stuck' },
  mate: { name: 'Checkmate in one', habit: 'forcing', line: 'Look at every check' },
  mixed: { name: 'A bit of everything', habit: 'threat', line: 'Threat? Check or capture? Safe?' },
  mistakes: { name: 'Your own mistakes', habit: 'threat', line: 'Ask what their move wants' }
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
  /** A tap question where the right answer may be 'none': show a "Nothing" button that answers 'none'. */
  nothing?: true;
  /** Squares, moves or the number of the right option. */
  answers: string[];
  /** Drawn from the start. */
  arrow?: string;
  /** Drawn once you have answered. */
  solution?: string;
  /** The position that `solution` belongs to, when it isn't `fen`. */
  after?: string;
  why: string;
  /** Help after a first wrong answer. */
  hint: string;
  /** On a question without a label: what it turned out to be, such as "This was a fork." Any move that `judge` finds best or good is right. */
  named?: string;
}

type Row = [fen: string, answer: string, last: string];
const ROWS = puzzles as unknown as Record<PuzzleKind, Row[]>;
const KINDS = Object.keys(ROWS) as PuzzleKind[];

/** Help after a first wrong answer. */
const HINT: Record<PuzzleKind, string> = {
  safe: 'Check your bigger pieces one by one. What can reach each of them?',
  threat: 'Look at the piece that just moved. What can it take now?',
  free: "Find a piece of theirs that no teammate guards, or that is worth more than the piece you take it with.",
  count: 'You take, they take back. Add up both sides.',
  fork: 'Look for a square that touches two of their pieces.',
  pin: 'Start at their king and look outwards along each line. Which piece stands in the way of one of yours?',
  mate: 'Try every check. Which one leaves their king nowhere to go?',
  blunder: 'Picture the board after your move. What could they take?'
};

const SAFE_ASK = 'Is one of your pieces in danger? Tap it.';

const cap = (text: string) => text[0].toUpperCase() + text.slice(1);

/** Their capture on `square` that comes out best for them. */
function taker(fen: string, square: string) {
  const theirs = new Chess(passTurn(fen)!);
  const captures = theirs.moves({ verbose: true }).filter(m => m.to === square && m.captured);
  const move = captures.reduce((a, b) => (gainOf(theirs, b) > gainOf(theirs, a) ? b : a));
  return { move, free: isFree(theirs, move) };
}

export function puzzle(kind: PuzzleKind, index: number): Puzzle {
  const [fen, answer, last] = ROWS[kind][index];
  const base = { fen, last, answers: [answer], hint: HINT[kind] };
  if (answer === 'none')
    return { ...base, kind: 'tap', nothing: true, ask: SAFE_ASK, why: 'Nothing is in danger. If they take something, you can take back and lose nothing.' };
  if (kind === 'safe' || kind === 'threat') {
    const { move, free } = taker(fen, answer);
    return {
      ...base,
      kind: 'tap',
      ...(kind === 'safe' && { nothing: true as const }),
      ask: kind === 'safe' ? SAFE_ASK : 'They just moved. Tap the piece they want to take.',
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
    const move = answer.slice(0, 4);
    const ask = 'You want to play this move. Is it safe?';
    const question = { fen, last, hint: HINT[kind], kind: 'choice' as const, ask, options: ['Safe', 'Not safe'], arrow: move };
    const chess = new Chess(fen);
    playUci(chess, answer.split(/[+-]/)[0]);
    if (answer.endsWith('+')) return { ...question, answers: ['0'], why: 'Safe. If they take something, you can take back and lose nothing.' };
    const reply = answer.split('-')[1];
    const theirs = moveFrom(chess.fen(), reply);
    const why = theirs.san.endsWith('#')
      ? `Not safe. ${cap(say(theirs))}.`
      : `Not safe. Their ${NAME[theirs.piece]} can take your ${NAME[theirs.captured!]} on ${theirs.to}${isFree(chess, theirs) ? ' for free' : ' and come out ahead'}.`;
    return { ...question, answers: ['1'], solution: reply, after: chess.fen(), why };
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
      hint: HINT[kind],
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
  const chess = new Chess(fen);
  const move = moveFrom(fen, answer);
  if (kind === 'mate') return { ...base, kind: 'move', ask: 'Give checkmate in one move.', solution: answer, why: `${cap(say(move))}.` };
  if (kind === 'free') return { ...base, kind: 'move', ask: 'Win a piece with one capture.', solution: answer, why: `${cap(say(move))}${isFree(chess, move) ? ', and nobody can take back' : ', and you come out ahead'}.` };
  playUci(chess, answer);
  const targets = forkTargets(chess, move.to);
  return {
    ...base,
    kind: 'move',
    ask: 'Attack two things with one move.',
    solution: answer,
    why: `${cap(say(move))}. It attacks ${both(targets, 'their')}.`
  };
}

export const puzzleAt = puzzle;
export const puzzleCount = (kind: PuzzleKind) => ROWS[kind].length;
export const PUZZLE_KINDS = KINDS;

/** How many check-ups there are before positions repeat. */
export const CHECKUPS = 6;
const EACH = 2;
/** The first positions of every kind are kept for the first three check-ups. */
const KEPT = 6;

const NAMED: Partial<Record<PuzzleKind, string>> = { free: 'This was a piece you could win.', fork: 'This was a fork.', mate: 'This was checkmate in one.' };

/** The same position without saying what to look for. Only for kinds where the question is "find the move". */
export function unlabelled(kind: PuzzleKind, puzzle: Puzzle): Puzzle {
  const named = NAMED[kind];
  return named ? { ...puzzle, ask: 'Your move. Find the best one.', hint: 'Any check, capture or threat?', named } : puzzle;
}

/** Fewer pieces are easier to read, and so is seeing the board from White's side. */
const difficulty = ([fen]: Row) => fen.split(' ')[0].replace(/[^a-z]/gi, '').length + (fen.includes(' b ') ? 3 : 0);
/** Which button or side is right, so that a round doesn't have the same answer all the way through. */
const flavour = (kind: PuzzleKind, [, answer]: Row) => (answer === 'none' ? 'none' : kind === 'blunder' || kind === 'count' ? String(answer.endsWith('+')) : '');

/** The easiest position of each kind with White to move and something to find. Kept for the first check-up. */
const FIRST = Object.fromEntries(
  KINDS.map(kind => {
    const fits = ROWS[kind].map((_, i) => i).filter(i => i >= KEPT && ROWS[kind][i][0].includes(' w ') && ROWS[kind][i][1] !== 'none');
    return [kind, fits.reduce((a, b) => (difficulty(ROWS[kind][b]) < difficulty(ROWS[kind][a]) ? b : a))];
  })
) as Record<PuzzleKind, number>;

/** The first check-up: one easy question of each kind, all from White's side. */
export const firstCheckup = (): Puzzle[] => KINDS.map(kind => puzzle(kind, FIRST[kind]));

/** The positions kept for check-ups. The later three mirror the first three: for each position another one with the same kind of answer that is just as hard. */
const RESERVED = Object.fromEntries(
  KINDS.map(kind => {
    const rows = ROWS[kind];
    const kept = Array.from({ length: KEPT }, (_, i) => i);
    for (let i = 0; kept.length < CHECKUPS * EACH; i++) {
      const gap = (j: number) => Math.abs(difficulty(rows[j]) - difficulty(rows[i]));
      const twins = rows.map((_, j) => j).filter(j => j !== FIRST[kind] && !kept.includes(j) && flavour(kind, rows[j]) === flavour(kind, rows[i]));
      kept.push(twins.reduce((a, b) => (gap(b) < gap(a) ? b : a)));
    }
    return [kind, kept];
  })
) as Record<PuzzleKind, number[]>;

/** A test on positions that the drills never show, two of each kind. `form` counts up from 0. */
export const checkup = (form: number): Puzzle[] =>
  [0, 1].flatMap(i => KINDS.map(kind => puzzle(kind, RESERVED[kind][(form % CHECKUPS) * EACH + i])));

/** Every position of a kind except the check-ups, easiest first and with the different answers spread evenly. */
const LADDER = Object.fromEntries(
  KINDS.map(kind => {
    const groups = new Map<string, number[]>();
    ROWS[kind].forEach((row, i) => {
      if (!RESERVED[kind].includes(i) && i !== FIRST[kind]) groups.set(flavour(kind, row), [...(groups.get(flavour(kind, row)) ?? []), i]);
    });
    const placed = [...groups.values()].flatMap(list =>
      list.sort((a, b) => difficulty(ROWS[kind][a]) - difficulty(ROWS[kind][b])).map((i, at) => ({ i, at: (at + 0.5) / list.length }))
    );
    return [kind, placed.sort((a, b) => a.at - b.at).map(p => p.i)];
  })
) as Record<PuzzleKind, number[]>;

/** Picks from this many of the easiest positions you haven't seen, so that no two rounds are the same. */
const REACH = 2;

/** A round of puzzles, easiest unseen ones first. Returns the new list of seen ones too. */
export function round(
  id: Exclude<DrillId, 'mistakes'>,
  seen: number[],
  random: () => number = Math.random
): { puzzles: Puzzle[]; ids: PuzzleId[]; seen: number[] } {
  const shuffle = <T>(list: T[]) => list.map(x => [random(), x] as const).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  // A mixed round numbers its positions kind by kind: 1000 for each kind, plus the position.
  const all: { key: number; id: PuzzleId }[] =
    id === 'mixed' ? KINDS.flatMap((kind, k) => LADDER[kind].map(i => ({ key: k * 1000 + i, id: [kind, i] as PuzzleId }))) : LADDER[id].map(i => ({ key: i, id: [id, i] }));
  const pick = (from: typeof all, count: number) => {
    const fresh = from.filter(p => !seen.includes(p.key));
    const again = shuffle(from.filter(p => seen.includes(p.key)));
    return [...shuffle(fresh.slice(0, count * REACH)).slice(0, count), ...again].slice(0, count);
  };
  // Mixed: one of each kind, so that you have to work out what to look for.
  const picked = id === 'mixed' ? shuffle(KINDS.flatMap(kind => pick(all.filter(p => p.id[0] === kind), 1))).slice(0, ROUND) : pick(all, ROUND);
  const keys = picked.map(p => p.key);
  const used = [...seen.filter(k => !keys.includes(k)), ...keys];
  return {
    puzzles: picked.map(p => puzzle(...p.id)),
    ids: picked.map(p => p.id),
    // Once everything has been seen, start over with this round.
    seen: all.every(p => used.includes(p.key)) ? keys : used
  };
}
