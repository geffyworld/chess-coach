/* Why a move is good, in one short phrase read off the board. Says nothing when no simple fact explains it. */
import { Chess, type Color, type Move, type Square } from 'chess.js';
import {
  NAME, VALUE, atHome, between, captureGain, forkTargets, gainOf, hasMate, isEndgame, isFree, isPassed, kingRoom, material, passTurn, playUci, prizes
} from './board-facts.ts';

export type ReasonKind =
  | 'mate' | 'promote' | 'win' | 'fork' | 'stop' | 'castle' | 'save' | 'swap' | 'develop' | 'centre' | 'attack' | 'box' | 'run' | 'king' | 'check' | 'line' | 'reach' | 'answer';

export interface Reason {
  kind: ReasonKind;
  /** Follows "It" or "This", such as "guards your pawn on e4". */
  text: string;
}

const isCentre = (move: Move) => move.piece === 'p' && 'de'.includes(move.to[0]) && '45'.includes(move.to[1]) && !move.captured;
/** A pawn that steps into the middle of the board early in the game. */
export const takesCentre = (chess: Chess, move: Move) => chess.moveNumber() <= 6 && isCentre(move);

/** The other side can no longer win anything on `square`, whatever they answer to a check. */
function safeAfter(position: Chess, square: Square): boolean {
  if (!position.isCheck()) return captureGain(position, square) === 0;
  return position.moves({ verbose: true }).every(answer => {
    if (answer.to === square) return false;
    position.move(answer.san);
    const theirs = passTurn(position.fen());
    position.undo();
    // A check on us in reply is too tangled to promise anything.
    return theirs !== null && captureGain(new Chess(theirs), square) === 0;
  });
}

/** Pieces and pawns of ours that they could win if we passed, and that this move makes safe. */
export function saved(fen: string, move: Move): { from: Square; to: Square } | null {
  const flipped = passTurn(fen);
  if (!flipped) return null;
  const position = new Chess(fen);
  position.move(move.san);
  const danger = prizes(new Chess(flipped));
  if (!danger.length) return null;
  const { square, gain } = danger[0];
  const to = square === move.from ? move.to : square;
  // Saving one thing while losing another is no rescue.
  if (!safeAfter(position, to) || (!position.isCheck() && prizes(position).some(p => p.gain >= gain))) return null;
  return { from: square, to };
}

function howSaved(fen: string, move: Move, square: Square): string {
  const chess = new Chess(fen);
  const me = chess.turn();
  const piece = `your ${NAME[chess.get(square)!.type]}`;
  if (square === move.from) return `moves ${piece} to safety`;
  const them: Color = me === 'w' ? 'b' : 'w';
  const attackers = chess.attackers(square, them);
  if (move.captured && attackers.includes(move.to)) return `takes the ${NAME[move.captured]} that was attacking ${piece}`;
  const position = new Chess(fen);
  position.move(move.san);
  const line = attackers.find(a => 'brq'.includes(chess.get(a)!.type) && between(a, square).includes(move.to));
  if (line) return `blocks their ${NAME[chess.get(line)!.type]}'s path to ${piece} on ${square}`;
  if (position.attackers(square, me).length > chess.attackers(square, me).length) return `guards ${piece} on ${square}`;
  return `keeps ${piece} on ${square} safe`;
}

/** What the moved piece newly attacks: a bigger piece, or one that nobody guards. */
function newTarget(chess: Chess, position: Chess, move: Move): Square | null {
  const type = move.promotion ?? move.piece;
  if (type === 'k' || captureGain(position, move.to) > 0) return null;
  const them = position.turn();
  const targets = position
    .board()
    .flat()
    .filter(p => p && p.color === them && p.type !== 'k' && p.type !== 'p' && position.attackers(p.square, move.color).includes(move.to))
    .map(p => p!)
    .filter(p => !chess.attackers(p.square, move.color).includes(move.from))
    .filter(p => VALUE[p.type] > VALUE[type] || !position.attackers(p.square, them).length)
    .sort((a, b) => VALUE[b.type] - VALUE[a.type]);
  return targets[0]?.square ?? null;
}

