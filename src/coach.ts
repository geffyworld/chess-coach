/* Turns Stockfish's verdict on a move into one plain-English tip tied to one habit. */
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import { winChance, type Engine, type Line } from './engine.ts';
import {
  NAME, VALUE, atHome, between, captureGain, forkTargets, gainOf, hasMate, isBackRankMate, isEndgame, isFree,
  kingRoom, lineGain, material, moveFrom, other, passTurn, playUci, prizes, say, toUci
} from './board-facts.ts';
import type { HabitId } from './habits.ts';
import { reasonFor, saved, takesCentre, type ReasonKind } from './reasons.ts';

/** The routine, for when no single habit stands out. */
export const ROUTINE = 'Threat? Forcing? Safe?';

export type Grade = 'best' | 'good' | 'weak' | 'bad';
export const GRADE_NAME: Record<Grade, string> = { best: 'Best move', good: 'Good', weak: 'Could be better', bad: 'Mistake' };
export const isSlip = (grade: Grade) => grade === 'weak' || grade === 'bad';

/** The move before this one, so that the coach can tell taking back from taking something free. */
export interface LastMove {
  uci: string;
  captured: boolean;
}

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
  /** A win you skipped while still doing fine: "Fine, but you could have ..." */
  fine?: string;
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
  /** A first clue that says something new without giving the move away, and the squares it is about. */
  clue: string | null;
  clueSquares: string[];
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
const looseSquares = (chess: Chess): Square[] => prizes(chess, 2).filter(p => chess.get(p.square)?.type !== 'p').map(p => p.square);

const forks = (fen: string, move: Move) => forkTargets(after(fen, toUci(move)), move.to);
const isSwap = (chess: Chess, move: Move) => !!move.captured && move.captured !== 'p' && move.piece !== 'p' && gainOf(chess, move) === 0;

/** Far ahead against very little, or with a forced checkmate: time to hunt the king. */
function finishing(chess: Chess, best: Line): boolean {
  if (best.mate !== null && best.mate > 0) return true;
  const them = other(chess.turn());
  const left = chess.board().flat().reduce((sum, p) => sum + (p && p.color === them && p.type !== 'k' && p.type !== 'p' ? VALUE[p.type] : 0), 0);
  return material(chess, chess.turn()) >= 9 && left <= 5;
}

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
  if (lines[0].mate !== null && lines[0].mate > 0) return { line: lines[0], habit: 'finish' };
  const capture = find(m => !!m.captured && gainOf(chess, m) > 0);
  if (capture) return { line: capture, habit: 'forcing' };
  const fork = find((m, l) => forks(fen, m).length > 0 && lineGain(fen, l.pv, me) >= 2);
  if (fork) return { line: fork, habit: 'fork' };
  const flipped = passTurn(fen);
  if (flipped && looseSquares(new Chess(flipped)).length) {
    const rescue = find(m => saved(fen, m) !== null);
    if (rescue) return { line: rescue, habit: 'guard' };
  }
  if (finishing(chess, lines[0])) {
    const room = (l: Line) => {
      const position = after(fen, l.pv[0]);
      return position.isStalemate() ? 99 : kingRoom(position);
    };
    const now = flipped ? kingRoom(new Chess(flipped)) : 9;
    const box = [...close].sort((a, b) => room(a) - room(b))[0];
    if (room(box) < now) return { line: box, habit: 'finish' };
  }
  const castle = find(isCastle);
  if (castle && chess.moveNumber() > 3) return { line: castle, habit: 'king' };
  if (chess.moveNumber() <= OPENING) {
    const centre = chess.moveNumber() <= 3 && find(m => takesCentre(chess, m));
    if (centre) return { line: centre, habit: 'develop' };
    const develop = find(m => atHome(chess, me).includes(m.from) && !/[ah]/.test(m.to[0])) ?? find(m => atHome(chess, me).includes(m.from));
    if (develop) return { line: develop, habit: 'develop' };
    const later = find(m => takesCentre(chess, m));
    if (later) return { line: later, habit: 'develop' };
  }
  if (material(chess, me) >= 3) {
    const swap = find(m => isSwap(chess, m));
    if (swap) return { line: swap, habit: 'trade' };
  }
  if (isEndgame(chess)) {
    const run = find(m => m.piece === 'k' || m.piece === 'p');
    if (run) return { line: run, habit: 'endgame' };
  }
  return { line: lines[0], habit: null };
}

