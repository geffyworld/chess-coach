/* Turns Stockfish's verdict on a move into one plain-English tip tied to one habit. */
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import { winChance, type Engine, type Line } from './engine.ts';
import { both,
  NAME, VALUE, atHome, between, captureGain, forkTargets, gainOf, hasMate, isBackRankMate, isEndgame, isFree,
  kingRoom, lineGain, material, moveFrom, other, passTurn, playUci, prizes, say, toUci
} from './board-facts.ts';
import { whyBetter } from './compare.ts';
import type { HabitId } from './habits.ts';
import { aimOf, ifYouWait, purpose, quietHabit, readPlan, whole, type Plan } from './purpose.ts';
import { tactic, type TacticKind } from './tactics.ts';
import { reasonFor, saved, takesCentre, takingBack, theirReason, type LastMove, type Reason, type ReasonKind } from './reasons.ts';

export type { LastMove } from './reasons.ts';

/** The routine, for when no single habit stands out. */
export const ROUTINE = 'Threat? Check or capture? Safe?';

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
  /** A line to remember from a good quiet move that no habit covers. */
  motto?: string;
  better: string | null;
  betterMove: string | null;
  /** Their strongest answer, when it is what makes the move bad. */
  reply: string | null;
  /** Why the better move is good, read off the board. Null when nothing simple explains it. */
  reason: string | null;
  /** Set when you skipped a win while still doing fine. `why` already says it. */
  fine?: string;
  /** You had checkmate in one and played something else. */
  missedMate?: true;
  /** Material this move loses, in pawns. 0 if none. A piece dropped on the way to a forced checkmate counts too, though the grade stays kind. */
  given: number;
  /** Material a good move won, in pawns. Set when it is worth showing. */
  won?: number;
  /** Material you walked past while the game stayed about as good as it was, in pawns. */
  skipped?: number;
  /** Every move allowed checkmate, so there was nothing to choose. Show `why` without a grade. */
  hopeless?: true;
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
  /** When nothing is threatened: what they would like to do next, and its first move. */
  plan: string | null;
  planMove: string | null;
  /** The idea of the suggested move, without the move. */
  aim: string | null;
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
/** When no habit fits the best move, one this close that can be explained teaches more. */
const NEAR = 5;
/** A loss of this many hundredths of a pawn is real, however lopsided the game is. */
const REAL = 100;
/** How long the opening habits apply, in moves. */
const OPENING = 12;
/** A slip that costs this much winning chance needs its real cause, never a rule of thumb. */
const SERIOUS = 12;
/** Answers that show at once why a move was bad. */
const SHARP: ReasonKind[] = ['attack', 'fork', 'threaten', 'pin', 'stuck', 'skewer', 'uncover', 'unguard', 'win', 'promote', 'back', 'push'];

/** Habits about one clever move. */
const IDEAS: HabitId[] = ['fork', 'pin', 'behind'];
/** What to ask, and what to look for, before a move with one of these ideas. */
const ASK: Record<TacticKind, [title: string, clue: string]> = {
  fork: ['Can one move attack two things?', 'It can attack two things at once.'],
  threaten: ['Can you threaten checkmate?', 'It can get close to their king.'],
  pin: ['Can you pin a piece?', 'What stands in front of their king or queen?'],
  stuck: ["Which of their pieces can't move?", 'It can attack a piece that is stuck.'],
  skewer: ['Do two of their pieces stand in a line?', 'It can attack the one in front.'],
  uncover: ['Is one of your pieces in the way?', 'What opens up when it moves?'],
  unguard: ['Can you take a guard?', 'It can take a piece that guards another.']
};

const cap = (text: string) => text[0].toUpperCase() + text.slice(1);
const isMate = (move: Move) => move.san.endsWith('#');
const isCheck = (move: Move) => move.san.endsWith('+');
const isCastle = (move: Move) => move.isKingsideCastle() || move.isQueensideCastle();
const quietName = (move: Move) => say(move).replace(/, check(mate)?$/, '');

export async function study(engine: Engine, fen: string): Promise<Line[]> {
  return preferQueen(engine, fen, await engine.search(fen, { depth: DEPTH, lines: 4, movetime: LIMIT }));
}

