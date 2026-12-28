/* Makes the drill positions: plays games between beginner-level opponents and keeps positions that Stockfish confirms.
   Usage: node --experimental-strip-types scripts/make-puzzles.ts <seed> <seconds> <output.json> */
import { writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { captureGain, forkTargets, gainOf, lineGain, moveFrom, passTurn, pinnedToKing, playUci, toUci, VALUE } from '../src/board-facts.ts';
import { winChance } from '../src/engine.ts';
import { LEVELS, opponentMove } from '../src/opponent.ts';
import { nodeEngine } from './node-engine.ts';

let seed = Number(process.argv[2]);
const until = Date.now() + Number(process.argv[3]) * 1000;
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const engine = nodeEngine();
type Kind = 'safe' | 'threat' | 'free' | 'count' | 'fork' | 'pin' | 'mate';
const found: Record<Kind, [fen: string, answer: string, last: string][]> = { safe: [], threat: [], free: [], count: [], fork: [], pin: [], mate: [] };
const LIMIT = 16;

while (Date.now() < until) {
  const chess = new Chess();
  let last = '';
  const used = new Set<Kind>(); // at most one of each kind per game, for variety
  const add = (kind: Kind, answer: string) => {
    if (used.has(kind) || found[kind].length >= LIMIT) return;
    used.add(kind);
    found[kind].push([chess.fen(), answer, last]);
  };
  while (!chess.isGameOver() && chess.history().length < 80 && Date.now() < until) {
    const fen = chess.fen();
    const me = chess.turn();
    if (chess.history().length > 6 && !chess.isCheck()) {
      const wants = (kind: Kind) => !used.has(kind) && found[kind].length < LIMIT;
      const moves = chess.moves({ verbose: true });
      const mates = moves.filter(m => m.san.endsWith('#'));
      if (mates.length === 1 && wants('mate')) add('mate', toUci(mates[0]));

      const pins = pinnedToKing(chess, me === 'w' ? 'b' : 'w').filter(s => chess.get(s)!.type !== 'p');
      if (pins.length === 1 && wants('pin')) add('pin', pins[0]);

      const flipped = passTurn(fen);
      if (flipped && (wants('safe') || wants('threat')) && !mates.length) {
        const other = new Chess(flipped);
        const targets = [...new Set(other.moves({ verbose: true }).filter(m => m.captured).map(m => m.to))].filter(s => captureGain(other, s) >= 1);
        if (targets.length === 1 && captureGain(other, targets[0]) >= 2) {
          const [plan] = await engine.search(flipped, { depth: 11 });
          const next = moveFrom(flipped, plan.pv[0]);
          if (next.to === targets[0] && plan.mate === null) {
            // A threat drill needs a threat that their last move made.
            if (next.from === last.slice(2, 4) && wants('threat')) add('threat', targets[0]);
            else if (wants('safe') && gainOf(other, next) === VALUE[next.captured!]) add('safe', targets[0]);
          }
        }
      }

      const captures = moves.filter(m => m.captured);
      const forks = wants('fork') && moves.some(m => {
        if (m.captured) return false;
        chess.move(m.san);
        const fork = forkTargets(chess, m.to).length > 0;
        chess.undo();
        return fork;
      });
      const free = captures.filter(m => m.captured !== 'p' && gainOf(chess, m) >= 3);
      const tricky = captures.filter(m => {
        const bait = VALUE[m.captured!] < VALUE[m.piece] || m.captured !== 'p';
        return bait && chess.attackers(m.to, me === 'w' ? 'b' : 'w').length > 0;
      });
      if (!mates.length && (forks || (free.length && wants('free')) || (tricky.length === 1 && wants('count')))) {
        const [first, second] = await engine.search(fen, { depth: 13, lines: 2 });
        const clear = second && first.cp - second.cp >= 150 && first.cp > 50 && first.mate === null;
        const best = moveFrom(fen, first.pv[0]);
        if (clear && !best.captured) {
          chess.move(best.san);
          const targets = forkTargets(chess, best.to);
          chess.undo();
          if (targets.length && lineGain(fen, first.pv, me) >= 2) add('fork', first.pv[0]);
        }
        if (clear && best.captured && free.some(m => m.san === best.san)) add('free', first.pv[0]);
        if (tricky.length === 1 && wants('count')) {
          const move = tricky[0];
          const [taken] = await engine.search(fen, { depth: 13, only: [toUci(move)] });
          const loss = winChance(first) - winChance(taken);
          const gain = gainOf(chess, move);
          const takes = found.count.filter(p => p[1].endsWith('+')).length;
          const even = takes * 2 <= found.count.length;
          if (gain >= 1 && loss <= 3 && even) add('count', toUci(move) + '+');
          if (gain <= -1 && loss >= 12 && !even) add('count', toUci(move) + '-');
        }
      }
    }
    last = await opponentMove(engine, fen, LEVELS[Math.floor(random() * 3)], random);
    playUci(chess, last);
  }
}
writeFileSync(process.argv[4], JSON.stringify(found));
console.log(process.argv[2], Object.entries(found).map(([k, v]) => `${k} ${v.length}`).join(', '));
process.exit(0);
