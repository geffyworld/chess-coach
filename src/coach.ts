/* Turns Stockfish's verdict on a move into one plain-English tip tied to one habit. */
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import { winChance, type Engine, type Line } from './engine.ts';
import {
  NAME, VALUE, atHome, between, captureGain, forkTargets, gainOf, hasMate, isBackRankMate, isEndgame,
  lineGain, material, moveFrom, passTurn, playUci, say, toUci
} from './board-facts.ts';
import type { HabitId } from './habits.ts';

export type Grade = 'best' | 'good' | 'weak' | 'bad';
export const GRADE_NAME: Record<Grade, string> = { best: 'Best move', good: 'Good', weak: 'Could be better', bad: 'Mistake' };
export const isSlip = (grade: Grade) => grade === 'weak' || grade === 'bad';

export interface Advice {
  grade: Grade;
  /** Percentage points of winning chance given up. */
  loss: number;
  /** Your winning chance with the best move, and after the move you chose. */
  before: number;
  after: number;
  /** Null when no habit explains the move. */
  habit: HabitId | null;
  why: string;
  better: string | null;
  betterMove: string | null;
  /** Their strongest answer, when it is what makes the move bad. */
  reply: string | null;
  /** Why the better move is good, read off the board. Null when nothing simple explains it. */
  reason: string | null;
  /** Material this move loses, in pawns. 0 if none. */
  given: number;
  /** The coach should stop the game and offer the move back. */
  pause: boolean;
  /** Habits this move really tested, and whether you kept them. */
  chance: Partial<Record<HabitId, boolean>>;
}

export interface Hint {
  habit: HabitId | null;
  /** What to ask yourself here. Always true for this position. */
  title: string;
  /** What they threaten, if Stockfish confirms it. */
  threat: string | null;
  threatMove: string | null;
  move: string;
  moveText: string;
  /** Why the suggested move is good, read off the board. */
  reason: string | null;
  /** Squares to ring, such as pieces that haven't moved yet. */
  squares: string[];
}

const DEPTH = 13;
const LIMIT = 1800;
/** Moves this close to the best one are treated as equally strong. */
const SAME = 2.5;
/** How long the opening habits apply, in moves. */
const OPENING = 12;

const cap = (text: string) => text[0].toUpperCase() + text.slice(1);
const isMate = (move: Move) => move.san.endsWith('#');
const isCheck = (move: Move) => move.san.endsWith('+');
const isCastle = (move: Move) => move.isKingsideCastle() || move.isQueensideCastle();
const quietName = (move: Move) => say(move).replace(/, check(mate)?$/, '');
const both = (targets: PieceSymbol[], whose: string) => `${whose} ${NAME[targets[0]]} and ${NAME[targets[1]]}`;

export function study(engine: Engine, fen: string): Promise<Line[]> {
  return engine.search(fen, { depth: DEPTH, lines: 4, movetime: LIMIT });
}

function gradeOf(loss: number): Grade {
  return loss <= 2 ? 'best' : loss <= 6 ? 'good' : loss <= 14 ? 'weak' : 'bad';
}

function after(fen: string, uci: string): Chess {
  const chess = new Chess(fen);
  playUci(chess, uci);
  return chess;
}

/** Squares where the side to move can win a knight, a bishop or more. */
function looseSquares(chess: Chess): Square[] {
  const targets = new Set(chess.moves({ verbose: true }).filter(m => m.captured && m.captured !== 'p').map(m => m.to));
  return [...targets].filter(square => captureGain(chess, square) >= 2);
}

const forks = (fen: string, move: Move) => forkTargets(after(fen, toUci(move)), move.to);
const isSwap = (chess: Chess, move: Move) => !!move.captured && move.captured !== 'p' && move.piece !== 'p' && gainOf(chess, move) === 0;

