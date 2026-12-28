/* Plays coached games against the app's own opponent and checks each tip against the rules of chess and a deeper search.
   Usage: npm run audit -- [games] [seed] */
import { Chess } from 'chess.js';
import { moveFrom, playUci } from '../src/board-facts.ts';
import { judge, study } from '../src/coach.ts';
import { winChance } from '../src/engine.ts';
import { LEVELS, opponentMove } from '../src/opponent.ts';
import { nodeEngine } from './node-engine.ts';

const games = Number(process.argv[2] ?? 4);
let seed = Number(process.argv[3] ?? 1);
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const engine = nodeEngine();
const count: Record<string, number> = {};
const add = (key: string) => (count[key] = (count[key] ?? 0) + 1);
const samples: Record<string, string[]> = {};

for (let game = 0; game < games; game++) {
  const chess = new Chess();
  while (!chess.isGameOver() && chess.history().length < 90) {
    const fen = chess.fen();
    const uci = await opponentMove(engine, fen, LEVELS[game % 2], { random });
    const lines = await study(engine, fen);
    const advice = await judge(engine, fen, lines, uci);
    add('moves');
    add(`grade ${advice.grade}`);
    if (advice.grade === 'weak' || advice.grade === 'bad') {
      add(`tip ${advice.habit ?? 'no simple rule'}`);
      const [deep] = await engine.search(fen, { depth: 17, only: [uci], movetime: 4000 });
      const [better] = await engine.search(fen, { depth: 17, only: [advice.betterMove!], movetime: 4000 });
      const wrong = winChance(better) - winChance(deep) < 2 && better.cp - deep.cp < 100;
      add(wrong ? 'deeper search disagrees' : 'deeper search agrees');
      const claim = advice.why.replace(/ on [a-h][1-8]/, '');
      const list = (samples[(wrong ? 'DISAGREE ' : '') + (advice.habit ?? 'none')] ??= []);
      if (list.length < 5) list.push(`${fen} | ${moveFrom(fen, uci).san} | ${advice.why} | ${advice.better} | ${deep.cp} vs ${better.cp}`);
      if (/undefined|null|NaN/.test(claim)) add('BROKEN TEXT');
    } else {
      const list = (samples[`praise ${advice.habit ?? 'none'}`] ??= []);
      if (list.length < 3) list.push(`${fen} | ${moveFrom(fen, uci).san} | ${advice.why}`);
    }
    playUci(chess, uci);
  }
}
console.log(count);
for (const [key, list] of Object.entries(samples)) console.log(`\n${key}\n  ${list.join('\n  ')}`);
process.exit(0);
