/* What a quiet move is for, what they would like to do next, and the question that finds such a move. Plans come from Stockfish's own lines, and every claim is checked on the board. */
import { Chess, type Move, type Square } from 'chess.js';
import { NAME, captureGain, gainOf, moveFrom, passTurn, playUci, say } from './board-facts.ts';
import type { Engine, Line } from './engine.ts';
import { covers, reasonFor, theirReason, type LastMove, type Reason, type ReasonKind } from './reasons.ts';

/** What they would do next if you did nothing. */
export interface Plan {
  move: string;
  /** The move that the first one prepares, when that is the point of it. */
  then: string | null;
  kind: ReasonKind;
  /** "bishop to g4, which pins your knight on f3 to the queen behind it" */
  text: string;
}

export interface Purpose extends Reason {
  /** What else it does, such as "stops their plan". Follows "It also". */
  also?: string;
}

/** Reasons that hold for many moves at once, or only by chance, so that a deeper one is worth more. */
const SOFT: ReasonKind[] = ['reach', 'open', 'keep', 'check', 'middle', 'push', 'pair'];
/** Plans of theirs that are worth knowing about. Bringing out a piece or castling needs no answer. */
const TELLING: ReasonKind[] = ['attack', 'fork', 'threaten', 'pin', 'stuck', 'skewer', 'uncover', 'unguard', 'push', 'run', 'line', 'offer', 'swap'];

const name = (move: Move) => say(move).replace(/, check(mate)?$/, '');
/** Only the first thing a reason says, short enough to follow the name of a move. */
function first(reason: Reason, move: Move): Reason {
  if (reason.kind === 'win' && move.captured === 'p') return { kind: 'win', text: 'wins a pawn' };
  if (reason.kind === 'win') return { kind: 'win', text: reason.text.endsWith('free') ? reason.text : 'wins material' };
  const text = reason.text.split('. ')[0];
  return { kind: reason.kind, text: reason.kind === 'develop' || reason.kind === 'centre' ? text.split(' and ')[0] : text };
}

function after(fen: string, uci: string): Chess {
  const chess = new Chess(fen);
  playUci(chess, uci);
  return chess;
}

function legal(fen: string, uci: string): Move | null {
  try {
    return moveFrom(fen, uci);
  } catch {
    return null;
  }
}

const waiting = new WeakMap<Engine, { fen: string; line: Promise<Line | null> }>();

/** Their best line if you could skip your move. Kept for the position at hand, since help before and after a move both need it. */
export function ifYouWait(engine: Engine, fen: string): Promise<Line | null> {
  const known = waiting.get(engine);
  if (known?.fen === fen) return known.line;
  const flipped = passTurn(fen);
  const line = !flipped || new Chess(flipped).isGameOver() ? Promise.resolve(null) : engine.search(flipped, { depth: 10, movetime: 800 }).then(found => found[0] ?? null);
  waiting.set(engine, { fen, line });
  // A search that failed is asked for again.
  line.catch(() => waiting.delete(engine));
  return line;
}

/** The point of the second move of a plan, when the first one made it possible and you have done nothing about it. */
function followUp(fen: string, uci: string, next: string | undefined): { move: Move; reason: Reason } | null {
  if (!next) return null;
  const position = after(fen, uci);
  const ignored = position.isGameOver() ? null : passTurn(position.fen());
  const move = ignored && legal(ignored, next);
  if (!ignored || !move || move.san.endsWith('#')) return null;
  const found = reasonFor(ignored, next);
  if (!found || captureGain(after(ignored, next), move.to) > 0) return null;
  const reason = first(found, move);
  const early = legal(fen, next);
  const before = early && reasonFor(fen, next);
  return before && first(before, early).text === reason.text ? null : { move, reason };
}

/** Reads their plan off their best line, from a position where it is their turn. Null when there is nothing in it to watch for, or when it is a threat already. */
export function readPlan(fen: string, pv: string[]): Plan | null {
  const move = legal(fen, pv[0]);
  if (!move || move.san.endsWith('#') || (move.captured && gainOf(new Chess(fen), move) > 0)) return null;
  const reason = reasonFor(fen, pv[0]);
  if (reason && TELLING.includes(reason.kind)) return { move: pv[0], then: null, kind: reason.kind, text: `${name(move)}, which ${theirReason(first(reason, move))}` };
  const next = followUp(fen, pv[0], pv[2]);
  if (!next || !(next.reason.kind === 'win' || (TELLING.includes(next.reason.kind) && next.reason.kind !== 'push'))) return null;
  return { move: pv[0], then: pv[2], kind: next.reason.kind, text: `${name(move)}, then ${name(next.move)}, which ${theirReason(next.reason)}` };
}

/** How your move spoils their plan, or null if the plan still works. */
function foils(fen: string, uci: string, plan: Plan): string | null {
  const position = after(fen, uci);
  if (position.isCheck() || position.isGameOver()) return null;
  const mine = moveFrom(fen, uci);
  const theirs = moveFrom(passTurn(fen)!, plan.move);
  const stops = 'stops their plan';
  // They may still play it, but it no longer does what it was for.
  const blunts = 'takes the sting out of their plan';
  if (!legal(position.fen(), plan.move)) return stops;
  const loss = (start: string) => captureGain(after(start, plan.move), theirs.to);
  if (loss(position.fen()) > loss(passTurn(fen)!)) return stops;
  if (plan.then) return followUp(position.fen(), plan.move, plan.then)?.reason.kind === plan.kind ? null : blunts;
  const still = reasonFor(position.fen(), plan.move);
  if (still && !SOFT.includes(still.kind)) return null;
  return plan.kind === 'attack' && plan.text.endsWith(` on ${mine.from}`) ? `gets away before ${name(theirs)} can attack it` : still?.kind === plan.kind ? null : blunts;
}

