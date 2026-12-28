/* Won positions to play out against Stockfish at full strength. */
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
  line: string;
}

export const FINISHES: Finish[] = [
  { id: 'two-rooks', name: 'Two rooks', fen: '8/8/8/4k3/8/8/8/R3K2R w - - 0 1', goal: 'mate', limit: 20, par: 8, line: 'Take turns, one row at a time' },
  { id: 'queen', name: 'King and queen', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', goal: 'mate', limit: 25, par: 7, line: 'Trap him, walk your king up, finish' },
  { id: 'rook', name: 'King and rook', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', goal: 'mate', limit: 50, line: 'Shrink the box' },
  { id: 'pawn', name: 'King and pawn', fen: '4k3/8/8/8/8/4K3/4P3/8 w - - 0 1', goal: 'promote', limit: 40, line: 'King first, then the pawn' },
  { id: 'extra-rook', name: 'Extra rook', fen: '5k2/pp3ppp/8/8/8/8/PP3PPP/R5K1 w - - 0 1', goal: 'win', limit: 60, line: 'King up, pawns go' },
  { id: 'queen-up', name: 'Queen up', fen: 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', goal: 'win', limit: 80, line: 'Up pieces? Swap pieces' },
  { id: 'rook-up', name: 'Rook up', fen: '1nbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQk - 0 1', goal: 'win', limit: 80, line: 'Up pieces? Swap pieces' },
  { id: 'knight-up', name: 'Knight up', fen: 'r1bqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', goal: 'win', limit: 80, line: 'Up pieces? Swap pieces' }
];