/** Stockfish doesn't care what a pawn becomes if it is taken at once. A new player should hear "queen" unless something else is really better. */
export async function preferQueen(engine: Engine, fen: string, lines: Line[]): Promise<Line[]> {
  const less = (line: Line) => /[nbr]$/.test(line.pv[0]);
  for (const step of new Set(lines.filter(less).map(l => l.pv[0].slice(0, 4)))) {
    const queen = lines.find(l => l.pv[0] === `${step}q`) ?? (await engine.search(fen, { depth: DEPTH, only: [`${step}q`], movetime: LIMIT }))[0];
    const others = lines.filter(l => less(l) && l.pv[0].startsWith(step));
    if (winChance(others[0]) - winChance(queen) > SAME || (others[0].mate === 1 && queen.mate !== 1)) continue;
    lines = [...lines.filter(l => !others.includes(l) && l !== queen), queen].sort((a, b) => b.cp - a.cp);
  }
  return lines;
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
export function teachable(fen: string, lines: Line[], last?: LastMove): { line: Line; habit: HabitId | null } {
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
  const back = find(m => takingBack(chess, m, last) !== null);
  if (back) return { line: back, habit: 'count' };
  const capture = find(m => !!m.captured && gainOf(chess, m) > 0);
  if (capture) return { line: capture, habit: 'forcing' };
  const fork = find((m, l) => forks(fen, m).length > 0 && lineGain(fen, l.pv, me) >= 2);
  if (fork) return { line: fork, habit: 'fork' };
  // The same for the other ideas, when they really win something.
  const clever = find((m, l) => IDEAS.includes(tactic(fen, m)?.habit ?? 'forcing') && lineGain(fen, l.pv, me) >= 2);
  if (clever) return { line: clever, habit: tactic(fen, moveFrom(fen, clever.pv[0]))!.habit };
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
  // A check for its own sake teaches nothing, so it is only suggested when it is Stockfish's own choice.
  const near = lines.find((l, i) => {
    if (lines[0].mate !== null || l.mate !== null || top - winChance(l) > NEAR || lines[0].cp - l.cp > 60) return false;
    const reason = reasonFor(fen, l.pv[0], false, last);
    return !!reason && (reason.kind !== 'check' || i === 0);
  });
  return { line: near ?? lines[0], habit: null };
}

/** The question to ask here, and the squares it is about. Only ever says what is true of the suggested move. */
function question(fen: string, move: Move, habit: HabitId | null, threatened: Square | null, why: Reason | null = reasonFor(fen, toUci(move))): Pick<Hint, 'title' | 'squares'> {
  const chess = new Chess(fen);
  if (chess.isCheck()) return { title: 'You are in check', squares: [] };
  if (threatened && habit !== 'forcing' && habit !== 'finish') return { title: 'Your ' + NAME[chess.get(threatened)!.type] + ' is in danger', squares: [threatened] };
  switch (habit) {
    case 'count':
      return { title: 'They took. Can you take back?', squares: [move.to] };
    case 'develop':
      if (move.piece === 'p') return { title: 'Can a pawn step into the middle?', squares: ['d4', 'e4', 'd5', 'e5'] };
      return { title: 'Bring out a knight or bishop', squares: atHome(chess, chess.turn()) };
    case 'king':
      return { title: 'Is your king safe yet?', squares: [] };
    case 'fork':
      return { title: 'Can one move attack two things?', squares: [] };
    case 'pin':
    case 'behind':
      return { title: ASK[tactic(fen, move)!.kind][0], squares: [] };
    case 'guard':
      return { title: 'What can they take?', squares: [] };
    case 'trade':
      return { title: 'You are ahead. Can you swap pieces?', squares: [] };
    case 'endgame':
      return { title: move.piece === 'k' ? 'Can your king step up?' : 'Can a pawn move up?', squares: [] };
    case 'finish':
      return { title: 'rq'.includes(move.piece) && reasonFor(fen, toUci(move), true)?.kind === 'box' ? 'Which row can you take away from their king?' : 'Where can their king still go?', squares: [] };
    case 'forcing':
      return { title: 'Any check, capture or threat?', squares: [] };
  }
  if (forks(fen, move).length) return { title: 'Can one move attack two things?', squares: [] };
  const kind = why?.kind;
  if (kind && kind in ASK) return { title: ASK[kind as TacticKind][0], squares: [] };
  if (move.captured || isCheck(move) || kind === 'attack') return { title: 'Any check, capture or threat?', squares: [] };
  const quiet = quietHabit(fen, move, why);
  if (quiet) return { title: quiet.ask, squares: kind === 'keep' || !'nbrq'.includes(move.piece) ? [] : [move.from] };
  switch (kind) {
    case 'save':
      return { title: 'What can they take?', squares: [] };
    case 'run':
      return { title: 'Can a pawn move up?', squares: [] };
    case 'air':
      return { title: 'Can your king get out?', squares: [] };
    case 'open':
      return { title: 'Can you open a line?', squares: [] };
    case 'push':
      return { title: 'Can a pawn move up?', squares: [] };
    case 'offer':
      return { title: 'Is there a good swap?', squares: [] };
    case 'guard':
      return { title: 'Which of your pieces needs a guard?', squares: [] };
  }
  if ('nbrq'.includes(move.piece)) return { title: `Can your ${NAME[move.piece]} do more?`, squares: [move.from] };
  return { title: move.piece === 'p' ? 'Can a pawn move up?' : 'Could your king stand better?', squares: [] };
}

/** Where to look, without giving the move away. Says something the title doesn't. */
function clue(fen: string, best: Move, habit: HabitId | null, threat: Move | null, reason: Reason | null): Pick<Hint, 'clue' | 'clueSquares'> {
  const chess = new Chess(fen);
  const me = chess.turn();
  const at = (clue: string, ...clueSquares: Square[]) => ({ clue, clueSquares });
  const mover = `your ${NAME[best.piece]} on ${best.from}`;
  const king = chess.findPiece({ type: 'k', color: other(me) })[0];
  if (isMate(best)) return at('You can give checkmate now. Which check leaves their king nowhere to go?', king);
  if (chess.isCheck()) return best.piece === 'k' ? at('Your king has to step away. Which square is safe?', best.from) : best.captured ? at('You can take the piece that gives check.', best.to) : at('You can block this check.', chess.findPiece({ type: 'k', color: me })[0]);
  if (reason?.kind === 'back') return at(`Which of your pieces can reach ${best.to}?`, best.to);
  if (best.captured && gainOf(chess, best) > 0) return at(`Look at their ${NAME[best.captured]} on ${best.to}. ${isFree(chess, best) ? 'Does anything guard it?' : 'Is it worth more than what you would lose?'}`, best.to);
  if (reason && reason.kind in ASK) return at(`Look at ${mover}. ${ASK[reason.kind as TacticKind][1]}`, best.from);
  if (threat && (isMate(threat) || threat.promotion) && reason?.kind === 'stop') return at(`They want to reach ${threat.to}. How can you stop that?`, threat.to);
  if (reason?.kind === 'save') {
    const rescue = saved(fen, best)!;
    if (rescue.from === best.from) return at('This one should run. Where is it safe?', rescue.from);
    if (best.captured) return at('Can you take the attacker?', best.to);
    return at(reason.text.startsWith('blocks') ? 'You can put something in the way.' : 'You can keep it where it is and give it a guard.', rescue.from);
  }
  if (isCastle(best)) return at('Your king and rook can move together.', best.from);
  if (habit === 'develop') return at(best.piece === 'p' ? `Look at your pawn on ${best.from}.` : `Your ${NAME[best.piece]} on ${best.from} hasn't moved yet.`, best.from);
  if (reason?.kind === 'swap') return at(`Look at their ${NAME[best.captured!]} on ${best.to}. An even swap is there.`, best.to);
  if (reason?.kind === 'box') return at(`Look at ${mover}. It can take squares away from their king.`, best.from, king);
  if (reason?.kind === 'attack') return at(`Look at ${mover}. It can attack something.`, best.from);
  if (best.piece === 'p') return at(`Look at your pawn on ${best.from}. What changes if it moves up?`, best.from);
  return at(best.piece === 'k' ? 'Your king has a useful step.' : `Look at ${mover}. Where would it do more?`, best.from);
}

/** Their pawn that could become a queen at once without being taken, starting with the move they like best. */
function safeQueen(theirs: Chess, first: Move): Move | null {
  return [first, ...theirs.moves({ verbose: true })].find(m => m.promotion === 'q' && !captureGain(after(theirs.fen(), toUci(m)), m.to)) ?? null;
}

/** Help before a move: what they threaten, and which habit points to a strong move. */
export async function hint(engine: Engine, fen: string, lines: Line[], last?: LastMove): Promise<Hint> {
  const { line, habit } = teachable(fen, lines, last);
  const best = moveFrom(fen, line.pv[0]);
  const chess = new Chess(fen);
  const flipped = passTurn(fen);
  // Let them move twice in a row: Stockfish's favourite move is what they are after.
  const wait = await ifYouWait(engine, fen);
  const plan = wait && readPlan(flipped!, wait.pv);
  const reason = purpose(fen, line.pv, finishing(chess, lines[0]), last, plan, true);
  const result: Hint = {
    habit,
    ...question(fen, best, habit, null, reason),
    threat: null,
    threatMove: null,
    plan: plan && plan.text,
    planMove: plan && plan.move,
    aim: isMate(best) || chess.isCheck() ? null : aimOf(reason),
    move: line.pv[0],
    moveText: cap(say(best)),
    reason: reason && `It ${whole(reason).text}.`,
    ...clue(fen, best, habit, null, reason)
  };
  if (!flipped || !wait) return result;
  const theirs = new Chess(flipped);
  let move = moveFrom(flipped, wait.pv[0]);
  const queening = safeQueen(theirs, move);
  if (isMate(move)) {
    result.threat = `They threaten checkmate with ${quietName(move)}.`;
    if (!isMate(best)) result.title = best.san.endsWith('+') || !hasMate(after(fen, line.pv[0]).fen()) ? 'Stop the checkmate' : 'They threaten checkmate';
    result.squares = [];
  } else if (move.captured && gainOf(theirs, move) >= 1) {
    result.threat = `Their ${NAME[move.piece]} can take your ${NAME[move.captured]} on ${move.to}.`;
    Object.assign(result, question(fen, best, habit, move.to));
  } else if (queening) {
    move = queening;
    result.threat = `Their pawn can become a queen on ${move.to}.`;
    if (!chess.isCheck() && !isMate(best)) Object.assign(result, { title: 'Their pawn is about to become a queen', squares: [move.from] });
  }
  if (result.threat) {
    result.threatMove = toUci(move);
    // A threat comes before any plan.
    result.plan = result.planMove = result.aim = null;
    result.reason = reason && `It ${whole(purpose(fen, line.pv, finishing(chess, lines[0]), last)!).text}.`;
    Object.assign(result, clue(fen, best, habit, move, reason));
  }
  return result;
}

/** Judges a move that has been played from `fen`. `lines` is the study of `fen`. */
export async function judge(engine: Engine, fen: string, lines: Line[], uci: string, last?: LastMove): Promise<Advice> {
  let mine = lines.find(l => l.pv[0] === uci);
  if (!mine) [mine] = await engine.search(fen, { depth: DEPTH, only: [uci], movetime: LIMIT });
  const move = moveFrom(fen, uci);
  // What a quiet move is for may be to spoil their plan.
  const quiet = !move.captured && !isCheck(move) && lines[0].mate === null && mine.mate === null;
  const wait = quiet ? await ifYouWait(engine, fen) : null;
  return explain(fen, lines, mine, last, wait && readPlan(passTurn(fen)!, wait.pv));
}

export function explain(fen: string, lines: Line[], mine: Line, last?: LastMove, plan: Plan | null = null): Advice {
  const advice = verdict(fen, lines, mine, last, plan);
  if (advice.hopeless) return advice;
  const slip = isSlip(advice.grade);
  if (slip && !advice.betterMove && lines[0].pv[0] !== mine.pv[0]) Object.assign(advice, { betterMove: lines[0].pv[0], better: cap(say(moveFrom(fen, lines[0].pv[0]))) });
  if (advice.betterMove) {
    const winning = finishing(new Chess(fen), lines[0]);
    const why = (pv: string[]) => {
      const reason = purpose(fen, pv, winning, last, plan, !!plan && advice.reply === plan.move);
      return reason && whole(reason);
    };
    const better = why(lines.find(l => l.pv[0] === advice.betterMove)?.pv ?? [advice.betterMove]);
    advice.reason = whyBetter(fen, mine.pv[0], advice.betterMove, better, why(mine.pv), slip);
    if (!better && slip && advice.given >= 2 && !prizes(after(fen, advice.betterMove)).length) advice.reason = 'It leaves nothing for them to take.';
  }
  advice.chance = tested(fen, lines, mine, advice);
  // Stopping the game is for lessons: a rule to learn, or something lost. A small slow move only gets a word in passing.
  const slow = advice.grade === 'weak' && advice.given === 0 && !!advice.habit && SLOW.includes(advice.habit);
  // While the game stays won, only a lost rook or queen is worth stopping for.
  const minor = advice.given > 0 && ((advice.loss <= 6 && advice.given < VALUE.r) || (advice.given === 1 && advice.grade === 'weak'));
  // A threat you could have made is a tip, not a loss.
  const wins = lines.some(l => l.pv[0] === advice.betterMove && lineGain(fen, l.pv, new Chess(fen).turn()) >= 2);
  const idle = advice.grade === 'weak' && advice.given === 0 && (advice.habit === 'forcing' || (!wins && !!advice.habit && IDEAS.includes(advice.habit))) && !advice.missedMate && !(advice.betterMove && moveFrom(fen, advice.betterMove).captured);
  const passed = advice.loss <= 6 && (advice.skipped ?? VALUE.r) < VALUE.r;
  advice.pause = slip && !slow && !minor && !idle && !passed && (advice.habit !== null || advice.given >= 2);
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
  if (prize || advice.fine) chance.forcing = !slip && !advice.fine;
  if (move.captured && chess.attackers(move.to, other(move.color)).length) chance.count = gainOf(chess, move) >= 0;
  const { habit } = teachable(fen, lines);
  if (habit === 'develop' || habit === 'king' || (habit && IDEAS.includes(habit)) || habit === 'trade' || habit === 'endgame' || habit === 'finish') {
    const kept = !slip && (habit !== 'king' || isCastle(move)) && (!IDEAS.includes(habit) || tactic(fen, move)?.habit === habit);
    // Another good move instead is neither kept nor missed.
    // A big slip has a cause of its own, so it says nothing about how you open a game.
    const elsewhere = advice.loss >= SERIOUS && (habit === 'develop' || habit === 'king');
    if (kept || (slip && !elsewhere)) chance[habit] = kept;
  }
  if (slip && advice.habit) chance[advice.habit] = false;
  if (!slip && advice.habit === 'air') chance.air = true;
  if (!slip && !advice.fine && advice.habit && IDEAS.includes(advice.habit)) chance[advice.habit] = true;
  return chance;
}

/** The most valuable piece you lose along a line, up to the first pause in the captures. */
function victim(fen: string, pv: string[]): { by: Move; piece: PieceSymbol } | null {
  const chess = new Chess(fen);
  const me = chess.turn();
  let worst: { by: Move; piece: PieceSymbol } | null = null;
  for (let i = 0; i < pv.length; i++) {
    const move = playUci(chess, pv[i]);
    if (move.color !== me && move.captured && (!worst || VALUE[move.captured] > VALUE[worst.piece])) worst = { by: move, piece: move.captured };
    if (i >= 1 && (!pv[i + 1] || (!moveFrom(chess.fen(), pv[i + 1]).captured && !chess.isCheck()))) break;
  }
  return worst;
}

function verdict(fen: string, lines: Line[], mine: Line, last?: LastMove, plan: Plan | null = null): Advice {
  const chess = new Chess(fen);
  const me = chess.turn();
  const best = lines[0];
  const move = moveFrom(fen, mine.pv[0]);
  const pick = teachable(fen, lines, last);
  const betterMove = moveFrom(fen, pick.line.pv[0]);
  const loss = Math.max(0, winChance(best) - winChance(mine));
  // The move you played is never offered back to you as a better one.
  const same = pick.line.pv[0] === mine.pv[0];

  const advice: Advice = {
    grade: gradeOf(loss),
    loss,
    before: winChance(best),
    after: Math.min(winChance(mine), winChance(best)),
    habit: null,
    why: '',
    better: same ? null : cap(say(betterMove)),
    betterMove: same ? null : pick.line.pv[0],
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

  if (isMate(move)) return { ...tell('forcing', 'Checkmate! Nothing beats that.'), better: null, betterMove: null };

  if (best.mate === -1)
    return { ...tell(null, "Checkmate can't be stopped here. Look back in the review for where it started."), grade: 'good', better: null, betterMove: null, given: 0, hopeless: true };

  const position = after(fen, mine.pv[0]);
  if (position.isStalemate() && isSlip(advice.grade))
    return tell('finish', 'Their king has no move and is not in check. That is stalemate, so the game is a draw.');
  const reply = mine.pv[1] ? moveFrom(position.fen(), mine.pv[1]) : null;
  const replyGain = reply?.captured ? gainOf(position, reply) : 0;
  const ahead = material(chess, me) >= 3;

  // A piece offered with check, or on the quickest way to checkmate, is not lost by accident.
  const mating = mine.mate !== null && mine.mate > 0;
  if (mating && (isCheck(move) || (best.mate !== null && best.mate > 0 && mine.mate! <= best.mate))) advice.given = 0;
  // When one side is far ahead, losing a piece barely moves the winning chances. It is still a mistake.
  const costly = advice.given >= 2 && best.cp - mine.cp >= REAL;
  if (costly) advice.grade = advice.given >= 3 ? 'bad' : advice.grade === 'bad' ? 'bad' : 'weak';
  // Nothing better was there, so nothing was given away.
  // The line may still lose a piece, and then no trade on the way is worth praise.
  const loses = advice.given >= 2 || lineGain(fen, mine.pv, me) <= -2;
  const doomed = loses && !costly && !isSlip(advice.grade) ? victim(fen, mine.pv) : null;
  if (doomed && !mating) advice.given = 0;
  // The coach tells you to swap when you are ahead, so an even swap is never a slip while you keep winning.
  if (isSlip(advice.grade) && !costly && ahead && isSwap(chess, move) && advice.after >= 80) advice.grade = 'good';
  if (best.mate === 1) {
    advice.missedMate = true;
    if (!isSlip(advice.grade)) advice.grade = mine.mate !== null && mine.mate > 0 ? 'good' : 'weak';
    return instead(best, 'forcing', `You had checkmate in one move: ${quietName(moveFrom(fen, best.pv[0]))}. Look at every check first.`);
  }
  if (reply && isMate(reply) && !isSlip(advice.grade) && best.mate !== null && best.mate < -1) advice.grade = 'weak';
  if (!isSlip(advice.grade)) {
    const skipped = missed(fen, chess, best, mine);
    if (skipped) {
      if (skipped.gain >= 3) {
        advice.grade = 'weak';
        return { ...instead(best, skipped.habit, cap(skipped.text)), skipped: skipped.gain };
      }
      if (advice.grade === 'best') advice.grade = 'good';
      const text = `Fine, but ${skipped.text}`;
      return { ...instead(best, skipped.habit, text), fine: text };
    }
    if (doomed && mating && advice.given) {
      advice.grade = 'good';
      return { ...advice, habit: null, why: `Their ${NAME[doomed.by.piece]} can take your ${NAME[doomed.piece]}. You can still force checkmate, but there was a quicker way.` };
    }
    // A capture that comes out ahead, or taking back, is right whatever follows.
    const sound = !!move.captured && (gainOf(chess, move) > 0 || takingBack(chess, move, last) !== null);
    if (doomed && !mating && !sound)
      return {
        ...praised(advice),
        habit: null,
        why: reply?.captured && replyGain >= 2
          ? `Their ${NAME[reply.piece]} can take your ${NAME[reply.captured]}, but there was nothing clearly better.`
          : 'You will lose material here, but there was nothing clearly better.'
      };
    return praise(fen, chess, move, tell, advice, finishing(chess, best), best.mate !== null && mine.mate !== null && mine.mate > 0 && mine.mate <= best.mate, last, mine.pv, plan);
  }
  // Said after any loss that doesn't change who is winning.
  const still = costly && advice.loss <= 6 && advice.after >= 80 ? ' You are still winning, but every piece counts.' : '';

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
      `You took a ${NAME[move.captured]} worth ${VALUE[move.captured]}, but their ${NAME[reply.piece]} can take your ${NAME[move.piece]} worth ${VALUE[move.piece]}.${still}`,
      mine.pv[1]
    );
  if (reply?.captured && replyGain >= 1 && lineGain(fen, mine.pv, me) < 0) {
    if (reply.captured !== 'p' && reply.to !== move.to && between(reply.from, reply.to).includes(move.from))
      return tell('pin', `Their ${NAME[reply.piece]} can take your ${NAME[reply.captured]}. Your ${NAME[move.piece]} was the only thing in its way.`, mine.pv[1]);
    return tell('guard', loosePiece(fen, position, move, reply, replyGain) + still, mine.pv[1]);
  }

  // What the move missed.
  if (best.mate !== null && best.mate > 0 && best.mate <= 4)
    return instead(best, 'forcing', `You had a forced checkmate in ${best.mate} moves, starting with ${say(moveFrom(fen, best.pv[0]))}.`);
  const mineGain = lineGain(fen, mine.pv, me);
  const lost = mineGain <= -2 ? victim(fen, mine.pv) : null;
  const back = takingBack(chess, betterMove, last);
  if (back && !lost) return tell('count', `They took on ${betterMove.to}, and you could have taken back.`);
  if (betterMove.captured && gainOf(chess, betterMove) > 0 && !lost) {
    if (move.captured && move.to === betterMove.to) return tell('count', `Right capture, wrong piece. Take with the ${NAME[betterMove.piece]} instead.`);
    const free = isFree(chess, betterMove);
    if (free && guardIsPinned(fen, betterMove))
      return tell('pin', `You could have taken the ${NAME[betterMove.captured]} on ${betterMove.to}. Its guard is pinned to the king, so nothing can take back.`);
    return tell('forcing', `You could have taken the ${NAME[betterMove.captured]} on ${betterMove.to}${free ? ' for free' : ' and come out ahead'}.`);
  }
  if (reply && mineGain <= -2) {
    const idea = tactic(position.fen(), reply);
    // A pin or a line only explains the loss when it is about the piece that is lost.
    return idea && (idea.kind === 'fork' || (IDEAS.includes(idea.habit) && lost && idea.squares.includes(lost.by.to)))
      ? tell(idea.habit, `This allows ${say(reply)}. It ${theirReason(idea)}.`, mine.pv[1])
      : tell('threat', `Their best answer is ${say(reply)}${lost ? `, and you go on to lose your ${NAME[lost.piece]}` : ', and you go on to lose material'}.${still}`, mine.pv[1]);
  }
  const bestGain = lineGain(fen, pick.line.pv, me);
  if (bestGain >= 2 && bestGain > mineGain) {
    const idea = tactic(fen, betterMove);
    if (idea && IDEAS.includes(idea.habit)) return tell(idea.habit, `You had ${quietName(betterMove)}, which ${idea.text}.`);
    if (betterMove.captured || isCheck(betterMove))
      return tell('forcing', `You had a strong ${betterMove.captured ? 'capture' : 'check'}: ${quietName(betterMove)}. It wins material a few moves later.`);
  }
  const good = reasonFor(fen, pick.line.pv[0], finishing(chess, best), last);
  if (good?.kind === 'save') {
    const danger = saved(fen, betterMove)!.from;
    if (captureGain(position, danger) > 0) return tell('guard', `Your ${NAME[chess.get(danger)!.type]} on ${danger} was in danger, and it still is.`);
  }
  const answer = reply && reasonFor(position.fen(), toUci(reply), false, { uci: toUci(move), captured: move.captured });
  // A slip this big is about what they can do next, not about a rule for the opening.
  const serious = advice.loss >= SERIOUS;
  if (serious && reply && answer && SHARP.includes(answer.kind)) return tell('threat', `Their best answer is ${quietName(reply)}, which ${theirReason(answer)}.`, mine.pv[1]);
  if (chess.moveNumber() <= OPENING && !serious) {
    const home = atHome(chess, me);
    if (isCastle(betterMove)) return tell('king', 'This was a good time to castle. Your king is still in the middle.');
    if (isCastle(move)) return tell(pick.habit, `Castling can wait. First: ${quietName(betterMove)}.`);
    if (move.piece === 'k' && !chess.isCheck() && Object.values(chess.getCastlingRights(me)).some(Boolean))
      return tell('king', "Once the king has moved, you can't castle any more.");
    if (move.piece === 'n' && !move.captured && !betterMove.captured && betterMove.from === move.from && /[ah]/.test(move.to[0]) && !/[ah]/.test(betterMove.to[0]))
      return tell('develop', `A knight on the edge reaches few squares. From ${betterMove.to} it reaches more.`);
    if (home.includes(betterMove.from) && !home.includes(move.from)) {
      if (move.piece === 'q' && chess.moveNumber() <= 8) return tell('develop', 'The queen came out early, where smaller pieces can chase her. Bring those out first.');
      if ('nb'.includes(move.piece)) return tell('develop', `Your ${NAME[move.piece]} was already out, and other pieces are still at home. Bring out a new one.`);
      const asleep = atHome(position, me).length;
      const count = ['none', 'one', 'two', 'three', 'all'][asleep];
      return tell('develop', `After this move, ${count} of your four knights and bishops ${asleep === 1 ? 'is' : 'are'} still on ${asleep === 1 ? 'its' : 'their'} starting ${asleep === 1 ? 'square' : 'squares'}.`);
    }
    if (takesCentre(chess, betterMove) && !takesCentre(chess, move)) return tell('develop', `${cap(quietName(betterMove))} puts a pawn in the middle, where it controls the most.`);
  }
  if (ahead && isSwap(chess, betterMove)) return tell('trade', `You are ahead, so an even swap was good for you: ${quietName(betterMove)}.`);
  const idea = tactic(fen, betterMove);
  if (idea) return tell(idea.habit, `You had ${quietName(betterMove)}, which ${idea.text}.`);
  if (good?.kind === 'attack') return tell('forcing', `You had a threat to make with ${quietName(betterMove)}.`);
  if (pick.habit === 'finish') return tell('finish', 'You are winning. Look for moves that leave their king fewer squares.');
  if (isEndgame(chess) && betterMove.piece === 'k' && move.piece !== 'k')
    return tell('endgame', 'Few pieces are left, so your king is safe to come out and help.');
  if (isEndgame(chess) && betterMove.piece === 'p' && move.piece !== 'p')
    return tell('endgame', 'Few pieces are left, so this was the moment to push a pawn.');
  if (answer?.kind === 'answer') return tell(null, `Your check has an easy answer: ${quietName(reply!)}.`, mine.pv[1]);
  if (reply && answer && !serious) return tell(null, `Their best answer is ${quietName(reply)}, which ${theirReason(answer)}.`, mine.pv[1]);
  return tell(null, `${reply ? `Their best answer is ${say(reply)}. ` : ''}${good && !serious ? 'There was a stronger move.' : 'I have no simple rule for this one.'}`, mine.pv[1] ?? null);
}

/** Something worth taking that you walked past, though the game stays about as good as it was. */
function missed(fen: string, chess: Chess, best: Line, mine: Line): { habit: HabitId; text: string; gain: number } | null {
  if (best.pv[0].slice(0, 4) === mine.pv[0].slice(0, 4) || (mine.mate !== null && mine.mate > 0) || best.cp - mine.cp < 150) return null;
  const me = chess.turn();
  const gain = lineGain(fen, best.pv, me);
  const more = gain - lineGain(fen, mine.pv, me);
  if (gain < 2 || more < 2) return null;
  const move = moveFrom(fen, best.pv[0]);
  const idea = tactic(fen, move);
  if (move.captured && gainOf(chess, move) >= 2) return { habit: 'forcing', text: `you could have taken the ${NAME[move.captured]} on ${move.to}.`, gain: more };
  if (idea && IDEAS.includes(idea.habit)) return { habit: idea.habit, text: `${quietName(move)} ${idea.text}.`, gain: more };
  return null;
}

/** A best move needs no better one beside it. */
const praised = (advice: Advice): Advice => (advice.grade === 'best' ? { ...advice, better: null, betterMove: null } : advice);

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

/** How far a square is from the nearest edge of the board. */
const outward = (s: string) => Math.min('abcdefgh'.indexOf(s[0]), 7 - 'abcdefgh'.indexOf(s[0]), Number(s[1]) - 1, 8 - Number(s[1]));

const PRAISE: Partial<Record<ReasonKind, HabitId>> = {
  threaten: 'forcing', pin: 'pin', stuck: 'pin', skewer: 'behind', uncover: 'behind', unguard: 'behind', promote: 'endgame', swap: 'trade', attack: 'forcing', develop: 'develop', centre: 'develop', castle: 'king', run: 'endgame', king: 'endgame', box: 'finish', back: 'count', guard: 'guard', air: 'air', save: 'guard'
};

/** Lessons that come first, whatever else the move does. */
const URGENT: HabitId[] = ['threat', 'air', 'finish'];

/** What was good about the move, and the idea in it that is worth spotting again. */
function praise(fen: string, chess: Chess, move: Move, tell: (habit: HabitId | null, why: string) => Advice, advice: Advice, winning: boolean, fastest: boolean, last: LastMove | undefined, pv: string[], plan: Plan | null): Advice {
  const said = plainPraise(fen, chess, move, tell, advice, winning, fastest, last, pv, plan);
  const idea = tactic(fen, move);
  if (!idea || said.habit === 'finish' || said.why.includes(idea.text.replace(/^attacks /, ''))) return said;
  const first = said.won || (said.habit && URGENT.includes(said.habit));
  return { ...said, habit: first ? said.habit : idea.habit, why: `${said.why} This also ${idea.text}.` };
}

function plainPraise(fen: string, chess: Chess, move: Move, tell: (habit: HabitId | null, why: string) => Advice, advice: Advice, winning: boolean, fastest: boolean, last: LastMove | undefined, pv: string[], plan: Plan | null): Advice {
  const done = (habit: HabitId | null, why: string): Advice => praised(tell(habit, why));
  const position = after(fen, toUci(move));
  const back = takingBack(chess, move, last);
  const won = (value: number, result: Advice): Advice => (value >= 3 ? { ...result, won: value } : result);
  if (move.promotion) return won(VALUE[move.promotion] - 1, done('endgame', `Your pawn became a ${NAME[move.promotion]}${captureGain(position, move.to) ? ', but they can take it' : ''}.`));
  if (back) {
    const { net } = back;
    return won(net ?? 0, done('count', net === null ? 'You took back.' : net === 0 ? 'You took back, so nothing is lost.' : net > 0 ? 'You took back, and you come out ahead.' : 'You took back, so you lose less.'));
  }
  if (move.captured) {
    const gain = gainOf(chess, move);
    if (gain > 0) return won(gain, isFree(chess, move) ? done('forcing', `You took a free ${NAME[move.captured]}.`) : done('count', 'You counted the trade, and you come out ahead.'));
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
  if (move.piece === 'k' && !chess.isCheck() && !isEndgame(chess) && !winning) {
    if (Object.values(chess.getCastlingRights(move.color)).some(Boolean)) return done(null, "Fine here, but you can't castle any more.");
    if (outward(move.to) > outward(move.from)) return done(null, 'Fine here. Watch out for checks while your king is out.');
  }
  const far = advice.after < 10 ? 'You are far behind. Look for checks, and for traps they might miss.' : null;
  const reason = purpose(fen, pv, winning, undefined, plan);
  const also = reason?.also ? ` It also ${reason.also}.` : '';
  if (fastest && !move.captured && (!reason || reason.kind === 'check')) return done('finish', 'This is on the quickest way to checkmate.');
  if (reason?.kind === 'check' && winning) return done('finish', 'This gives check, but their king has at least as many squares as before. Look for moves that take squares away.');
  const fresh = chess.moveNumber() <= OPENING && atHome(chess, move.color).includes(move.from);
  if (reason?.kind === 'develop' || (fresh && reason && reason.kind in ASK)) return done('develop', `You brought out a new ${NAME[move.piece]}.${also}`);
  if (reason?.kind === 'centre') return done('develop', `This ${reason.text}.${also}`);
  if (reason) return { ...done(PRAISE[reason.kind] ?? null, `This ${reason.text}.${also}`), motto: quietHabit(fen, move, reason)?.line };
  const calm = !position.isCheck() && !prizes(position).length ? ', and nothing of yours is in danger' : '';
  return done(null, far ?? `${advice.grade === 'best' ? 'A strong move' : 'A good move'}${calm}.`);
}