/** The question to ask here, and the squares it is about. Only ever says what is true of the suggested move. */
function question(fen: string, move: Move, habit: HabitId | null, threatened: Square | null): Pick<Hint, 'title' | 'squares'> {
  const chess = new Chess(fen);
  if (chess.isCheck()) return { title: 'You are in check', squares: [] };
  if (threatened && habit !== 'forcing' && habit !== 'finish') return { title: 'Your ' + NAME[chess.get(threatened)!.type] + ' is in danger', squares: [threatened] };
  switch (habit) {
    case 'develop':
      if (move.piece === 'p') return { title: 'Can a pawn take the centre?', squares: [] };
      return { title: 'Bring out a knight or bishop', squares: atHome(chess, chess.turn()) };
    case 'king':
      return { title: 'Is your king safe yet?', squares: [] };
    case 'fork':
      return { title: 'Can one move attack two things?', squares: [] };
    case 'guard':
      return { title: 'What can they take?', squares: [] };
    case 'trade':
      return { title: 'You are ahead. Can you swap pieces?', squares: [] };
    case 'endgame':
      return { title: move.piece === 'k' ? 'Can your king step up?' : 'Can a pawn move up?', squares: [] };
    case 'finish':
      return { title: 'Box in their king', squares: [] };
    case 'forcing':
      return { title: 'Any check, capture or threat?', squares: [] };
  }
  if (forks(fen, move).length) return { title: 'Can one move attack two things?', squares: [] };
  if (move.captured || isCheck(move) || reasonFor(fen, toUci(move))?.kind === 'attack') return { title: 'Any check, capture or threat?', squares: [] };
  if ('nbrq'.includes(move.piece)) return { title: `Can your ${NAME[move.piece]} do more?`, squares: [move.from] };
  return { title: ROUTINE, squares: [] };
}

/** Help before a move: what they threaten, and which habit points to a strong move. */
export async function hint(engine: Engine, fen: string, lines: Line[], _last?: LastMove): Promise<Hint> {
  const { line, habit } = teachable(fen, lines);
  const best = moveFrom(fen, line.pv[0]);
  const chess = new Chess(fen);
  const reason = reasonFor(fen, line.pv[0], finishing(chess, lines[0]));
  const result: Hint = {
    habit,
    ...question(fen, best, habit, null),
    threat: null,
    threatMove: null,
    move: line.pv[0],
    moveText: cap(say(best)),
    reason: reason && `It ${reason.text}.`,
    clue: null,
    clueSquares: []
  };
  const flipped = passTurn(fen);
  if (!flipped || new Chess(flipped).isGameOver()) return result;
  // Let them move twice in a row: Stockfish's favourite move is what they are threatening.
  const [plan] = await engine.search(flipped, { depth: 10, movetime: 800 });
  if (!plan) return result;
  const theirs = new Chess(flipped);
  const move = moveFrom(flipped, plan.pv[0]);
  if (isMate(move)) {
    result.threat = `They threaten checkmate with ${quietName(move)}.`;
    if (!isMate(best)) result.title = best.san.endsWith('+') || !hasMate(after(fen, line.pv[0]).fen()) ? 'Stop the checkmate' : 'They threaten checkmate';
    result.squares = [];
  } else if (move.captured && gainOf(theirs, move) >= 1) {
    result.threat = `Their ${NAME[move.piece]} can take your ${NAME[move.captured]} on ${move.to}.`;
    Object.assign(result, question(fen, best, habit, move.to));
  }
  if (result.threat) result.threatMove = plan.pv[0];
  return result;
}

/** Judges a move that has been played from `fen`. `lines` is the study of `fen`. */
export async function judge(engine: Engine, fen: string, lines: Line[], uci: string, _last?: LastMove): Promise<Advice> {
  let mine = lines.find(l => l.pv[0] === uci);
  if (!mine) [mine] = await engine.search(fen, { depth: DEPTH, only: [uci], movetime: LIMIT });
  return explain(fen, lines, mine);
}

