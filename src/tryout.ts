/* Trying out moves from one point in a finished game. Stockfish answers with its best move, or you move for both sides. Nothing here is saved. */
import { Chess, type Color, type Move } from 'chess.js';
import { playUci, toUci } from './board-facts.ts';
import type { BoardState } from './board.ts';
import { GRADE_NAME, judge, study, type Advice, type LastMove } from './coach.ts';
import { adviceCard, headline, played, short, track } from './coach-card.ts';
import { winChance, type Engine, type Line } from './engine.ts';
import { STOPPED } from './exercise.ts';
import { icon } from './icons.ts';
import { play as sound, playMove } from './sound.ts';

/** Their answer never comes faster than this, in milliseconds, so that you see your own move land. */
const PAUSE = 600;

interface Tried {
  move: Move;
  uci: string;
  /** The positions before and after the move. */
  before: string;
  after: string;
  /** What the coach says about a move of yours. */
  advice?: Advice;
  /** Your winning chance after a move of theirs. */
  chance?: number;
}

export interface From {
  /** A position where it is your turn. */
  fen: string;
  me: Color;
  /** The move that led here. */
  last?: LastMove;
  /** Where this is in the game, in words. */
  under: string;
  /** You are still looking for the better move here, so the coach doesn't name it. */
  open?: boolean;
}

export class Tryout {
  readonly from: From;
  tried: Tried[] = [];
  /** How many of the moves the board shows. */
  at = 0;
  /** You move for both sides. */
  both = false;
  failed = false;
  private engine: Engine;
  private changed: () => void;
  private closed = false;
  /** The move that they are thinking about. */
  private thinking: Tried | null = null;
  private studies = new Map<string, Promise<Line[]>>();

  constructor(engine: Engine, from: From, changed: () => void) {
    this.engine = engine;
    this.from = from;
    this.changed = changed;
    this.study(from.fen);
  }

  close(): void {
    this.closed = true;
  }

  get moves(): string[] {
    return this.tried.map(t => t.uci);
  }

  private get shown(): Tried | undefined {
    return this.tried[this.at - 1];
  }

  private get fen(): string {
    return this.shown?.after ?? this.from.fen;
  }

  /** The position on the board, with the moves that led to it. */
  private position(at = this.at): Chess {
    const chess = new Chess(this.from.fen);
    for (const { uci } of this.tried.slice(0, at)) playUci(chess, uci);
    return chess;
  }

  private get canMove(): boolean {
    const chess = this.position();
    return !this.failed && !chess.isGameOver() && (this.both || chess.turn() === this.from.me);
  }

  /** Moving from an earlier position drops the moves after it. */
  play(uci: string): void {
    if (!this.canMove) return;
    this.tried.length = this.at;
    this.push(uci);
  }

  look(to: number): void {
    this.at = Math.min(Math.max(to, 1), this.tried.length);
  }

  /** Back to your last choice, or by one move when you move for both sides. */
  takeBack(): void {
    if (!this.at) return;
    sound('back');
    this.tried.length = this.at;
    do this.tried.pop();
    while (!this.both && this.tried.at(-1)?.move.color === this.from.me);
    this.at = this.tried.length;
  }

  afresh(): void {
    if (!this.tried.length) return;
    sound('back');
    this.tried = [];
    this.at = 0;
  }

  switch(): void {
    this.both = !this.both;
    void this.guard(() => this.answer());
  }

  board(): BoardState {
    const { shown, from } = this;
    const reply = shown?.advice?.reply;
    // Once their answer is on the board, or on its way, the arrow has done its work.
    const warn = reply && (this.both || this.at < this.tried.length);
    return { fen: this.fen, side: from.me, last: shown?.uci ?? from.last?.uci, open: this.canMove, arrows: warn ? [{ move: reply, color: 'red' }] : [] };
  }

