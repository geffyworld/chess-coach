/* Why a move is good, in one short phrase read off the board. Says nothing when no simple fact explains it. */
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import {
  NAME, VALUE, atHome, between, captureGain, gainOf, hasMate, isEndgame, isFree, isPassed, kingRoom, other, material, moveFrom, passTurn, playUci, prizes
} from './board-facts.ts';
import { tactic, type TacticKind } from './tactics.ts';

export type ReasonKind =
  | TacticKind | 'mate' | 'promote' | 'back' | 'win' | 'stop' | 'castle' | 'save' | 'swap' | 'develop' | 'centre' | 'attack' | 'box' | 'run' | 'king' | 'check' | 'line' | 'reach' | 'answer'
  | 'guard' | 'open' | 'air' | 'keep' | 'pair' | 'push' | 'offer'
  // What a quiet move is for. 'foil' and 'ready' need Stockfish's line, so they come from purpose.ts.
  | 'early' | 'middle' | 'aside' | 'foil' | 'ready';

/** The move before this one. `captured` names the piece it took, when known. */
export interface LastMove {
  uci: string;
  captured: PieceSymbol | boolean | null | undefined;
}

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

/** What the moved piece could win next, with help from the others, and could not before. */
function newPrey(chess: Chess, position: Chess, move: Move): Square | null {
  const flipped = captureGain(position, move.to) > 0 ? null : passTurn(position.fen());
  if (!flipped) return null;
  return prizes(new Chess(flipped)).find(p => position.attackers(p.square, move.color).includes(move.to) && !captureGain(chess, p.square))?.square ?? null;
}

/** The squares that the piece on `square` covers. */
export function covers(chess: Chess, square: Square, color: Color): Square[] {
  const found: Square[] = [];
  for (const file of 'abcdefgh') for (let row = 1; row <= 8; row++) if (chess.attackers((file + row) as Square, color).includes(square)) found.push((file + row) as Square);
  return found;
}

/** How many squares the piece on `square` covers. */
export const reach = (chess: Chess, square: Square, color: Color): number => covers(chess, square, color).length;

/** Which of the four middle squares it covers. */
export const middleCovered = (chess: Chess, square: Square, color: Color): Square[] => covers(chess, square, color).filter(s => /[de][45]/.test(s));

/** Nothing stands between the king and a rook that may still castle. */
const mayCastle = (chess: Chess, color: Color): boolean => {
  const row = color === 'w' ? '1' : '8';
  const rights = chess.getCastlingRights(color);
  const empty = (files: string) => [...files].every(f => !chess.get((f + row) as Square));
  return (rights.k && empty('fg')) || (rights.q && empty('bcd'));
};

/** What a knight or bishop does from its first square. Follows "brings out a new knight". */
function firstJob(chess: Chess, position: Chess, move: Move): string {
  if (captureGain(position, move.to) > 0) return '';
  if (!mayCastle(chess, move.color) && mayCastle(position, move.color)) return ' and clears the way to castle';
  const middle = middleCovered(position, move.to, move.color);
  return middle.length ? ` and covers ${middle.join(' and ')} in the middle` : '';
}

/** Taking back on the square where they just captured: what the whole trade came to, or null if the piece they took isn't known. */
export function takingBack(chess: Chess, move: Move, last?: LastMove): { net: number | null } | null {
  if (!last?.captured || !move.captured || last.uci.slice(2, 4) !== move.to) return null;
  return { net: typeof last.captured === 'string' ? gainOf(chess, move) - VALUE[last.captured] : null };
}

/** A teammate that they attack at least as often as we guard it, and that this move guards once more. */
export function newGuard(chess: Chess, position: Chess, move: Move): Square | null {
  const them = other(move.color);
  const found = position
    .board()
    .flat()
    .map(p => p!)
    .filter(p => p && p.color === move.color && p.type !== 'k' && p.square !== move.to)
    .filter(p => position.attackers(p.square, move.color).includes(move.to) && !chess.attackers(p.square, move.color).includes(move.from))
    .filter(p => position.attackers(p.square, them).length >= chess.attackers(p.square, move.color).length && position.attackers(p.square, them).length > 0)
    .sort((a, b) => VALUE[b.type] - VALUE[a.type]);
  return found[0]?.square ?? null;
}

/** A knight or bishop of ours that nothing guarded, that they don't attack yet, and that this move guards. */
function earlyGuard(chess: Chess, position: Chess, move: Move): Square | null {
  const them = other(move.color);
  const found = [...position.findPiece({ type: 'n', color: move.color }), ...position.findPiece({ type: 'b', color: move.color })];
  return found.find(s => s !== move.to && !chess.attackers(s, move.color).length && !position.attackers(s, them).length && position.attackers(s, move.color).includes(move.to)) ?? null;
}

