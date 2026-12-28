/* Turns Stockfish's verdict on a move into one plain-English tip tied to one habit. */
import { Chess, type Move, type Square } from 'chess.js';
import { winChance, type Engine, type Line } from './engine.ts';
import {
  NAME,
  VALUE,
  atHome,
  captureGain,
  gainOf,
  hasMate,
  lineGain,
  moveFrom,
  passTurn,
  playUci,
  say,
  toUci
} from './board-facts.ts';
import type { HabitId } from './habits.ts';

export type Grade = 'best' | 'good' | 'weak' | 'bad';
export const GRADE_NAME: Record<Grade, string> = {
  best: 'Best move',
  good: 'Good',
  weak: 'Could be better',
  bad: 'Mistake'
};

export interface Advice {
  grade: Grade;
  /** Percentage points of winning chance given up. */
  loss: number;
  /** Null when no habit explains the move. */
  habit: HabitId | null;
  why: string;
  better: string | null;
  betterMove: string | null;
  /** Their strongest answer, when it is what makes the move bad. */
  reply: string | null;
}

export interface Hint {
  habit: HabitId | null;
  /** What they threaten, if Stockfish confirms it. */
  threat: string | null;
  threatMove: string | null;
  move: string;
  moveText: string;
}

const DEPTH = 13;
const LIMIT = 1800;
/** Moves this close to the best one are treated as equally strong. */
const SAME = 2.5;

const cap = (text: string) => text[0].toUpperCase() + text.slice(1);

export function study(engine: Engine, fen: string): Promise<Line[]> {
  return engine.search(fen, { depth: DEPTH, lines: 4, movetime: LIMIT });
}

function gradeOf(loss: number): Grade {
  return loss <= 2 ? 'best' : loss <= 6 ? 'good' : loss <= 14 ? 'weak' : 'bad';
}

const isMate = (move: Move) => move.san.endsWith('#');
const isDeveloping = (chess: Chess, move: Move) =>
  move.isKingsideCastle() || move.isQueensideCastle() || atHome(chess, move.color).includes(move.from);

/** Of the moves that are about equally strong, the one that shows a habit most clearly. */
export function teachable(fen: string, lines: Line[]): { line: Line; habit: HabitId | null } {
  const chess = new Chess(fen);
  const top = winChance(lines[0]);
  const close = lines.filter(l => (lines[0].mate !== null ? l.cp === lines[0].cp : top - winChance(l) <= SAME && lines[0].cp - l.cp <= 80));
  const find = (test: (move: Move) => boolean) => close.find(l => test(moveFrom(fen, l.pv[0])));

  const mate = find(isMate);
  if (mate) return { line: mate, habit: 'forcing' };
  const capture = find(m => !!m.captured && gainOf(chess, m) > 0);
  if (capture) return { line: capture, habit: 'forcing' };
  const flipped = passTurn(fen);
  if (flipped) {
    const loose = looseSquares(flipped);
    const rescue = loose.length ? find(m => looseSquares(after(fen, toUci(m))).length === 0) : undefined;
    if (rescue) return { line: rescue, habit: 'guard' };
  }
  if (chess.moveNumber() <= 10) {
    const develop = find(m => isDeveloping(chess, m));
    if (develop) return { line: develop, habit: 'develop' };
  }
  const best = moveFrom(fen, lines[0].pv[0]);
  return { line: lines[0], habit: best.san.endsWith('+') ? 'forcing' : null };
}

function after(fen: string, uci: string): string {
  const chess = new Chess(fen);
  playUci(chess, uci);
  return chess.fen();
}

/** Squares where the side to move can win a knight, a bishop or more. */
function looseSquares(fen: string): Square[] {
  const chess = new Chess(fen);
  const targets = new Set(chess.moves({ verbose: true }).filter(m => m.captured && m.captured !== 'p').map(m => m.to));
  return [...targets].filter(square => captureGain(chess, square) >= 2);
}

