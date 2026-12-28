/* Makes the drill positions: plays games between beginner-level opponents and keeps positions that Stockfish confirms.
   Usage: node --experimental-strip-types scripts/make-puzzles.ts <seed> <seconds> <output.json> [kinds, such as fork,mate] */
import { writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { captureGain, forkTargets, gainOf, lineGain, material, moveFrom, passTurn, pinnedToKing, playUci, toUci, VALUE } from '../src/board-facts.ts';
import { winChance } from '../src/engine.ts';
import { LEVELS, opponentMove } from '../src/opponent.ts';
import { nodeEngine } from './node-engine.ts';

let seed = Number(process.argv[2]);
const until = Date.now() + Number(process.argv[3]) * 1000;
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const engine = nodeEngine();
type Kind = 'blunder' | 'safe' | 'threat' | 'free' | 'count' | 'fork' | 'pin' | 'mate' | 'quiet';
const KINDS: Kind[] = ['blunder', 'safe', 'threat', 'free', 'count', 'fork', 'pin', 'mate', 'quiet'];
type Row = [fen: string, answer: string, last: string];
const found = Object.fromEntries(KINDS.map(k => [k, [] as Row[]])) as Record<Kind, Row[]>;
const LIMIT = 44;
/** Forks and checkmates are rare, so they need runs of their own, with quick games between uneven players. */
const ONLY = process.argv[5]?.split(',');

/** What the side to move could win by capturing, square by square. */
const prizes = (chess: Chess) =>
  [...new Set(chess.moves({ verbose: true }).filter(m => m.captured).map(m => m.to))].map(square => ({ square, gain: captureGain(chess, square) }));

/** A position a beginner might recognise: neither side miles ahead, and no king out for a walk among the queens. */
function sensible(chess: Chess): boolean {
  if (Math.abs(material(chess, 'w')) > 9) return false;
  if (!chess.board().flat().some(p => p?.type === 'q')) return true;
  return '12'.includes(chess.findPiece({ type: 'k', color: 'w' })[0][1]) && '78'.includes(chess.findPiece({ type: 'k', color: 'b' })[0][1]);
}

while (Date.now() < until && KINDS.some(k => (!ONLY || ONLY.includes(k)) && found[k].length < LIMIT)) {
  const chess = new Chess();
  const lasts: Partial<Record<string, string>> = {};
  let last = '';
  const from = 6 + Math.floor(random() * (ONLY ? 12 : 50)); // so that some boards are nearly empty
  const used = new Map<Kind, number>(); // the same kind only once every twenty moves, for variety
  const wants = (kind: Kind) => (!ONLY || ONLY.includes(kind)) && chess.history().length - (used.get(kind) ?? -99) >= 20 && found[kind].length < LIMIT;
  const balance = (kind: Kind, sign: string) => found[kind].filter(r => r[1].includes(sign)).length * 2 <= found[kind].length;
  const strong = random() < 0.5 ? 'w' : 'b';
  const level = LEVELS[Math.floor(random() * 3)];
  while (!chess.isGameOver() && chess.history().length < (ONLY ? 140 : 90) && Date.now() < until) {
    const fen = chess.fen();
    const me = chess.turn();
    const them = me === 'w' ? 'b' : 'w';
    const add = (kind: Kind, answer: string) => {
      if (!wants(kind)) return;
      used.set(kind, chess.history().length);
      found[kind].push([fen, answer, last]);
    };
    const next = await opponentMove(engine, fen, ONLY ? LEVELS[me === strong ? 1 : 0] : level, { last: lasts[me], random });
    if (chess.history().length >= from && !chess.isCheck()) {
      const mates = chess.moves({ verbose: true }).filter(m => m.san.endsWith('#'));
      // Checkmates come when one side is well ahead.
      if (mates.length === 1 && Math.abs(material(chess, 'w')) <= 16) add('mate', toUci(mates[0]));
    }
    if (chess.history().length >= from && !chess.isCheck() && sensible(chess)) {
      const moves = chess.moves({ verbose: true });
      const mates = moves.filter(m => m.san.endsWith('#'));

      const pins = pinnedToKing(chess, them).filter(s => chess.get(s)!.type !== 'p');
      if (pins.length === 1) add('pin', pins[0]);

      const flipped = passTurn(fen);
      if (flipped && !mates.length && (wants('safe') || wants('threat') || wants('quiet'))) {
        const other = new Chess(flipped);
        const targets = prizes(other);
        const loose = targets.filter(t => t.gain >= 1);
        if (loose.length === 1 && loose[0].gain >= 2) {
          const [plan] = await engine.search(flipped, { depth: 11 });
          const take = moveFrom(flipped, plan.pv[0]);
          if (take.to === loose[0].square && plan.mate === null) {
            // A threat drill needs a threat that their last move made.
            if (take.from === last.slice(2, 4) && wants('threat')) add('threat', take.to);
            else if (gainOf(other, take) === VALUE[take.captured!]) add('safe', take.to);
          }
        }
        // Nothing to win, although they can take something.
        if (!loose.length && targets.length >= 2 && !other.moves().some(m => m.endsWith('#')) && random() < 0.3) add('quiet', 'none');
      }

      const captures = moves.filter(m => m.captured);
      const forking = moves.filter(m => {
        if (m.captured) return false;
        chess.move(m.san);
        const fork = forkTargets(chess, m.to).length > 0;
        chess.undo();
        return fork;
      });
      const free = captures.filter(m => gainOf(chess, m) >= 2);
      const tricky = captures.filter(m => {
        const bait = VALUE[m.captured!] < VALUE[m.piece] || m.captured !== 'p';
        return bait && chess.attackers(m.to, them).length > 0;
      });
      const oneFree = free.length === 1 && gainOf(chess, free[0]) >= 3 && wants('free');
      if (!mates.length && ((forking.length && wants('fork')) || oneFree || (tricky.length === 1 && wants('count')))) {
        const [first, second] = await engine.search(fen, { depth: 13, lines: 2 });
        const clear = second && first.cp - second.cp >= 150 && first.cp > 50 && first.mate === null;
        const best = moveFrom(fen, first.pv[0]);
        if (clear && !best.captured && wants('fork')) {
          chess.move(best.san);
          const targets = forkTargets(chess, best.to);
          chess.undo();
          const others = forking.filter(m => m.san !== best.san).map(toUci);
          const [rival] = others.length ? await engine.search(fen, { depth: 14, only: others }) : [];
          if (targets.length && lineGain(fen, first.pv, me) >= 2 && (!rival || first.cp - rival.cp >= 200)) add('fork', first.pv[0]);
        }
        if (clear && oneFree && free[0].san === best.san) add('free', first.pv[0]);
        if (tricky.length === 1 && wants('count')) {
          const move = tricky[0];
          const [taken] = await engine.search(fen, { depth: 13, only: [toUci(move)] });
          const loss = winChance(first) - winChance(taken);
          const gain = gainOf(chess, move);
          if (gain >= 1 && loss <= 3 && balance('count', '+')) add('count', toUci(move) + '+');
          if (gain <= -1 && loss >= 12 && balance('count', '-')) add('count', toUci(move) + '-');
        }
      }

      // The move a beginner is about to play: is it safe?
      if (wants('blunder') && !mates.length) {
        const [first] = await engine.search(fen, { depth: 13 });
        const [mine] = await engine.search(fen, { depth: 13, only: [next] });
        const loss = winChance(first) - winChance(mine);
        const move = moveFrom(fen, next);
        const before = new Set(flipped ? prizes(new Chess(flipped)).filter(t => t.gain >= 2).map(t => t.square) : []);
        chess.move(move.san);
        if (loss >= 15 && mine.pv[1] && balance('blunder', '-')) {
          const reply = moveFrom(chess.fen(), mine.pv[1]);
          // The danger must come from the move itself, not from a piece that was already hanging.
          if (reply.san.endsWith('#') || (reply.captured && gainOf(chess, reply) >= 2 && !before.has(reply.to))) add('blunder', `${next}-${mine.pv[1]}`);
        } else if (loss <= 3 && balance('blunder', '+')) {
          const touched = chess.attackers(move.to, them).length > 0;
          if (touched && !prizes(chess).some(t => t.gain >= 1) && !chess.moves().some(m => m.endsWith('#'))) add('blunder', `${next}+`);
        }
        chess.undo();
      }
    }
    lasts[me] = last = next;
    playUci(chess, next);
  }
}
writeFileSync(process.argv[4], JSON.stringify(found));
console.log(process.argv[2], Object.entries(found).map(([k, v]) => `${k} ${v.length}`).join(', '));
process.exit(0);