/** Their bishop, rook or queen that our king shared a line with, until this step. */
function linedWith(chess: Chess, king: Square, them: Color): Square | null {
  const big = (['q', 'r', 'b'] as PieceSymbol[]).flatMap(type => chess.findPiece({ type, color: them }));
  return (
    big.find(s => {
      const straight = s[0] === king[0] || s[1] === king[1];
      const type = chess.get(s)!.type;
      if (!straight && !between(s, king).length) return false;
      return type === 'q' || (type === 'r') === straight ? between(s, king).filter(x => chess.get(x)).length === 1 : false;
    }) ?? null
  );
}

/** A bishop, rook or queen of ours that sees at least three more squares because this move got out of its way. */
function opened(chess: Chess, position: Chess, move: Move): PieceSymbol | null {
  for (const type of ['b', 'r', 'q'] as PieceSymbol[])
    for (const square of position.findPiece({ type, color: move.color }))
      if (square !== move.to && reach(position, square, move.color) >= reach(chess, square, move.color) + 3) return type;
  return null;
}

/** A knight or bishop of theirs that could have come to a square this pawn now covers. */
function keptOut(fen: string, chess: Chess, position: Chess, move: Move): { type: PieceSymbol; square: Square } | null {
  const flipped = move.piece === 'p' ? passTurn(fen) : null;
  if (!flipped) return null;
  const visitor = new Chess(flipped)
    .moves({ verbose: true })
    .find(m => 'nb'.includes(m.piece) && !m.captured && position.attackers(m.to, move.color).includes(move.to) && !chess.attackers(m.to, move.color).some(s => chess.get(s)!.type === 'p'));
  return visitor ? { type: visitor.piece, square: visitor.to } : null;
}

const middle = (s: string) => Math.max(Math.abs('abcdefgh'.indexOf(s[0]) - 3.5), Math.abs(Number(s[1]) - 4.5));
const apart = (a: string, b: string) => Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(Number(a[1]) - Number(b[1])));

/** Their pawn that this pawn newly attacks, or that it now stands in front of. */
function pawnPlay(position: Chess, move: Move): { attacks: boolean; square: Square } | null {
  if (move.piece !== 'p' || move.promotion) return null;
  const them = other(move.color);
  const theirs = position.findPiece({ type: 'p', color: them });
  const hit = theirs.find(s => position.attackers(s, move.color).includes(move.to));
  if (hit) return { attacks: true, square: hit };
  const front = (move.to[0] + (Number(move.to[1]) + (move.color === 'w' ? 1 : -1))) as Square;
  return theirs.includes(front) ? { attacks: false, square: front } : null;
}

/** A guarded piece of ours that newly faces one of theirs of the same kind, so that they may swap. */
function offers(chess: Chess, position: Chess, move: Move): PieceSymbol | null {
  if (!'qr'.includes(move.piece) || captureGain(position, move.to) > 0 || !position.attackers(move.to, move.color).length) return null;
  const facing = position.findPiece({ type: move.piece, color: other(move.color) }).some(s => position.attackers(s, move.color).includes(move.to) && !chess.attackers(s, move.color).includes(move.from));
  return facing ? move.piece : null;
}

/** A pawn of the side to move can become a queen at once without being taken. */
const queens = (chess: Chess): boolean =>
  chess.moves({ verbose: true }).some(m => {
    if (m.promotion !== 'q') return false;
    chess.move(m.san);
    const safe = !captureGain(chess, m.to);
    chess.undo();
    return safe;
  });

/** The same reason told about the other side. */
export const theirReason = ({ text }: Reason): string =>
  text
    .replace(/, which helps[^.]*/, '')
    .replace(/\b(their|your|you are|you come|you lose|helps you|they must)\b/g, m => ({ their: 'your', your: 'their', 'you are': 'they are', 'you come': 'they come', 'you lose': 'they lose', 'helps you': 'helps them', 'they must': 'you must' })[m]!);

/** Moves with a plain reason of their own, which may hide a lesson worth hearing too. */
const PLAIN: ReasonKind[] = ['win', 'back', 'swap', 'save', 'answer', 'castle'];

export function reasonFor(fen: string, uci: string, winning = false, last?: LastMove): Reason | null {
  const reason = plainReason(fen, uci, winning, last);
  const idea = reason && PLAIN.includes(reason.kind) ? tactic(fen, moveFrom(fen, uci)) : null;
  return idea ? { ...reason!, text: `${reason!.text}. It also ${idea.text}` } : reason;
}