/** Help before a move: what they threaten, and which habit points to a strong move. */
export async function hint(engine: Engine, fen: string, lines: Line[]): Promise<Hint> {
  const { line, habit } = teachable(fen, lines);
  const result: Hint = {
    habit,
    threat: null,
    threatMove: null,
    move: line.pv[0],
    moveText: cap(say(moveFrom(fen, line.pv[0])))
  };
  const flipped = passTurn(fen);
  if (!flipped || new Chess(flipped).isGameOver()) return result;
  // Let them move twice in a row: Stockfish's favourite move is what they are threatening.
  const [plan] = await engine.search(flipped, { depth: 10, movetime: 800 });
  if (!plan) return result;
  const chess = new Chess(flipped);
  const move = moveFrom(flipped, plan.pv[0]);
  if (isMate(move)) result.threat = `They threaten checkmate with ${say(move).replace(', checkmate', '')}.`;
  else if (move.captured && gainOf(chess, move) >= 1) result.threat = `They threaten to take your ${NAME[move.captured]} on ${move.to}.`;
  if (result.threat) result.threatMove = plan.pv[0];
  return result;
}

/** Judges a move that has been played from `fen`. `lines` is the study of `fen`. */
export async function judge(engine: Engine, fen: string, lines: Line[], uci: string): Promise<Advice> {
  let mine = lines.find(l => l.pv[0] === uci);
  if (!mine) [mine] = await engine.search(fen, { depth: DEPTH, only: [uci], movetime: LIMIT });
  return explain(fen, lines, mine);
}

export function explain(fen: string, lines: Line[], mine: Line): Advice {
  const chess = new Chess(fen);
  const me = chess.turn();
  const best = lines[0];
  const move = moveFrom(fen, mine.pv[0]);
  const pick = teachable(fen, lines);
  const betterMove = moveFrom(fen, pick.line.pv[0]);
  const loss = Math.max(0, winChance(best) - winChance(mine));

  const advice: Advice = {
    grade: gradeOf(loss),
    loss,
    habit: null,
    why: '',
    better: cap(say(betterMove)) + '.',
    betterMove: pick.line.pv[0],
    reply: null
  };
  const tell = (habit: HabitId | null, why: string, reply: string | null = null): Advice => ({ ...advice, habit, why, reply });

  if (isMate(move)) return { ...tell('forcing', 'Checkmate! You found the most forcing move of all.'), better: null, betterMove: null };

  const reply = mine.pv[1] ? moveFrom(after(fen, mine.pv[0]), mine.pv[1]) : null;
  const afterMine = new Chess(after(fen, mine.pv[0]));
  const replyGain = reply?.captured ? gainOf(afterMine, reply) : 0;
  const drop = best.cp - mine.cp;

  // When one side is far ahead, losing a piece barely moves the winning chances. It is still worth a warning.
  if ((advice.grade === 'best' || advice.grade === 'good') && drop >= 250 && replyGain >= 2) advice.grade = 'weak';
  if (best.mate === 1) {
    if (advice.grade === 'best') advice.grade = 'good';
    const mate = moveFrom(fen, best.pv[0]);
    return {
      ...tell('forcing', `You had checkmate in one move: ${say(mate).replace(', checkmate', '')}. Look at every check first.`),
      better: cap(say(mate)) + '.',
      betterMove: best.pv[0]
    };
  }

  if (advice.grade === 'best' || advice.grade === 'good') return praise(fen, chess, move, tell, advice);

  // What the move allows.
  if (reply && isMate(reply)) return tell('threat', `This allows ${say(reply)}.`, mine.pv[1]);
  if (mine.mate !== null && mine.mate < 0)
    return tell('threat', `They can now force checkmate in ${-mine.mate} moves, starting with ${say(reply!)}.`, mine.pv[1]);

  if (reply && move.captured && reply.to === move.to && gainOf(chess, move) < 0) {
    const won = VALUE[move.captured];
    const lost = VALUE[move.piece];
    return tell(
      'count',
      `You took a ${NAME[move.captured]} worth ${won}, but their ${NAME[reply.piece]} takes your ${NAME[move.piece]} worth ${lost}.`,
      mine.pv[1]
    );
  }
  if (reply?.captured && replyGain >= 1 && lineGain(fen, mine.pv, me) < 0)
    return tell('guard', loosePiece(fen, chess, move, reply, replyGain), mine.pv[1]);

  // What the move missed.
  if (best.mate !== null && best.mate > 0) {
    const first = moveFrom(fen, best.pv[0]);
    return {
      ...tell('forcing', `You had a forced checkmate in ${best.mate} moves, starting with ${say(first)}.`),
      better: cap(say(first)) + '.',
      betterMove: best.pv[0]
    };
  }
  if (betterMove.captured && gainOf(chess, betterMove) > 0) {
    const free = gainOf(chess, betterMove) === VALUE[betterMove.captured];
    return tell('forcing', `You could have taken the ${NAME[betterMove.captured]} on ${betterMove.to}${free ? ' for free' : ' and come out ahead'}.`);
  }
  const mineGain = lineGain(fen, mine.pv, me);
  if (reply && mineGain <= -2)
    return tell('threat', `Their strongest answer is ${say(reply)}. In Stockfish's line, you end up losing material.`, mine.pv[1]);
  const bestGain = lineGain(fen, pick.line.pv, me);
  if (bestGain >= 2 && bestGain > mineGain && (betterMove.captured || betterMove.san.endsWith('+')))
    return tell('forcing', `You had a strong ${betterMove.captured ? 'capture' : 'check'}: ${say(betterMove)}. In Stockfish's line, it wins material.`);
  if (chess.moveNumber() <= 10 && isDeveloping(chess, betterMove) && !isDeveloping(chess, move)) {
    const asleep = atHome(new Chess(after(fen, mine.pv[0])), me).length;
    const count = ['none', 'one', 'two', 'three', 'all'][asleep];
    return tell(
      'develop',
      asleep
        ? `After this move, ${count} of your four knights and bishops ${asleep === 1 ? 'is' : 'are'} still on ${asleep === 1 ? 'its' : 'their'} starting ${asleep === 1 ? 'square' : 'squares'}.`
        : 'Your pieces are out, so this was a good time to castle.'
    );
  }
  return tell(null, "Stockfish prefers another move here. I don't have a simple rule for this one.");
}