/** Of the moves that are about equally strong, the one that shows a habit most clearly. */
export function teachable(fen: string, lines: Line[]): { line: Line; habit: HabitId | null } {
  const chess = new Chess(fen);
  const me = chess.turn();
  const top = winChance(lines[0]);
  const close = lines.filter(l =>
    lines[0].mate !== null ? l.cp === lines[0].cp : top - winChance(l) <= SAME && lines[0].cp - l.cp <= 80
  );
  const find = (test: (move: Move, line: Line) => boolean) => close.find(l => test(moveFrom(fen, l.pv[0]), l));

  const mate = find(isMate);
  if (mate) return { line: mate, habit: 'forcing' };
  const capture = find(m => !!m.captured && gainOf(chess, m) > 0);
  if (capture) return { line: capture, habit: 'forcing' };
  const fork = find((m, l) => forks(fen, m).length > 0 && lineGain(fen, l.pv, me) >= 2);
  if (fork) return { line: fork, habit: 'fork' };
  const flipped = passTurn(fen);
  if (flipped && looseSquares(new Chess(flipped)).length) {
    const rescue = find(m => looseSquares(after(fen, toUci(m))).length === 0);
    if (rescue) return { line: rescue, habit: 'guard' };
  }
  if (chess.moveNumber() <= OPENING) {
    const castle = find(isCastle);
    if (castle) return { line: castle, habit: 'king' };
    const develop = find(m => atHome(chess, me).includes(m.from));
    if (develop) return { line: develop, habit: 'develop' };
  }
  if (material(chess, me) >= 3) {
    const swap = find(m => isSwap(chess, m));
    if (swap) return { line: swap, habit: 'trade' };
  }
  if (isEndgame(chess)) {
    const run = find(m => m.piece === 'k' || m.piece === 'p');
    if (run) return { line: run, habit: 'endgame' };
  }
  return { line: lines[0], habit: isCheck(moveFrom(fen, lines[0].pv[0])) ? 'forcing' : null };
}