/** How many squares the piece on `square` covers. */
function reach(chess: Chess, square: Square, color: Color): number {
  let count = 0;
  for (const file of 'abcdefgh') for (let row = 1; row <= 8; row++) if (chess.attackers((file + row) as Square, color).includes(square)) count++;
  return count;
}

export function reasonFor(fen: string, uci: string, winning = false): Reason | null {
  const chess = new Chess(fen);
  const me = chess.turn();
  const position = new Chess(fen);
  const move = playUci(position, uci);
  const say = (kind: ReasonKind, text: string): Reason => ({ kind, text });
  const gain = move.captured ? gainOf(chess, move) : 0;

  if (position.isCheckmate()) return say('mate', 'is checkmate');
  if (position.isStalemate()) return null;
  if (move.promotion && !captureGain(position, move.to)) return say('promote', `turns your pawn into a ${NAME[move.promotion]}`);
  if (gain > 0) return say('win', isFree(chess, move) ? `wins the ${NAME[move.captured!]} for free` : `takes the ${NAME[move.captured!]}, and you come out ahead`);
  const targets = forkTargets(position, move.to);
  if (targets.length) return say('fork', `attacks their ${NAME[targets[0]]} and ${NAME[targets[1]]} at the same time`);
  if (chess.isCheck()) {
    if (move.captured && move.piece !== 'k') return say('answer', 'takes the piece that gives check');
    return say('answer', move.piece === 'k' ? 'moves your king out of check' : 'blocks the check');
  }
  const flipped = passTurn(fen);
  if (flipped && hasMate(flipped) && !position.isCheck() && !hasMate(position.fen())) return say('stop', 'stops their checkmate');
  const rescue = saved(fen, move);
  if (rescue) return say('save', howSaved(fen, move, rescue.from));
  if (move.isKingsideCastle() || move.isQueensideCastle()) return say('castle', 'tucks your king away and brings a rook into the game');
  if (move.captured && gain === 0 && move.captured !== 'p' && material(chess, me) >= 3) return say('swap', 'swaps pieces, which helps you because you are ahead');
  if (winning && !position.isCheckmate()) {
    const flippedNow = passTurn(fen);
    const before = flippedNow ? kingRoom(new Chess(flippedNow)) : 9;
    const after = kingRoom(position);
    if (after < before) return say('box', after ? `leaves their king only ${after} ${after === 1 ? 'square' : 'squares'}` : 'leaves their king nowhere to go');
  }
  const target = newTarget(chess, position, move);
  if (target) return say('attack', `attacks their ${NAME[position.get(target)!.type]} on ${target}`);
  if (chess.moveNumber() <= 12 && atHome(chess, me).includes(move.from)) return say('develop', `brings out a new ${NAME[move.piece]}`);
  if (takesCentre(chess, move)) {
    const wing = move.from[0] === 'e' ? 'f' : 'c';
    const row = me === 'w' ? '1' : '8';
    const bishop = position.get((wing + row) as Square);
    const opened = '27'.includes(move.from[1]) && bishop?.type === 'b' && bishop.color === me;
    return say('centre', `takes space in the centre${opened ? ' and opens a path for a bishop' : ''}`);
  }
  if (isPassed(position, move.to) && isEndgame(chess)) return say('run', 'takes your pawn closer to becoming a queen');
  if (move.piece === 'k' && isEndgame(chess) && !chess.isCheck()) {
    const middle = (s: string) => Math.max(Math.abs('abcdefgh'.indexOf(s[0]) - 3.5), Math.abs(Number(s[1]) - 4.5));
    if (middle(move.to) < middle(move.from)) return say('king', 'brings your king towards the middle');
  }
  if (move.piece === 'r' && !chess.board().flat().some(p => p?.type === 'p' && p.square[0] === move.to[0]) && move.from[0] !== move.to[0])
    return say('line', 'puts the rook on a line with no pawns in its way');
  if (move.san.endsWith('+')) return say('check', 'gives check, so they must answer it first');
  if ('nbrq'.includes(move.piece) && !captureGain(position, move.to) && reach(position, move.to, me) >= reach(chess, move.from, me) + 3)
    return say('reach', `gives your ${NAME[move.piece]} more squares to go to`);
  return null;
}
