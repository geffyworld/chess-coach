/* Facts read straight from the board. The coach may only say things that come from here or from Stockfish. */
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';

export const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export const other = (color: Color): Color => (color === 'w' ? 'b' : 'w');

export function toUci(move: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return move.from + move.to + (move.promotion ?? '');
}

export function playUci(chess: Chess, uci: string): Move {
  return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
}

export function moveFrom(fen: string, uci: string): Move {
  return playUci(new Chess(fen), uci);
}

/** "knight to f3", "bishop takes f7, check" */
export function say(move: Move): string {
  if (move.isKingsideCastle()) return 'castle on the king side';
  if (move.isQueensideCastle()) return 'castle on the queen side';
  // When two pieces of a kind can go there, chess notation names the starting square, so the coach does too.
  const twins = /^[NBRQ][a-h1-8]{1,2}x?[a-h][1-8]/.test(move.san);
  const base = `${NAME[move.piece]}${twins ? ` on ${move.from}` : ''} ${move.captured ? 'takes' : 'to'} ${move.to}`;
  const promoted = move.promotion ? `, becoming a ${NAME[move.promotion]}` : '';
  const ending = move.san.endsWith('#') ? ', checkmate' : move.san.endsWith('+') ? ', check' : '';
  return base + promoted + ending;
}

/** What the side to move gains by starting captures on a square, if both sides capture sensibly. Never below 0. */
export function captureGain(chess: Chess, square: Square): number {
  const target = chess.get(square);
  if (!target || target.color === chess.turn()) return 0;
  const attackers = chess
    .moves({ verbose: true })
    .filter(m => m.to === square)
    .sort((a, b) => VALUE[a.piece] - VALUE[b.piece]);
  if (!attackers.length) return 0;
  return Math.max(0, gainOf(chess, attackers[0]));
}

/** The gain or loss from one capture, counting the captures that follow on the same square. */
export function gainOf(chess: Chess, move: Move): number {
  const won = move.captured ? VALUE[move.captured] : 0;
  chess.move(move.san);
  const lost = captureGain(chess, move.to);
  chess.undo();
  return won - lost;
}

export function material(chess: Chess, color: Color): number {
  let total = 0;
  for (const row of chess.board())
    for (const piece of row)
      if (piece && piece.type !== 'k') total += piece.color === color ? VALUE[piece.type] : -VALUE[piece.type];
  return total;
}

/** Change in material for `color` along a line, measured at the first pause in the captures after `least` moves. */
export function lineGain(fen: string, pv: string[], color: Color, least = 2): number {
  const chess = new Chess(fen);
  const start = material(chess, color);
  for (let i = 0; i < pv.length; i++) {
    playUci(chess, pv[i]);
    const next = pv[i + 1];
    if (i + 1 >= least && (!next || (!moveFrom(chess.fen(), next).captured && !chess.isCheck()))) break;
  }
  return material(chess, color) - start;
}

const HOME: Record<Color, Partial<Record<Square, PieceSymbol>>> = {
  w: { b1: 'n', g1: 'n', c1: 'b', f1: 'b' },
  b: { b8: 'n', g8: 'n', c8: 'b', f8: 'b' }
};

/** Knights and bishops still on their starting squares. */
export function atHome(chess: Chess, color: Color): Square[] {
  return (Object.entries(HOME[color]) as [Square, PieceSymbol][])
    .filter(([square, type]) => {
      const piece = chess.get(square);
      return piece?.type === type && piece.color === color;
    })
    .map(([square]) => square);
}

/** True if the side to move can give checkmate at once. */
export const hasMate = (fen: string): boolean => new Chess(fen).moves().some(san => san.endsWith('#'));

/** The same position with the other side to move, or null when that would be illegal. */
export function passTurn(fen: string): string | null {
  const chess = new Chess(fen);
  if (chess.isCheck()) return null;
  try {
    return chess.setTurn(other(chess.turn())) ? chess.fen() : null;
  } catch {
    return null;
  }
}
