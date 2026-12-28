/* An opponent that a new player can beat. Stockfish ranks its moves, then it picks one with human-sized slips. */
import { Chess } from 'chess.js';
import { winChance, type Engine, type Line } from './engine.ts';

export interface Level {
  name: string;
  /** The opponent, as a person. */
  who: string;
  about: string;
  /** Higher means more slips. Measured in points of winning chance. */
  slip: number;
  /** It never knowingly plays a move that gives up more than this. */
  worst: number;
  depth: number;
}

export const LEVELS: Level[] = [
  { name: 'First games', who: 'Pip', about: 'Often leaves pieces loose.', slip: 14, worst: 50, depth: 4 },
  { name: 'Learner', who: 'Nell', about: 'Makes a clear mistake every few moves.', slip: 7, worst: 35, depth: 5 },
  { name: 'Improver', who: 'Rook', about: 'Gives you a few real chances each game.', slip: 3.5, worst: 22, depth: 7 },
  { name: 'Club night', who: 'Quinn', about: 'Rarely gives anything away.', slip: 1.5, worst: 10, depth: 9 }
];

export function pickMove(lines: Line[], level: Level, random: () => number = Math.random): string {
  const top = winChance(lines[0]);
  const options = lines
    .map(line => ({ move: line.pv[0], loss: top - winChance(line) }))
    .filter(o => o.loss <= level.worst)
    .map(o => ({ move: o.move, weight: Math.exp(-o.loss / level.slip) }));
  let ticket = random() * options.reduce((sum, o) => sum + o.weight, 0);
  for (const option of options) if ((ticket -= option.weight) <= 0) return option.move;
  return options[0].move;
}

export async function opponentMove(engine: Engine, fen: string, level: Level, { random }: { last?: string; random?: () => number } = {}): Promise<string> {
  const lines = await engine.search(fen, { depth: level.depth, lines: new Chess(fen).moves().length, movetime: 1500 });
  return pickMove(lines, level, random);
}
