/* An opponent that a new player can beat. Stockfish ranks its moves, then it picks one the way a person of that level might. */
import { Chess, type Move } from 'chess.js';
import { gainOf, other, toUci } from './board-facts.ts';
import type { Engine, Line } from './engine.ts';

export interface Level {
  /** Stays the same when levels are added. */
  id: string;
  name: string;
  /** The opponent, as a person. */
  who: string;
  about: string;
  depth: number;
  /** Chance of seeing a checkmate in one. */
  mate: number;
  /** Chance of taking a piece that is there for the taking. */
  see: number;
  /** Chance of thinking a move through. */
  careful: number;
  /** When it doesn't think: how large its slips are, and the most it gives up, in hundredths of a pawn. */
  slip: number;
  worst: number;
}

export const LEVELS: Level[] = [
  { id: 'pip', name: 'First games', who: 'Pip', about: 'Often leaves pieces loose.', depth: 4, mate: 0.25, see: 0.35, careful: 0, slip: 700, worst: 950 },
  { id: 'nell', name: 'Learner', who: 'Nell', about: 'Takes more than half of what you leave loose.', depth: 5, mate: 0.4, see: 0.53, careful: 0.11, slip: 515, worst: 870 },
  { id: 'maya', name: 'Steady', who: 'Maya', about: 'Sees most of what you leave loose.', depth: 5, mate: 0.55, see: 0.66, careful: 0.24, slip: 440, worst: 800 },
  { id: 'omar', name: 'Improver', who: 'Omar', about: 'Gives you a few real chances each game.', depth: 6, mate: 0.75, see: 0.78, careful: 0.42, slip: 330, worst: 680 },
  { id: 'vera', name: 'Club night', who: 'Vera', about: 'Takes nearly all you leave loose, and slips less often.', depth: 8, mate: 0.9, see: 0.87, careful: 0.56, slip: 260, worst: 560 }
];

export const LEVEL_IDS = LEVELS.map(l => l.id);

/** Anyone notices a queen that can be taken. */
const SEES_QUEEN = 0.8;
const CAREFUL = { slip: 35, worst: 120 };

/** One scale for every position. A quicker checkmate counts for more. */
const value = ({ cp, mate }: Line) =>
  mate === null ? Math.max(-2000, Math.min(2000, cp)) : Math.sign(mate) * (3000 - 40 * Math.min(20, Math.abs(mate)));

/** How likely a person is to think of this move at all. */
function natural(chess: Chess, move: Move, last?: string): number {
  const castle = move.isKingsideCastle() || move.isQueensideCastle();
  const edge = /[ah]/.test(move.to[0]);
  let weight = 1;
  if (chess.moveNumber() <= 12) {
    if (castle) weight *= 6;
    else if ('nb'.includes(move.piece)) weight *= '18'.includes(move.from[1]) ? (edge ? 0.5 : 3) : 0.6;
    else if (move.piece === 'p') weight *= 'de'.includes(move.from[0]) ? (chess.moveNumber() <= 4 ? 4 : 1.5) : /[ah]/.test(move.from[0]) ? 0.4 : 0.7;
    else if (move.piece === 'r') weight *= 0.1;
    else if (move.piece === 'q') weight *= 0.6;
  }
  const queens = chess.board().flat().some(p => p?.type === 'q');
  if (move.piece === 'k' && !castle && queens && !chess.isCheck()) weight *= 0.08;
  // Going home without being chased is what a computer does, not a person.
  const home = move.color === 'w' ? '1' : '8';
  if ('nbrq'.includes(move.piece) && !move.captured && move.to[1] === home && move.from[1] !== home && !chess.attackers(move.from, other(move.color)).length) weight *= 0.15;
  if (move.captured) weight *= 2.5;
  if (move.san.endsWith('+')) weight *= 1.5;
  if (last && move.from === last.slice(2, 4) && move.to === last.slice(0, 2)) weight *= 0.1;
  return weight;
}

export interface Choosing {
  /** The opponent's own previous move, so that it doesn't shuffle back and forth. */
  last?: string;
  random?: () => number;
}

export function pickMove(fen: string, lines: Line[], level: Level, { last, random = Math.random }: Choosing = {}): string {
  const chess = new Chess(fen);
  const moves = new Map(chess.moves({ verbose: true }).map(m => [toUci(m), m]));
  const moveOf = (line: Line) => moves.get(line.pv[0])!;

  const mate = lines.find(l => l.mate === 1);
  if (mate && random() < level.mate) return mate.pv[0];
  const sensible = lines.filter(l => !/[nbr]$/.test(l.pv[0])); // nobody wants less than a queen
  const missed = sensible.filter(l => l.mate !== 1);
  const pool = missed.length ? missed : sensible;
  const top = value(pool[0]);

  const free = pool.find(l => moveOf(l).captured && top - value(l) < 150 && gainOf(chess, moveOf(l)) >= 2);
  if (free && random() < (moveOf(free).captured === 'q' ? Math.max(level.see, SEES_QUEEN) : level.see)) return free.pv[0];

  const { slip, worst } = random() < level.careful ? CAREFUL : level;
  const options = pool
    .map(line => ({ uci: line.pv[0], loss: top - value(line), move: moveOf(line) }))
    .filter(o => o.loss <= worst)
    .map(o => ({ uci: o.uci, weight: natural(chess, o.move, last) * Math.exp(-o.loss / slip) }));
  let ticket = random() * options.reduce((sum, o) => sum + o.weight, 0);
  for (const option of options) if ((ticket -= option.weight) <= 0) return option.uci;
  return options[0].uci;
}

export async function opponentMove(engine: Engine, fen: string, level: Level, choosing?: Choosing): Promise<string> {
  const lines = await engine.search(fen, { depth: level.depth, lines: new Chess(fen).moves().length, movetime: 1500 });
  return pickMove(fen, lines, level, choosing);
}