export function explain(fen: string, lines: Line[], mine: Line): Advice {
  const advice = verdict(fen, lines, mine);
  const slip = isSlip(advice.grade);
  if (advice.betterMove) {
    const better = reasonFor(fen, advice.betterMove, finishing(new Chess(fen), lines[0]));
    advice.reason = better ? `It ${better.text}.` : null;
    if (!better && slip && advice.given >= 2 && !prizes(after(fen, advice.betterMove)).length) advice.reason = 'It leaves nothing for them to take.';
  }
  advice.chance = tested(fen, lines, mine, advice);
  // Stopping the game is for lessons: a rule to learn, or something lost. A small slow move only gets a word in passing.
  const slow = advice.grade === 'weak' && advice.given === 0 && !!advice.habit && SLOW.includes(advice.habit);
  advice.pause = slip && !slow && (advice.habit !== null || advice.given >= 2);
  return advice;
}

/** Habits about using your moves well, where one small slip does no harm yet. */
const SLOW: HabitId[] = ['develop', 'king', 'trade', 'endgame', 'finish'];

/** Material lost beyond what was lost anyway. */
function givenAway(fen: string, best: Line, mine: Line): number {
  const me = new Chess(fen).turn();
  return Math.max(0, Math.min(0, lineGain(fen, best.pv, me)) - lineGain(fen, mine.pv, me));
}

/** The habits that this move really put to the test. Finding nothing to do well or badly counts for nothing. */
function tested(fen: string, lines: Line[], mine: Line, advice: Advice): Advice['chance'] {
  const chess = new Chess(fen);
  const move = moveFrom(fen, mine.pv[0]);
  const position = after(fen, mine.pv[0]);
  const slip = isSlip(advice.grade);
  const flipped = passTurn(fen);
  const chance: Advice['chance'] = {};
  const theirs = flipped ? new Chess(flipped) : null;

  if (theirs && (hasMate(flipped!) || looseSquares(theirs).length)) chance.threat = !slip || advice.loss < 6;
  else {
    // They had something to take, or you moved to where they could.
    const reachable = theirs?.moves({ verbose: true }).some(m => m.captured && m.captured !== 'p');
    if (advice.given >= 2) chance.guard = false;
    else if (reachable || chess.attackers(move.to, other(move.color)).length) chance.guard = !slip || advice.habit !== 'guard';
  }
  const top = winChance(lines[0]);
  const prize = lines.some(l => {
    const m = moveFrom(fen, l.pv[0]);
    return top - winChance(l) <= SAME && (isMate(m) || (!!m.captured && gainOf(chess, m) >= 2));
  });
  if (prize) chance.forcing = !slip;
  if (move.captured && chess.attackers(move.to, other(move.color)).length) chance.count = gainOf(chess, move) >= 0;
  const { habit } = teachable(fen, lines);
  if (habit === 'develop' || habit === 'king' || habit === 'fork' || habit === 'trade' || habit === 'endgame' || habit === 'finish') {
    const kept = !slip && (habit !== 'king' || isCastle(move)) && (habit !== 'fork' || forkTargets(position, move.to).length > 0);
    // Another good move instead is neither kept nor missed.
    if (kept || slip) chance[habit] = kept;
  }
  if (slip && advice.habit) chance[advice.habit] = false;
  if (!slip && advice.habit === 'air') chance.air = true;
  if (!slip && advice.habit === 'pin') chance.pin = true;
  return chance;
}

