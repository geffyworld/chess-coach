/* Plays coached games against the app's own opponent and checks each tip against the rules of chess and a deeper search.
   Usage: npm run audit -- [games] [seed] [seconds] */
import { Chess } from 'chess.js';
import { moveFrom, playUci } from '../src/board-facts.ts';
import { hint, judge, study } from '../src/coach.ts';
import { winChance } from '../src/engine.ts';
import { LEVELS, opponentMove } from '../src/opponent.ts';
import type { LastMove } from '../src/reasons.ts';
import { nodeEngine } from './node-engine.ts';

const games = Number(process.argv[2] ?? 4);
let seed = Number(process.argv[3] ?? 1);
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const until = Date.now() + Number(process.argv[4] ?? 3600) * 1000;
const engine = nodeEngine();
const count: Record<string, number> = {};
const add = (key: string) => (count[key] = (count[key] ?? 0) + 1);
const samples: Record<string, string[]> = {};

for (let game = 0; game < games; game++) {
  const chess = new Chess();
  let last: LastMove | undefined;
  while (!chess.isGameOver() && chess.history().length < 90 && Date.now() < until) {
    const fen = chess.fen();
    const uci = await opponentMove(engine, fen, LEVELS[game % LEVELS.length], { random });
    const lines = await study(engine, fen);
    const advice = await judge(engine, fen, lines, uci, last);
    const help = await hint(engine, fen, lines, last);
    add('moves');
    add(`hint: ${help.title.replace(/knight|bishop|rook|queen|pawn/, '...')}`);
    if (!help.reason) add('hint without a reason');
    if (advice.pause) add('pauses');
    if (advice.pause && !advice.reason) add('pause without a reason');
    for (const [habit, kept] of Object.entries(advice.chance)) add(`chance ${habit} ${kept ? 'kept' : 'missed'}`);
    const hints = (samples[`hint ${help.habit ?? 'none'}`] ??= []);
    if (hints.length < 4 && random() < 0.3) hints.push(`${fen} | ${help.title} [${help.squares}] | ${help.threat ?? '-'} | ${help.moveText} | ${help.reason}`);
    add(`grade ${advice.grade}`);
    if (advice.grade === 'weak' || advice.grade === 'bad') {
      add(`tip ${advice.habit ?? 'no simple rule'}`);
      const [deep] = await engine.search(fen, { depth: 16, only: [uci], movetime: 2500 });
      const [better] = await engine.search(fen, { depth: 16, only: [advice.betterMove!], movetime: 2500 });
      const wrong = winChance(better) - winChance(deep) < 2 && better.cp - deep.cp < 100;
      add(wrong ? 'deeper search disagrees' : 'deeper search agrees');
      const claim = advice.why.replace(/ on [a-h][1-8]/, '');
      const list = (samples[(wrong ? 'DISAGREE ' : '') + (advice.habit ?? 'none')] ??= []);
      if (list.length < 7) list.push(`${fen} | ${moveFrom(fen, uci).san} | ${advice.why} | ${advice.better}: ${advice.reason} | given ${advice.given} pause ${advice.pause} | ${deep.cp} vs ${better.cp}`);
      if (!advice.reason) add('slip without a reason');
      if (/undefined|null|NaN/.test(claim)) add('BROKEN TEXT');
    } else {
      const list = (samples[`praise ${advice.habit ?? 'none'}`] ??= []);
      if (list.length < 3) list.push(`${fen} | ${moveFrom(fen, uci).san} | ${advice.why}`);
      if (!advice.habit) add(/strong move|good move/i.test(advice.why) ? 'praise with nothing to say' : 'praise with a reason only');
    }
    last = { uci, captured: playUci(chess, uci).captured };
  }
}
console.log(count);
for (const [key, list] of Object.entries(samples)) console.log(`\n${key}\n  ${list.join('\n  ')}`);
process.exit(0);