/** Help before a move: what they threaten, and which habit points to a strong move. */
export async function hint(engine: Engine, fen: string, lines: Line[]): Promise<Hint> {
  const { line, habit } = teachable(fen, lines);
  const result: Hint = { habit, title: 'Threat? Forcing? Safe?', reason: null, squares: [], threat: null, threatMove: null, move: line.pv[0], moveText: cap(say(moveFrom(fen, line.pv[0]))) };
  const flipped = passTurn(fen);
  if (!flipped || new Chess(flipped).isGameOver()) return result;
  // Let them move twice in a row: Stockfish's favourite move is what they are threatening.
  const [plan] = await engine.search(flipped, { depth: 10, movetime: 800 });
  if (!plan) return result;
  const chess = new Chess(flipped);
  const move = moveFrom(flipped, plan.pv[0]);
  if (isMate(move)) result.threat = `They threaten checkmate with ${quietName(move)}.`;
  else if (move.captured && gainOf(chess, move) >= 1) result.threat = `They threaten your ${NAME[move.captured]} on ${move.to}.`;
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
    before: winChance(best),
    after: Math.min(winChance(mine), winChance(best)),
    habit: null,
    why: '',
    better: cap(say(betterMove)),
    betterMove: pick.line.pv[0],
    reply: null,
    reason: null,
    given: 0,
    pause: isSlip(gradeOf(loss)),
    chance: {}
  };
  const tell = (habit: HabitId | null, why: string, reply: string | null = null): Advice => ({ ...advice, habit, why, reply });
  const instead = (line: Line, habit: HabitId, why: string): Advice => ({
    ...tell(habit, why),
    better: cap(say(moveFrom(fen, line.pv[0]))),
    betterMove: line.pv[0]
  });

  if (isMate(move)) return { ...tell('forcing', 'Checkmate! You found the most forcing move of all.'), better: null, betterMove: null };

  const position = after(fen, mine.pv[0]);
  const reply = mine.pv[1] ? moveFrom(position.fen(), mine.pv[1]) : null;
  const replyGain = reply?.captured ? gainOf(position, reply) : 0;

  // When one side is far ahead, losing a piece barely moves the winning chances. It is still worth a warning.
  if (!isSlip(advice.grade) && best.cp - mine.cp >= 250 && replyGain >= 2) advice.grade = 'weak';
  if (best.mate === 1) {
    if (advice.grade === 'best') advice.grade = 'good';
    return instead(best, 'forcing', `You had checkmate in one move: ${quietName(moveFrom(fen, best.pv[0]))}. Look at every check first.`);
  }
  if (!isSlip(advice.grade)) return praise(fen, chess, move, tell, advice);

  // What the move allows.
  if (reply && isMate(reply)) {
    const shutIn = isBackRankMate(after(position.fen(), mine.pv[1]));
    return shutIn
      ? tell('air', `This allows ${say(reply)}. Your king is shut in behind its own pawns.`, mine.pv[1])
      : tell('threat', `This allows ${say(reply)}.`, mine.pv[1]);
  }
  if (mine.mate !== null && mine.mate < 0)
    return tell('threat', `They can now force checkmate in ${-mine.mate} moves, starting with ${say(reply!)}.`, mine.pv[1]);
  if (reply && move.captured && reply.to === move.to && gainOf(chess, move) < 0)
    return tell(
      'count',
      `You took a ${NAME[move.captured]} worth ${VALUE[move.captured]}, but their ${NAME[reply.piece]} takes your ${NAME[move.piece]} worth ${VALUE[move.piece]}.`,
      mine.pv[1]
    );
  if (reply?.captured && replyGain >= 1 && lineGain(fen, mine.pv, me) < 0) {
    if (reply.captured !== 'p' && between(reply.from, reply.to).includes(move.from))
      return tell('pin', `Their ${NAME[reply.piece]} takes your ${NAME[reply.captured]}. Your ${NAME[move.piece]} was the only thing in its way.`, mine.pv[1]);
    return tell('guard', loosePiece(fen, move, reply, replyGain), mine.pv[1]);
  }

  // What the move missed.
  if (best.mate !== null && best.mate > 0)
    return instead(best, 'forcing', `You had a forced checkmate in ${best.mate} moves, starting with ${say(moveFrom(fen, best.pv[0]))}.`);
  if (betterMove.captured && gainOf(chess, betterMove) > 0) {
    const free = gainOf(chess, betterMove) === VALUE[betterMove.captured];
    if (free && guardIsPinned(fen, betterMove))
      return tell('pin', `You could have taken the ${NAME[betterMove.captured]} on ${betterMove.to}. Its guard is pinned to the king, so nothing can take back.`);
    return tell('forcing', `You could have taken the ${NAME[betterMove.captured]} on ${betterMove.to}${free ? ' for free' : ' and come out ahead'}.`);
  }
  const mineGain = lineGain(fen, mine.pv, me);
  if (reply && mineGain <= -2) {
    const targets = forkTargets(after(position.fen(), mine.pv[1]), reply.to);
    return targets.length
      ? tell('fork', `This allows ${say(reply)}. It attacks ${both(targets, 'your')} at the same time.`, mine.pv[1])
      : tell('threat', `Their strongest answer is ${say(reply)}. In Stockfish's line, you end up losing material.`, mine.pv[1]);
  }
  const bestGain = lineGain(fen, pick.line.pv, me);
  if (bestGain >= 2 && bestGain > mineGain) {
    const targets = forks(fen, betterMove);
    if (targets.length) return tell('fork', `You had ${quietName(betterMove)}, which attacks ${both(targets, 'their')} at the same time.`);
    if (betterMove.captured || isCheck(betterMove))
      return tell('forcing', `You had a strong ${betterMove.captured ? 'capture' : 'check'}: ${quietName(betterMove)}. In Stockfish's line, it wins material.`);
  }
  if (chess.moveNumber() <= OPENING) {
    if (isCastle(betterMove)) return tell('king', 'This was a good time to castle. Your king is still in the middle.');
    if (atHome(chess, me).includes(betterMove.from) && !atHome(chess, me).includes(move.from)) {
      const asleep = atHome(position, me).length;
      const count = ['none', 'one', 'two', 'three', 'all'][asleep];
      return tell('develop', `After this move, ${count} of your four knights and bishops ${asleep === 1 ? 'is' : 'are'} still asleep at home.`);
    }
  }
  if (material(chess, me) >= 3 && isSwap(chess, betterMove))
    return tell('trade', `You are ahead, so an even swap was good for you: ${quietName(betterMove)}.`);
  if (isEndgame(chess) && betterMove.piece === 'k' && move.piece !== 'k')
    return tell('endgame', 'Few pieces are left, so your king is safe to come out and help.');
  if (isEndgame(chess) && betterMove.piece === 'p' && move.piece !== 'p')
    return tell('endgame', 'Few pieces are left, so this was the moment to push a pawn.');
  return tell(null, "Stockfish prefers another move here. I don't have a simple rule for this one.");
}