  card(): string {
    const { shown, from, both } = this;
    if (this.failed) return STOPPED;
    if (!shown) return `${headline('Try any move', icon('branch'), 'plain', from.under)}<p>${both ? 'You move for both sides.' : 'Stockfish plays their best answer.'}</p>`;
    const chess = this.position();
    const mine = shown.move.color === from.me;
    if (chess.isCheckmate())
      return headline(mine ? 'Checkmate. You win.' : 'Checkmate. They win.', icon(mine ? 'star' : 'flag'), mine ? 'good' : 'bad', played(mine ? 'You' : 'They', shown.move));
    const drawn = chess.isGameOver() ? '<p><b>This is a draw.</b></p>' : '';
    // In answer to your move, their move goes under what the coach says about yours.
    const own = mine ? shown : both ? undefined : this.tried[this.at - 2];
    if (!own) {
      const chance = shown.chance;
      return `${headline('Your move', icon('play'), 'plain', played('They', shown.move))}${drawn}${
        chance === undefined ? (drawn ? '' : '<p class="thinking">Looking at the position</p>') : `<div class="chance"><p>Winning chance <b>${Math.round(chance)}%</b></p>${track({ before: chance, after: chance })}</div>`
      }`;
    }
    if (!own.advice) return `${headline('You moved', icon('eye'), 'plain', played('You', own.move))}${drawn || '<p class="thinking">Checking your move</p>'}`;
    const answer = !mine ? `<p class="answer"><b>${played('They', shown.move)}.</b> Your turn.</p>` : shown === this.thinking && !both ? '<p class="answer thinking">They are thinking</p>' : both && !drawn ? '<p class="answer">Now move for them.</p>' : '';
    const named = !(from.open && own.before === from.fen);
    return adviceCard(own.advice, named, `${GRADE_NAME[own.advice.grade]}: ${short(own.move)}`) + (drawn || answer);
  }

  private push(uci: string): void {
    const chess = this.position(this.tried.length);
    const before = chess.fen();
    const move = playUci(chess, uci);
    const mine = move.color === this.from.me;
    const made: Tried = { move, uci, before, after: chess.fen() };
    // If you are looking back when their answer comes, the board stays where it is.
    const follow = this.at === this.tried.length;
    this.tried.push(made);
    if (follow) {
      this.at++;
      playMove(move, chess, { theirs: !mine });
    }
    void this.guard(() => (mine ? this.check(made) : this.weigh(made)));
    this.changed();
  }

  private study(fen: string): Promise<Line[]> {
    let lines = this.studies.get(fen);
    if (!lines) {
      lines = study(this.engine, fen);
      lines.catch(() => undefined);
      this.studies.set(fen, lines);
    }
    return lines;
  }

  /** The move before one of yours, so that the coach can tell taking back from taking something free. */
  private lastBefore(made: Tried): LastMove | undefined {
    const at = this.tried.indexOf(made);
    if (at < 1) return this.from.last;
    const { move } = this.tried[at - 1];
    return { uci: toUci(move), captured: move.captured };
  }

  private async check(made: Tried): Promise<void> {
    const last = this.lastBefore(made);
    made.advice = await judge(this.engine, made.before, await this.study(made.before), made.uci, last);
    this.update();
    await this.answer();
  }

  private async weigh(made: Tried): Promise<void> {
    if (new Chess(made.after).isGameOver()) return;
    const [best] = await this.study(made.after);
    made.chance = winChance(best);
    this.update();
  }

  /** Stockfish answers your newest move, once the coach has had its say. */
  private async answer(): Promise<void> {
    const made = this.tried.at(-1);
    if (this.closed || this.both || !made?.advice || made === this.thinking || made.move.color !== this.from.me || new Chess(made.after).isGameOver()) return;
    this.thinking = made;
    this.update();
    try {
      const [[best]] = await Promise.all([this.study(made.after), new Promise(resolve => setTimeout(resolve, PAUSE))]);
      if (this.closed || this.both || this.tried.at(-1) !== made) return;
      this.push(best.pv[0]);
    } finally {
      if (this.thinking === made) this.thinking = null;
    }
  }

  private update(): void {
    if (!this.closed) this.changed();
  }

  private async guard(job: () => Promise<void>): Promise<void> {
    try {
      await job();
    } catch (error) {
      console.error(error);
      this.failed = true;
      this.update();
    }
  }
}