function verdict(fen: string, lines: Line[], mine: Line): Advice {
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
    given: givenAway(fen, best, mine),
    pause: false,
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
  if (position.isStalemate() && isSlip(advice.grade))
    return tell('finish', 'Their king has no move and is not in check. That is stalemate, so the game is a draw.');
  const reply = mine.pv[1] ? moveFrom(position.fen(), mine.pv[1]) : null;
  const replyGain = reply?.captured ? gainOf(position, reply) : 0;
  const ahead = material(chess, me) >= 3;

  // When one side is far ahead, losing a piece barely moves the winning chances. It is still worth a warning.
  if (!isSlip(advice.grade) && best.cp - mine.cp >= 250 && replyGain >= 2 && advice.given >= 2) advice.grade = 'weak';
  // The coach tells you to swap when you are ahead, so an even swap is never a slip while you keep winning.
  if (isSlip(advice.grade) && ahead && isSwap(chess, move) && advice.after >= 80) advice.grade = 'good';
  if (best.mate === 1) {
    if (advice.grade === 'best') advice.grade = 'good';
    return instead(best, 'forcing', `You had checkmate in one move: ${quietName(moveFrom(fen, best.pv[0]))}. Look at every check first.`);
  }
  if (!isSlip(advice.grade)) return praise(fen, chess, move, tell, advice, finishing(chess, best));

  // What the move allows.
  if (reply && isMate(reply)) {
    const shutIn = isBackRankMate(after(position.fen(), mine.pv[1]));
    return shutIn
      ? tell('air', `This allows ${say(reply)}. Your king is shut in behind its own pawns.`, mine.pv[1])
      : tell('threat', `This allows ${say(reply)}.`, mine.pv[1]);
  }
  if (mine.mate !== null && mine.mate < 0 && mine.mate >= -5)
    return tell('threat', `They can now force checkmate in ${-mine.mate} moves, starting with ${say(reply!)}.`, mine.pv[1]);
  if (reply && move.captured && reply.to === move.to && gainOf(chess, move) < 0)
    return tell(
      'count',
      `You took a ${NAME[move.captured]} worth ${VALUE[move.captured]}, but their ${NAME[reply.piece]} can take your ${NAME[move.piece]} worth ${VALUE[move.piece]}.`,
      mine.pv[1]
    );
  if (reply?.captured && replyGain >= 1 && lineGain(fen, mine.pv, me) < 0) {
    if (reply.captured !== 'p' && between(reply.from, reply.to).includes(move.from))
      return tell('pin', `Their ${NAME[reply.piece]} can take your ${NAME[reply.captured]}. Your ${NAME[move.piece]} was the only thing in its way.`, mine.pv[1]);
    return tell('guard', loosePiece(fen, position, move, reply, replyGain), mine.pv[1]);
  }

  // What the move missed.
  if (best.mate !== null && best.mate > 0 && best.mate <= 4)
    return instead(best, 'forcing', `You had a forced checkmate in ${best.mate} moves, starting with ${say(moveFrom(fen, best.pv[0]))}.`);
  if (betterMove.captured && gainOf(chess, betterMove) > 0) {
    const free = isFree(chess, betterMove);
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
  const good = reasonFor(fen, pick.line.pv[0], finishing(chess, best));
  if (good?.kind === 'save') {
    const danger = saved(fen, betterMove)!.from;
    if (captureGain(position, danger) > 0) return tell('guard', `Your ${NAME[chess.get(danger)!.type]} on ${danger} was in danger, and it still is.`);
  }
  if (chess.moveNumber() <= OPENING) {
    const home = atHome(chess, me);
    if (isCastle(betterMove)) return tell('king', 'This was a good time to castle. Your king is still in the middle.');
    if (move.piece === 'k' && !chess.isCheck() && Object.values(chess.getCastlingRights(me)).some(Boolean))
      return tell('king', "Once the king has moved, you can't castle any more.");
    if (move.piece === 'n' && betterMove.from === move.from && /[ah]/.test(move.to[0]) && !/[ah]/.test(betterMove.to[0]))
      return tell('develop', `A knight on the edge reaches few squares. From ${betterMove.to} it reaches more.`);
    if (home.includes(betterMove.from) && !home.includes(move.from)) {
      if (move.piece === 'q' && chess.moveNumber() <= 8) return tell('develop', 'The queen came out early, where smaller pieces can chase her. Bring those out first.');
      if ('nb'.includes(move.piece)) return tell('develop', `Your ${NAME[move.piece]} was already out, and other pieces are still at home. Bring out a new one.`);
      const asleep = atHome(position, me).length;
      const count = ['none', 'one', 'two', 'three', 'all'][asleep];
      return tell('develop', `After this move, ${count} of your four knights and bishops ${asleep === 1 ? 'is' : 'are'} still on ${asleep === 1 ? 'its' : 'their'} starting ${asleep === 1 ? 'square' : 'squares'}.`);
    }
    if (takesCentre(chess, betterMove) && !takesCentre(chess, move)) return tell('develop', `The centre was yours to take with ${quietName(betterMove)}.`);
  }
  if (ahead && isSwap(chess, betterMove)) return tell('trade', `You are ahead, so an even swap was good for you: ${quietName(betterMove)}.`);
  if (good?.kind === 'attack' || good?.kind === 'fork') return tell('forcing', `You had a threat to make with ${quietName(betterMove)}.`);
  if (pick.habit === 'finish') return tell('finish', 'You are winning. Look for moves that leave their king fewer squares.');
  if (isEndgame(chess) && betterMove.piece === 'k' && move.piece !== 'k')
    return tell('endgame', 'Few pieces are left, so your king is safe to come out and help.');
  if (isEndgame(chess) && betterMove.piece === 'p' && move.piece !== 'p')
    return tell('endgame', 'Few pieces are left, so this was the moment to push a pawn.');
  return tell(null, `${reply ? `Their best answer is ${say(reply)}. ` : ''}${good ? 'There was a stronger move.' : 'I have no simple rule for this one.'}`, mine.pv[1] ?? null);
}

/** The captured piece looks guarded, but every guard is stuck in front of its king. */
function guardIsPinned(fen: string, capture: Move): boolean {
  const chess = after(fen, toUci(capture));
  if (chess.isCheck()) return false;
  return chess.attackers(capture.to, chess.turn()).length > 0 && !chess.moves({ verbose: true }).some(m => m.to === capture.to);
}

function loosePiece(fen: string, position: Chess, move: Move, reply: Move, gain: number): string {
  const piece = NAME[reply.captured!];
  const theirs = `Their ${NAME[reply.piece]} can take`;
  const end = isFree(position, reply) ? ' for free' : ' and come out ahead';
  if (move.to === reply.to) return `Your ${piece} isn't safe there. ${theirs} it${end}.`;
  const flipped = passTurn(fen);
  const already = flipped !== null && captureGain(new Chess(flipped), reply.to) >= gain;
  return already ? `Your ${piece} on ${reply.to} was already in danger. ${theirs} it${end}.` : `${theirs} your ${piece} on ${reply.to}${end}.`;
}

const PRAISE: Partial<Record<ReasonKind, HabitId>> = {
  promote: 'endgame', swap: 'trade', attack: 'forcing', develop: 'develop', centre: 'develop', castle: 'king', run: 'endgame', king: 'endgame', box: 'finish'
};

function praise(fen: string, chess: Chess, move: Move, tell: (habit: HabitId | null, why: string) => Advice, advice: Advice, winning: boolean): Advice {
  const done = (habit: HabitId | null, why: string): Advice => {
    const result = tell(habit, why);
    return advice.grade === 'best' ? { ...result, better: null, betterMove: null } : result;
  };
  const position = after(fen, toUci(move));
  if (move.captured) {
    const gain = gainOf(chess, move);
    if (gain > 0) return isFree(chess, move) ? done('forcing', `You took a free ${NAME[move.captured]}.`) : done('count', 'You counted the trade, and you come out ahead.');
    if (isSwap(chess, move) && material(chess, chess.turn()) >= 3) return done('trade', 'You are ahead, so an even swap helps you.');
    if (gain === 0) return done('count', 'You counted the trade, and it is even.');
  }
  const targets = forkTargets(position, move.to);
  if (targets.length) return done('fork', `You attacked ${both(targets, 'their')} at the same time.`);
  const flipped = passTurn(fen);
  if (flipped) {
    if (hasMate(flipped) && !position.isCheck() && !hasMate(position.fen())) {
      const danger = new Chess(flipped).moves({ verbose: true }).find(isMate)!;
      return isBackRankMate(after(flipped, toUci(danger)))
        ? done('air', 'They were threatening checkmate on your back row, and you stopped it.')
        : done('threat', 'They were threatening checkmate, and you stopped it.');
    }
    const rescue = saved(fen, move);
    if (rescue) return done('guard', `Your ${NAME[chess.get(rescue.from)!.type]} on ${rescue.from} was in danger, and now it is safe.`);
  }
  if (isCastle(move)) return done('king', 'You castled. Your king is tucked away and a rook joins the game.');
  const reason = reasonFor(fen, toUci(move), winning);
  if (reason?.kind === 'develop') return done('develop', `You brought out a new ${NAME[move.piece]}.`);
  if (reason?.kind === 'centre') return done('develop', `This ${reason.text}.`);
  if (reason) return done(PRAISE[reason.kind] ?? null, `This ${reason.text}.`);
  return done(null, advice.grade === 'best' ? 'A strong, solid move.' : 'A solid move.');
}
