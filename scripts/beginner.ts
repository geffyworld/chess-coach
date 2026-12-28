/* A scripted beginner that needs no engine, so it plays a whole game in a moment. */
import type { Chess, Move } from 'chess.js';
import { gainOf } from '../src/board-facts.ts';

/** Sees most captures and most dangers one move ahead, and nothing further. */
export function beginner(chess: Chess, random: () => number): Move {
  const moves = chess.moves({ verbose: true });
  const mate = moves.find(m => m.san.endsWith('#'));
  if (mate && random() < 0.7) return mate;
  const score = (m: Move) => {
    let s = random() * 1.6;
    if (m.captured && random() < 0.85) s += gainOf(chess, m);
    chess.move(m.san);
    if (random() < 0.8) s -= Math.max(0, ...chess.moves({ verbose: true }).filter(x => x.captured).map(x => gainOf(chess, x)));
    if (chess.isStalemate()) s -= 5;
    chess.undo();
    const castle = m.isKingsideCastle() || m.isQueensideCastle();
    if (chess.moveNumber() < 12) {
      if ('nb'.includes(m.piece) && '18'.includes(m.from[1])) s += 1;
      if (m.piece === 'p' && 'de'.includes(m.from[0])) s += 0.8;
      if (castle) s += 2;
      else if ('kr'.includes(m.piece)) s -= 1.5;
    }
    return s + (m.san.endsWith('+') ? 0.4 : 0);
  };
  return moves.map(m => ({ m, s: score(m) })).sort((a, b) => b.s - a.s)[0].m;
}
