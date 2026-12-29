/* Why one move is better than another: what is different on the board afterwards. Every claim is checked on both positions. */
import { Chess, type Color, type Move, type Square } from 'chess.js';
import { NAME, captureGain, moveFrom, other, playUci, toUci } from './board-facts.ts';
import { covers, middleCovered, newGuard, reach, type Reason, type ReasonKind } from './reasons.ts';

const COUNT = ['none', 'one', 'two', 'three', 'all four'];

/** Reasons that hold for many moves at once, so they don't say why this one is better. */
const VAGUE: ReasonKind[] = ['develop', 'reach', 'check'];

function after(fen: string, move: Move): Chess {
  const chess = new Chess(fen);
  playUci(chess, toUci(move));
  return chess;
}

/** Squares the piece can go to: the ones it covers, without those its own side stands on. */
const roam = (position: Chess, square: Square, color: Color) => covers(position, square, color).filter(s => position.get(s)?.color !== color).length;

/** The d or e pawn, still at home, that the piece now stands in front of. `shuts` when that also leaves a bishop at home with no move. */
function blockedPawn(position: Chess, move: Move): { pawn: Square; shuts: boolean } | null {
  const [home, front, back] = move.color === 'w' ? ['2', '3', '1'] : ['7', '6', '8'];
  const file = move.to[0];
  if (move.piece === 'p' || !'de'.includes(file) || move.to[1] !== front) return null;
  const pawn = (file + home) as Square;
  const there = position.get(pawn);
  if (there?.type !== 'p' || there.color !== move.color) return null;
  const corner = ((file === 'e' ? 'f' : 'c') + back) as Square;
  const bishop = position.get(corner);
  return { pawn, shuts: bishop?.type === 'b' && bishop.color === move.color && roam(position, corner, move.color) === 0 };
}

/** A queen, rook or bishop of ours that loses three squares or more because the piece now stands in its way. A queen at home is in no hurry, so she doesn't count. */
function inTheWay(chess: Chess, position: Chess, move: Move): Square | null {
  for (const type of ['q', 'r', 'b'] as const)
    for (const square of position.findPiece({ type, color: move.color }))
      if (square !== move.to && !(type === 'q' && /d[18]/.test(square)) && chess.get(square)?.type === type && reach(position, square, move.color) <= reach(chess, square, move.color) - 3) return square;
  return null;
}

/** Where a pawn of theirs can step, safely, to attack the piece that just moved. */
function chasedFrom(position: Chess, move: Move): Square | null {
  if ('pk'.includes(move.piece) || position.isCheck()) return null;
  const them = other(move.color);
  for (const step of position.moves({ verbose: true })) {
    if (step.piece !== 'p' || step.captured || step.promotion) continue;
    const next = after(position.fen(), step);
    if (next.attackers(move.to, them).includes(step.to) && !captureGain(next, step.to)) return step.to;
  }
  return null;
}

/** What is wrong with the square of the move played, when the better move doesn't have the same trouble. Follows "it" or "your bishop on e3". */
function drawback(chess: Chess, mine: Move, better: Move): string | null {
  const [now, then] = [after(chess.fen(), mine), after(chess.fen(), better)];
  const blocked = blockedPawn(now, mine);
  if (blocked && !blockedPawn(then, better)) return blocked.shuts ? `shuts in your ${blocked.pawn} pawn and other bishop` : `blocks your ${blocked.pawn} pawn`;
  const behind = inTheWay(chess, now, mine);
  if (behind && !inTheWay(chess, then, better)) return `gets in the way of your ${NAME[now.get(behind)!.type]}`;
  const chaser = chasedFrom(now, mine);
  if (chaser && !chasedFrom(then, better)) return `can be chased away by a pawn moving to ${chaser}`;
  return null;
}

/** What the same piece does better from the other square. Follows "From f4 it". */
function edge(chess: Chess, mine: Move, better: Move): string | null {
  const [now, then] = [after(chess.fen(), mine), after(chess.fen(), better)];
  if (captureGain(then, better.to) > 0) return null;
  const me = mine.color;
  const ward = newGuard(chess, then, better);
  if (ward && !now.attackers(ward, me).includes(mine.to)) return `guards your ${NAME[then.get(ward)!.type]} on ${ward}`;
  const [few, many] = [middleCovered(now, mine.to, me).length, middleCovered(then, better.to, me).length];
  if (many > few) return `covers ${COUNT[many]} of the four middle squares${few ? `, not ${COUNT[few]}` : `. From ${mine.to} it covers none`}`;
  const [less, more] = [roam(now, mine.to, me), roam(then, better.to, me)];
  if (more >= less + 2) return `reaches ${more} squares, not ${less}`;
  return null;
}

/** Says why `better` beats the move played, in full sentences. `reason` and `played` are what each move does on its own, and `slip` is set when the move played was a mistake. Null when nothing simple sets them apart. */
export function whyBetter(fen: string, mineUci: string, betterUci: string, reason: Reason | null, played: Reason | null, slip: boolean): string | null {
  // "It brings out a new bishop" is no reason when the move played did that too.
  const shared = !!reason && !!played && (reason.text === played.text || (reason.kind === 'develop' && played.kind === 'develop' && !reason.text.includes(' and ')));
  const alone = reason && (!shared || slip) ? `It ${reason.text}.` : null;
  if (reason && !shared && !VAGUE.includes(reason.kind)) return alone;
  const chess = new Chess(fen);
  const [mine, better] = [moveFrom(fen, mineUci), moveFrom(fen, betterUci)];
  if (mine.piece === 'p') return alone;
  // When the piece can be taken there, the coach has already said so.
  const wrong = captureGain(after(fen, mine), mine.to) > 0 ? null : drawback(chess, mine, better);
  if (mine.from !== better.from) return [!shared && alone, wrong && `Your ${NAME[mine.piece]} on ${mine.to} ${wrong}.`].filter(Boolean).join(' ') || alone;
  const right = edge(chess, mine, better);
  return [wrong && `On ${mine.to} it ${wrong}.`, right && `From ${better.to} it ${right}.`].filter(Boolean).join(' ') || alone;
}
