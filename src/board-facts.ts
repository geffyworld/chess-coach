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

/** Nobody can take back on that square. */
export function isFree(chess: Chess, move: Move): boolean {
  if (!move.captured) return false;
  chess.move(move.san);
  const taken = chess.moves({ verbose: true }).some(m => m.to === move.to);
  chess.undo();
  return !taken;
}

/** The most the side to move can win with one round of captures, and where. */
export function prizes(chess: Chess, least = 1): { square: Square; gain: number }[] {
  const squares = new Set(chess.moves({ verbose: true }).filter(m => m.captured).map(m => m.to));
  return [...squares].map(square => ({ square, gain: captureGain(chess, square) })).filter(p => p.gain >= least).sort((a, b) => b.gain - a.gain);
}

/** How many squares the king of the side to move can step to. */
export const kingRoom = (chess: Chess): number => new Set(chess.moves({ verbose: true }).filter(m => m.piece === 'k').map(m => m.to)).size;

/** Where the king of the side that is not to move could step, if it were their turn. Works while you are in check too. */
export function wayOut(fen: string): Square[] {
  const [pieces, turn, castling] = fen.split(' ');
  const chess = new Chess(`${pieces} ${turn === 'w' ? 'b' : 'w'} ${castling} - 0 1`);
  return [...new Set(chess.moves({ verbose: true }).filter(m => m.piece === 'k').map(m => m.to))];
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

const FILES = 'abcdefgh';

/** The squares strictly between two squares on one line, or none if they are not on a line. */
export function between(from: Square, to: Square): Square[] {
  const dx = FILES.indexOf(to[0]) - FILES.indexOf(from[0]);
  const dy = Number(to[1]) - Number(from[1]);
  if (dx && dy && Math.abs(dx) !== Math.abs(dy)) return [];
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  const path: Square[] = [];
  for (let i = 1; i < steps; i++)
    path.push((FILES[FILES.indexOf(from[0]) + Math.sign(dx) * i] + (Number(from[1]) + Math.sign(dy) * i)) as Square);
  return path;
}

/** What the piece on `square` attacks at once, if that is a real fork: two targets worth having, and the piece is safe. */
export function forkTargets(chess: Chess, square: Square): PieceSymbol[] {
  const piece = chess.get(square);
  if (!piece) return [];
  const targets: PieceSymbol[] = [];
  for (const line of chess.board())
    for (const target of line) {
      if (!target || target.color === piece.color || !chess.attackers(target.square, piece.color).includes(square)) continue;
      const loose = target.type !== 'p' && !chess.attackers(target.square, target.color).length;
      if (target.type === 'k' || VALUE[target.type] > VALUE[piece.type] || loose) targets.push(target.type);
    }
  return targets.length >= 2 && captureGain(chess, square) === 0 ? targets.sort((a, b) => VALUE[b] - VALUE[a]) : [];
}

/** "their king and rook", "both their rooks" */
export const both = ([a, b]: PieceSymbol[], whose: string): string => (a === b ? `both ${whose} ${NAME[a]}s` : `${whose} ${NAME[a]} and ${NAME[b]}`);

/** Pieces that cannot leave their line because their own king is behind them. */
export function pinnedToKing(chess: Chess, color: Color): Square[] {
  const king = chess.findPiece({ type: 'k', color })[0];
  const pinned: Square[] = [];
  for (const line of chess.board())
    for (const piece of line) {
      if (!piece || piece.color === color || !'brq'.includes(piece.type)) continue;
      const straight = piece.square[0] === king[0] || piece.square[1] === king[1];
      if (piece.type === 'b' && straight) continue;
      if (piece.type === 'r' && !straight) continue;
      const path = between(piece.square, king).filter(s => chess.get(s));
      if (path.length === 1 && chess.get(path[0])!.color === color) pinned.push(path[0]);
    }
  return pinned;
}

/** Checkmate along the back rank, with the king shut in behind its own pawns. */
export function isBackRankMate(chess: Chess): boolean {
  if (!chess.isCheckmate()) return false;
  const color = chess.turn();
  const king = chess.findPiece({ type: 'k', color })[0];
  if (king[1] !== (color === 'w' ? '1' : '8')) return false;
  const front = king[0] + (color === 'w' ? '2' : '7');
  const shut = chess.get(front as Square);
  return (
    shut?.type === 'p' && shut.color === color && chess.attackers(king, other(color)).some(s => s[1] === king[1] && 'rq'.includes(chess.get(s)!.type))
  );
}

/** No queens, and four pieces or fewer besides kings and pawns. */
export function isEndgame(chess: Chess): boolean {
  const pieces = chess.board().flat().filter(p => p && p.type !== 'k' && p.type !== 'p');
  return pieces.length <= 4 && !pieces.some(p => p!.type === 'q');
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

/** No enemy pawn stands in front of it or beside its path. */
export function isPassed(chess: Chess, square: Square): boolean {
  const pawn = chess.get(square);
  if (pawn?.type !== 'p') return false;
  const file = FILES.indexOf(square[0]);
  const row = Number(square[1]);
  return !chess
    .findPiece({ type: 'p', color: other(pawn.color) })
    .some(s => Math.abs(FILES.indexOf(s[0]) - file) <= 1 && (pawn.color === 'w' ? Number(s[1]) > row : Number(s[1]) < row));
}
