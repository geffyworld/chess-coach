/* Plays the opponents against a scripted beginner, to see how strong they feel.
   Usage: node --experimental-strip-types scripts/ladder.ts <level> [games] [seed] */
import { Chess, type Move } from 'chess.js';
import { gainOf, moveFrom, playUci, toUci } from '../src/board-facts.ts';
import { LEVELS, opponentMove } from '../src/opponent.ts';
import { nodeEngine } from './node-engine.ts';

const level = Number(process.argv[2] ?? 0);
const games = Number(process.argv[3] ?? 8);
let seed = Number(process.argv[4] ?? 1);
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const engine = nodeEngine();
const count: Record<string, number> = {};
const add = (key: string, by = 1) => (count[key] = (count[key] ?? 0) + by);

/** Sees most captures and most dangers one move ahead, and nothing further. */
function beginner(chess: Chess): Move {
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

for (let game = 0; game < games; game++) {
  const chess = new Chess();
  const me = game % 2 ? 'b' : 'w';
  let last = '';
  while (!chess.isGameOver() && chess.history().length < 160) {
    if (chess.turn() === me) {
      chess.move(beginner(chess).san);
      continue;
    }
    const free = chess.moves({ verbose: true }).filter(m => m.captured && gainOf(chess, m) >= 3);
    const uci = await opponentMove(engine, chess.fen(), LEVELS[level], { last, random });
    const move = moveFrom(chess.fen(), uci);
    last = toUci(move);
    add('moves');
    if (free.length) add('free piece');
    if (free.some(m => m.san === move.san)) add('free piece taken');
    if (free.some(m => m.captured === 'q')) add('free queen');
    if (free.some(m => m.captured === 'q') && move.captured === 'q') add('free queen taken');
    playUci(chess, uci);
    if (chess.moves({ verbose: true }).some(m => m.captured && gainOf(chess, m) >= 3)) add('left a piece hanging');
  }
  add('plies', chess.history().length);
  add(chess.isCheckmate() ? (chess.turn() === me ? 'opponent won' : 'beginner won') : chess.isGameOver() ? 'draw' : 'unfinished');
}
console.log(LEVELS[level].name, count);
process.exit(0);