/** What your move prepares, from Stockfish's own follow-up. */
function prepares(fen: string, pv: string[], clearly: boolean): Reason | null {
  const next = followUp(fen, pv[0], pv[2]);
  if (!next || next.reason.kind === 'reach' || next.reason.kind === 'check') return null;
  const { move, reason } = next;
  // A small gain two moves from now is only worth a word when nothing better can be said.
  if ((clearly || move.from !== pv[0].slice(2, 4)) && (SOFT.includes(reason.kind) || reason.kind === 'early')) return null;
  if (reason.kind === 'castle') return { kind: 'ready', text: 'gets ready to castle' };
  if (move.from === pv[0].slice(2, 4) && !move.captured) return { kind: 'ready', text: `heads for ${move.to}, where it ${reason.text}` };
  return { kind: 'ready', text: `gets ready for ${name(move)}, which ${reason.text}` };
}

/** Why the first move of `pv` is worth playing. `shown` when their plan is already on the card. */
export function purpose(fen: string, pv: string[], winning = false, last?: LastMove, plan: Plan | null = null, shown = false): Purpose | null {
  const base = reasonFor(fen, pv[0], winning, last);
  const foil = plan && foils(fen, pv[0], plan);
  const stop = foil && (foil.endsWith('their plan') && !shown ? `${foil}: ${plan.text}` : foil);
  if (base && !SOFT.includes(base.kind)) return stop && !base.text.includes('. ') ? { ...base, also: stop } : base;
  if (stop) return { kind: 'foil', text: stop };
  const coming = new Chess(fen).isCheck() ? null : prepares(fen, pv, !!base);
  // Two small reasons say more than one.
  if (base && coming && base.kind !== 'check' && !(base.kind === 'open' && coming.text.includes('brings out'))) return { ...base, also: coming.text };
  return coming ?? base;
}

/** "It guards your pawn on e4. It also stops their plan." */
export const whole = (reason: Purpose): Reason => ({ kind: reason.kind, text: reason.also ? `${reason.text}. It also ${reason.also}` : reason.text });

/** No other knight, bishop, rook or queen of yours has fewer squares to go to. */
function laziest(fen: string, square: Square): boolean {
  const chess = new Chess(fen);
  const me = chess.turn();
  const room = (from: Square) => covers(chess, from, me).filter(s => chess.get(s)?.color !== me).length;
  const pieces = chess.board().flat().filter(p => p && p.color === me && 'nbrq'.includes(p.type)).map(p => p!.square);
  return pieces.length > 1 && pieces.includes(square) && pieces.every(p => room(p) >= room(square));
}

/** Reasons that are about giving the piece itself more to do. */
const WORK: ReasonKind[] = ['reach', 'middle', 'line', 'pair'];

/** The question that leads to a quiet move, and the same habit as a line to remember. Null when the move has a habit of its own. */
export function quietHabit(fen: string, move: Move, reason: Reason | null): { ask: string; line: string } | null {
  if (move.captured || move.san.endsWith('+')) return null;
  switch (reason?.kind) {
    case 'foil':
      return { ask: 'What would they like to do next?', line: 'Spoil their next move' };
    case 'keep':
      return { ask: 'Which square would they like to use?', line: 'Take their best squares away' };
    case 'aside':
      return { ask: 'Is your king in line with a big piece?', line: 'Step aside early' };
    case 'early':
      return { ask: 'Which of your pieces has no guard?', line: 'Guard it before they come' };
  }
  if ((!reason || WORK.includes(reason.kind) || reason.kind === 'ready') && laziest(fen, move.from)) return { ask: 'Which piece is doing the least?', line: 'Wake your laziest piece' };
  if (reason?.kind === 'ready') return { ask: 'What would you like to play next?', line: 'Plan two moves, not one' };
  if (reason?.kind === 'middle' && move.piece === 'p') return { ask: 'Can a pawn fight for the middle?', line: 'Fight for the middle' };
  if (reason && WORK.includes(reason.kind)) return { ask: `Can your ${NAME[move.piece]} do more?`, line: 'Give every piece a job' };
  return null;
}

/** Aims that give away a trick you should find yourself, or that the question has already said. */
const SECRET: ReasonKind[] = ['mate', 'fork', 'threaten', 'pin', 'stuck', 'skewer', 'uncover', 'unguard', 'win', 'back', 'answer', 'promote', 'check', 'stop'];

/** The idea of a move without the move: "guard your pawn on e4". Null when it would give too much away. */
export function aimOf(reason: Purpose | null): string | null {
  if (!reason || SECRET.includes(reason.kind)) return null;
  if (reason.kind === 'foil' && reason.text.endsWith('their plan')) return reason.text.startsWith('stops') ? 'stop that before it happens' : 'take the sting out of that';
  if (reason.kind === 'centre' && !reason.text.includes(' and ')) return 'hold the middle, where pieces reach the most squares';
  let text = reason.text.split('. ')[0];
  // The question has already asked for a new piece, or a pawn in the middle.
  if (reason.kind === 'develop' || reason.kind === 'centre') text = text.split(' and ').slice(1).join(' and ');
  return text ? text.replace(/^(\w+?)s\b/, '$1').replace(/ and (clear|cover|open|bring)s\b/g, ' and $1') : null;
}

