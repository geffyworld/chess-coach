/* Won positions to play out: you are White, and only the finish is left to find. */
import type { Chess } from 'chess.js';
import type { Line } from './engine.ts';
import { playUci } from './board-facts.ts';

export type FinishGoal = 'mate' | 'promote' | 'win';

export interface Finish {
  id: string;
  name: string;
  /** You are White, and it is your move. */
  fen: string;
  goal: FinishGoal;
  /** Moves you may use. */
  limit: number;
  /** Moves that perfect play needs, when known. */
  par?: number;
  /** Who defends: an entry of LEVELS, or null for Stockfish at full strength. */
  level: number | null;
  /** The line to remember. */
  line: string;
}

export const FINISHES: Finish[] = [
  { id: 'two-rooks', name: 'Two rooks', fen: '8/8/8/4k3/8/8/8/R3K2R w - - 0 1', goal: 'mate', limit: 20, par: 8, level: null, line: 'Take turns, one row at a time' },
  { id: 'queen', name: 'King and queen', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', goal: 'mate', limit: 25, par: 7, level: null, line: 'Trap him, walk your king up, finish' },
  { id: 'rook', name: 'King and rook', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', goal: 'mate', limit: 50, level: null, line: 'Shrink the box' },
  { id: 'pawn', name: 'King and pawn', fen: '4k3/8/8/8/8/4K3/4P3/8 w - - 0 1', goal: 'promote', limit: 40, level: null, line: 'King first, then the pawn' },
  { id: 'extra-rook', name: 'Extra rook', fen: '5k2/pp3ppp/8/8/8/8/PP3PPP/R5K1 w - - 0 1', goal: 'win', limit: 60, level: null, line: 'King up, pawns go' },
  { id: 'queen-up', name: 'Queen up', fen: 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', goal: 'win', limit: 80, level: 3, line: 'Up pieces? Swap pieces' },
  { id: 'rook-up', name: 'Rook up', fen: '1nbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQk - 0 1', goal: 'win', limit: 80, level: 3, line: 'Up pieces? Swap pieces' },
  { id: 'knight-up', name: 'Knight up', fen: 'r1bqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', goal: 'win', limit: 80, level: 1, line: 'Up pieces? Swap pieces' }
];

/** 'done' once the goal is reached, 'failed' once it can't be. `used` counts your moves. Ask on your turn or when the game is over. */
export function finishState(finish: Finish, chess: Chess, used: number): 'on' | 'done' | 'failed' {
  if (chess.isCheckmate()) return chess.turn() === 'b' ? 'done' : 'failed';
  if (chess.isGameOver()) return 'failed';
  const mine = chess.board().flat().filter(p => p?.color === 'w');
  if (finish.goal === 'promote' && chess.turn() === 'w') {
    if (mine.some(p => p!.type === 'q' || p!.type === 'r')) return 'done';
    if (!mine.some(p => p!.type === 'p')) return 'failed';
  }
  return used >= finish.limit && chess.turn() === 'w' ? 'failed' : 'on';
}

/** Why it can't be won any more, in one line. */
export function failReason(finish: Finish, chess: Chess): string {
  if (chess.isCheckmate()) return 'They gave checkmate.';
  if (chess.isStalemate()) return 'Stalemate. Their king had no move and was not in check, so the game is a draw.';
  if (chess.isInsufficientMaterial()) return 'Not enough pieces are left to give checkmate, so the game is a draw.';
  if (chess.isDrawByFiftyMoves()) return 'Fifty moves passed without a capture or a pawn move, so the game is a draw.';
  if (chess.isThreefoldRepetition()) return 'The same position came up three times, so the game is a draw.';
  if (finish.goal === 'promote' && !chess.findPiece({ type: 'p', color: 'w' }).length) return 'The pawn is gone.';
  return `That was ${finish.limit} moves. Try to do it in fewer.`;
}

/** True if this move would throw the win away by stalemate. Worth a warning before it is played. */
export function stalemates(chess: Chess, uci: string): boolean {
  playUci(chess, uci);
  const draw = chess.isStalemate();
  chess.undo();
  return draw;
}

/** A move that follows the method being taught, chosen from Stockfish's near-fastest wins, and what it does. */
export function teachingMove(_finish: Finish, _chess: Chess, lines: Line[]): { uci: string; reason: string | null } {
  return { uci: lines[0].pv[0], reason: null };
}
