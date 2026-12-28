/* Plays the opponents against a scripted beginner, or against each other, to see how strong they feel.
   Usage: node --experimental-strip-types scripts/ladder.ts <level> [games] [seed] [other level] */
import { Chess } from 'chess.js';
import { gainOf, material, moveFrom, playUci, toUci } from '../src/board-facts.ts';
import { LEVELS, opponentMove } from '../src/opponent.ts';
import { beginner } from './beginner.ts';
import { nodeEngine } from './node-engine.ts';

const level = Number(process.argv[2] ?? 0);
const games = Number(process.argv[3] ?? 8);
let seed = Number(process.argv[4] ?? 1);
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const rival = process.argv[5] === undefined ? null : Number(process.argv[5]);
const engine = nodeEngine();
const count: Record<string, number> = {};
const add = (key: string, by = 1) => (count[key] = (count[key] ?? 0) + by);

for (let game = 0; game < games; game++) {
  const chess = new Chess();
  const me = game % 2 ? 'b' : 'w';
  let last = '';
  let theirs = '';
  while (!chess.isGameOver() && chess.history().length < 160) {
    if (chess.turn() === me) {
      if (rival === null) chess.move(beginner(chess, random).san);
      else playUci(chess, (theirs = await opponentMove(engine, chess.fen(), LEVELS[rival], { last: theirs, random })));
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
  // A game that is still going counts as won by whoever is a rook or more ahead.
  const lead = material(chess, me === 'w' ? 'b' : 'w');
  const winner = chess.isCheckmate() ? (chess.turn() === me ? 1 : 0) : chess.isGameOver() || Math.abs(lead) < 5 ? 0.5 : lead > 0 ? 1 : 0;
  add('score', winner);
  add(chess.isCheckmate() ? (winner ? 'opponent won' : 'other side won') : chess.isGameOver() ? 'draw' : 'unfinished');
}
console.log(LEVELS[level].who, 'against', rival === null ? 'the beginner' : LEVELS[rival].who, count);
process.exit(0);