function loosePiece(fen: string, chess: Chess, move: Move, reply: Move, gain: number): string {
  const piece = NAME[reply.captured!];
  const free = gain === VALUE[reply.captured!];
  const how = free ? `can take your ${piece} on ${reply.to} for free` : `can take your ${piece} on ${reply.to} and come out ahead`;
  const flipped = passTurn(fen);
  const already = move.to !== reply.to && flipped !== null && captureGain(new Chess(flipped), reply.to) >= gain;
  if (move.to === reply.to) return `Your ${piece} isn't safe there. Their ${NAME[reply.piece]} ${how}.`;
  if (already) return `Your ${piece} was already in danger. Their ${NAME[reply.piece]} ${how}.`;
  return `Their ${NAME[reply.piece]} ${how}.`;
}

function praise(
  fen: string,
  chess: Chess,
  move: Move,
  tell: (habit: HabitId | null, why: string) => Advice,
  advice: Advice
): Advice {
  const done = (habit: HabitId | null, why: string): Advice => {
    const result = tell(habit, why);
    return advice.grade === 'best' ? { ...result, better: null, betterMove: null } : result;
  };
  if (move.captured) {
    const gain = gainOf(chess, move);
    if (gain === VALUE[move.captured] && gain > 0) return done('forcing', `You took a free ${NAME[move.captured]}.`);
    if (gain > 0) return done('count', 'You counted the trade, and you come out ahead.');
    if (gain === 0) return done('count', 'You counted the trade, and it is even.');
  }
  const flipped = passTurn(fen);
  if (flipped) {
    if (hasMate(flipped) && !hasMate(after(fen, toUci(move)))) return done('threat', 'They were threatening checkmate, and you stopped it.');
    const loose = looseSquares(flipped);
    if (loose.length && !looseSquares(after(fen, toUci(move))).length) {
      const piece = chess.get(loose[0])!;
      return done('guard', `Your ${NAME[piece.type]} on ${loose[0]} was in danger, and now it is safe.`);
    }
  }
  if (chess.moveNumber() <= 10 && isDeveloping(chess, move))
    return done(
      'develop',
      move.isKingsideCastle() || move.isQueensideCastle()
        ? 'You castled, so your king is tucked away and a rook joins the game.'
        : `You brought out a new ${NAME[move.piece]}.`
    );
  if (move.san.endsWith('+')) return done('forcing', 'A strong check. They have to answer it.');
  return done(null, advice.grade === 'best' ? 'A strong, solid move.' : 'A solid move.');
}