/** The captured piece looks guarded, but every guard is stuck in front of its king. */
function guardIsPinned(fen: string, capture: Move): boolean {
  const chess = after(fen, toUci(capture));
  if (chess.isCheck()) return false;
  return chess.attackers(capture.to, chess.turn()).length > 0 && !chess.moves({ verbose: true }).some(m => m.to === capture.to);
}

function loosePiece(fen: string, move: Move, reply: Move, gain: number): string {
  const piece = NAME[reply.captured!];
  const theirs = `Their ${NAME[reply.piece]} can take`;
  const end = gain === VALUE[reply.captured!] ? ' for free' : ' and come out ahead';
  if (move.to === reply.to) return `Your ${piece} isn't safe there. ${theirs} it${end}.`;
  const flipped = passTurn(fen);
  const already = flipped !== null && captureGain(new Chess(flipped), reply.to) >= gain;
  return already ? `Your ${piece} on ${reply.to} was already in danger. ${theirs} it${end}.` : `${theirs} your ${piece} on ${reply.to}${end}.`;
}

function praise(fen: string, chess: Chess, move: Move, tell: (habit: HabitId | null, why: string) => Advice, advice: Advice): Advice {
  const done = (habit: HabitId | null, why: string): Advice => {
    const result = tell(habit, why);
    return advice.grade === 'best' ? { ...result, better: null, betterMove: null } : result;
  };
  const me = chess.turn();
  const position = after(fen, toUci(move));
  if (move.captured) {
    const gain = gainOf(chess, move);
    if (gain === VALUE[move.captured] && gain > 0) return done('forcing', `You took a free ${NAME[move.captured]}.`);
    if (gain > 0) return done('count', 'You counted the trade, and you come out ahead.');
    if (isSwap(chess, move) && material(chess, me) >= 3) return done('trade', 'You are ahead, so an even swap helps you.');
    if (gain === 0) return done('count', 'You counted the trade, and it is even.');
  }
  const targets = forkTargets(position, move.to);
  if (targets.length) return done('fork', `You attacked ${both(targets, 'their')} at the same time.`);
  const flipped = passTurn(fen);
  if (flipped) {
    if (hasMate(flipped) && !hasMate(position.fen())) {
      const danger = new Chess(flipped).moves({ verbose: true }).find(isMate)!;
      return isBackRankMate(after(flipped, toUci(danger)))
        ? done('air', 'They were threatening checkmate on your back row, and you stopped it.')
        : done('threat', 'They were threatening checkmate, and you stopped it.');
    }
    const loose = looseSquares(new Chess(flipped));
    if (loose.length && !looseSquares(position).length)
      return done('guard', `Your ${NAME[chess.get(loose[0])!.type]} on ${loose[0]} was in danger, and now it is safe.`);
  }
  if (isCastle(move)) return done('king', 'You castled. Your king is tucked away and a rook joins the game.');
  if (chess.moveNumber() <= OPENING && atHome(chess, me).includes(move.from)) return done('develop', `You brought out a new ${NAME[move.piece]}.`);
  if (isCheck(move)) return done('forcing', 'A strong check. They have to answer it.');
  if (isEndgame(chess) && move.piece === 'k') return done('endgame', 'Your king joined the game.');
  if (isEndgame(chess) && move.piece === 'p') return done('endgame', 'You pushed a pawn while few pieces are left to stop it.');
  return done(null, advice.grade === 'best' ? 'A strong, solid move.' : 'A solid move.');
}