function plainReason(fen: string, uci: string, winning: boolean, last?: LastMove): Reason | null {
  const chess = new Chess(fen);
  const me = chess.turn();
  const position = new Chess(fen);
  const move = playUci(position, uci);
  const say = (kind: ReasonKind, text: string): Reason => ({ kind, text });
  const gain = move.captured ? gainOf(chess, move) : 0;

  if (position.isCheckmate()) return say('mate', 'is checkmate');
  if (position.isStalemate()) return null;
  if (move.promotion && !captureGain(position, move.to)) return say('promote', `turns your pawn into a ${NAME[move.promotion]}`);
  const back = takingBack(chess, move, last);
  if (back && back.net !== null && back.net <= 0) return say('back', back.net === 0 ? 'takes back, so nothing is lost' : 'takes back, so you lose less');
  if (back) return say('back', back.net ? 'takes back, and you come out ahead' : 'takes back what they took');
  if (gain > 0) return say('win', isFree(chess, move) ? `wins the ${NAME[move.captured!]} for free` : `takes the ${NAME[move.captured!]}, and you come out ahead`);
  const idea = tactic(fen, move);
  if (idea?.kind === 'fork') return say('fork', idea.text);
  if (chess.isCheck()) {
    if (move.captured && move.piece !== 'k') return say('answer', 'takes the piece that gives check');
    return say('answer', move.piece === 'k' ? 'moves your king out of check' : 'blocks the check');
  }
  const flipped = passTurn(fen);
  if (flipped && hasMate(flipped) && !position.isCheck() && !hasMate(position.fen())) return say('stop', 'stops their checkmate');
  if (flipped && !position.isCheck() && queens(new Chess(flipped)) && !queens(position)) return say('stop', 'stops their pawn from becoming a queen');
  const rescue = saved(fen, move);
  if (rescue) return say('save', howSaved(fen, move, rescue.from));
  if (move.isKingsideCastle() || move.isQueensideCastle()) return say('castle', 'tucks your king away and brings a rook into the game');
  if (move.captured && gain === 0 && VALUE[move.captured] === VALUE[move.piece]) {
    const names = move.captured === move.piece ? `${NAME[move.piece]}s` : `your ${NAME[move.piece]} for their ${NAME[move.captured]}`;
    return say('swap', `swaps ${names}${move.captured !== 'p' && material(chess, me) >= 3 ? ', which helps you because you are ahead' : ''}`);
  }
  if (winning && !position.isCheckmate()) {
    const flippedNow = passTurn(fen);
    const before = flippedNow ? kingRoom(new Chess(flippedNow)) : 9;
    const after = kingRoom(position);
    if (after < before) return say('box', !after ? 'leaves their king nowhere to go' : after <= 3 ? `leaves their king only ${after} ${after === 1 ? 'square' : 'squares'}` : 'takes squares away from their king');
  }
  if (idea) return say(idea.kind, idea.text);
  const target = newTarget(chess, position, move);
  if (target) return say('attack', `attacks their ${NAME[position.get(target)!.type]} on ${target}`);
  if (chess.moveNumber() <= 12 && atHome(chess, me).includes(move.from)) return say('develop', `brings out a new ${NAME[move.piece]}${firstJob(chess, position, move)}`);
  if (takesCentre(chess, move)) {
    const wing = move.from[0] === 'e' ? 'f' : 'c';
    const row = me === 'w' ? '1' : '8';
    const bishop = position.get((wing + row) as Square);
    const opened = '27'.includes(move.from[1]) && bishop?.type === 'b' && bishop.color === me;
    return say('centre', `puts a pawn in the middle of the board${opened ? ' and opens a path for a bishop' : ''}`);
  }
  const offer = offers(chess, position, move);
  if (offer) return say('offer', `offers to swap ${NAME[offer]}s${material(chess, me) >= 3 ? ', which helps you because you are ahead' : ''}`);
  const protege = newGuard(chess, position, move);
  if (protege && !captureGain(position, move.to)) return say('guard', `guards your ${NAME[position.get(protege)!.type]} on ${protege}`);
  const prey = newPrey(chess, position, move);
  if (prey) return say('attack', `attacks their ${NAME[position.get(prey)!.type]} on ${prey}`);
  const row = Number(move.to[1]);
  if (isPassed(position, move.to) && !captureGain(position, move.to) && (isEndgame(chess) || (me === 'w' ? row >= 5 : row <= 4))) return say('run', 'takes your pawn closer to becoming a queen');
  if (move.piece === 'k' && isEndgame(chess) && !chess.isCheck()) {
    if (middle(move.to) < middle(move.from)) return say('king', 'brings your king towards the middle');
    const pawns = chess.findPiece({ type: 'p', color: 'w' }).concat(chess.findPiece({ type: 'p', color: 'b' }));
    const nearest = (s: string) => Math.min(...pawns.map(p => apart(p, s)));
    if (pawns.length && nearest(move.to) < nearest(move.from)) return say('king', 'brings your king closer to the pawns');
  }
  if (move.piece === 'r' && !isEndgame(chess) && !chess.board().flat().some(p => p?.type === 'p' && p.square[0] === move.to[0]) && move.from[0] !== move.to[0])
    return say('line', 'puts the rook on a line with no pawns in its way');
  if (move.piece === 'r' && !isEndgame(chess) && position.findPiece({ type: 'r', color: me }).some(s => s !== move.to && position.attackers(s, me).includes(move.to)) && !chess.attackers(move.from, me).some(s => chess.get(s)!.type === 'r'))
    return say('pair', 'joins your rooks, so they guard each other');
  if (move.san.endsWith('+')) return say('check', 'gives check, so they must answer it first');
  if (move.piece === 'p' && chess.moveNumber() >= 8 && !Object.values(chess.getCastlingRights(me)).some(Boolean)) {
    const king = chess.findPiece({ type: 'k', color: me })[0];
    const shut = (c: Chess) => {
      const turned = c.turn() === me ? c : passTurn(c.fen()) && new Chess(passTurn(c.fen())!);
      return turned ? kingRoom(turned) === 0 : false;
    };
    if (king[1] === (me === 'w' ? '1' : '8') && apart(king, move.to) <= 2 && shut(chess) && !shut(position)) return say('air', 'gives your king a way out');
  }
  if (move.piece === 'k' && !isEndgame(chess)) {
    const line = linedWith(chess, move.from, other(me));
    if (line && !linedWith(position, move.to, other(me))) return say('aside', `steps your king out of line with their ${NAME[chess.get(line)!.type]} on ${line}`);
  }
  const ward = captureGain(position, move.to) ? null : earlyGuard(chess, position, move);
  if (ward) return say('early', `guards your ${NAME[position.get(ward)!.type]} on ${ward} before anything attacks it`);
  const slider = opened(chess, position, move);
  if (slider && !captureGain(position, move.to)) return say('open', `opens a line for your ${NAME[slider]}`);
  const play = captureGain(position, move.to) ? null : pawnPlay(position, move);
  if (play) return say('push', play.attacks ? `challenges their pawn on ${play.square}` : `stops their pawn on ${play.square} from moving up`);
  if (move.piece === 'r' && move.from[0] !== move.to[0]) {
    const facing = (['k', 'q'] as PieceSymbol[]).find(type => position.findPiece({ type, color: other(me) }).some(s => s[0] === move.to[0] && between(move.to, s).filter(x => position.get(x)).length <= 2));
    if (facing) return say('line', `lines your rook up with their ${NAME[facing]}`);
  }
  const held = captureGain(position, move.to) || move.piece === 'k' ? [] : middleCovered(position, move.to, me).filter(s => !chess.attackers(s, me).includes(move.from));
  if (move.piece === 'p' && held.length) {
    const own = position.get(held[0]);
    return say('middle', own?.color === me ? `backs up your ${NAME[own.type]} on ${held[0]} in the middle` : `fights for ${held[0]} in the middle`);
  }
  const guest = keptOut(fen, chess, position, move);
  if (guest && !captureGain(position, move.to)) return say('keep', `keeps their ${NAME[guest.type]} off ${guest.square}`);
  if (held.length && held.length + 1 > middleCovered(chess, move.from, me).length) return say('middle', `covers ${held.join(' and ').replace(/ and (?=.* and )/g, ', ')} in the middle`);
  if ('nbrq'.includes(move.piece) && !captureGain(position, move.to) && reach(position, move.to, me) >= reach(chess, move.from, me) + 2)
    return say('reach', `gives your ${NAME[move.piece]} more to do: it covers ${reach(position, move.to, me)} squares, not ${reach(chess, move.from, me)}`);
  if ('nbq'.includes(move.piece) && !captureGain(position, move.to) && middle(move.to) <= 1.5 && middle(move.to) < middle(move.from))
    return say('reach', `brings your ${NAME[move.piece]} to the middle of the board`);
  return null;
}
