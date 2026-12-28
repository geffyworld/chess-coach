/* Runs a coached game: whose turn it is, when the coach speaks, and taking moves back. */
import { Chess } from 'chess.js';
import { hint, judge, study, type Advice, type Hint } from './coach.ts';
import { playUci } from './board-facts.ts';
import type { Engine, Line } from './engine.ts';
import { LEVELS, opponentMove } from './opponent.ts';
import { store, type SavedGame, type Settings } from './store.ts';

/** mine: your turn. judging: the coach is checking your move. paused: a mistake you may take back. */
export type Phase = 'mine' | 'judging' | 'paused' | 'theirs' | 'over';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export class Game {
  readonly chess = new Chess();
  readonly saved: SavedGame;
  phase: Phase = 'mine';
  advice: Advice | null = null;
  hint: Hint | null = null;
  /** The person asked to see the suggested move. */
  revealed = false;
  /** The position before the move that `advice` is about. */
  adviceFen = '';

  private engine: Engine;
  private changed: () => void;
  private failed: () => void;
  private lines: Promise<Line[]> | null = null;
  /** Goes up whenever the position changes, so that late answers from the engine are dropped. */
  private turnId = 0;
  private retrying = false;

  constructor(engine: Engine, saved: SavedGame, changed: () => void, failed: () => void) {
    this.engine = engine;
    this.saved = saved;
    this.changed = changed;
    this.failed = failed;
    for (const uci of saved.moves) playUci(this.chess, uci);
  }

  static fresh(settings: Settings): SavedGame {
    return { me: settings.color, level: settings.level, mode: settings.mode, moves: [], moments: [] };
  }

  start(): void {
    void this.nextTurn();
  }

  stop(): void {
    this.turnId++;
  }

  /** The three moves that cost the most, in the order they were played. */
  keyMoments() {
    const moments = this.saved.moments.map((moment, order) => ({ moment, order }));
    return moments
      .sort((a, b) => b.moment.advice.loss - a.moment.advice.loss)
      .slice(0, 3)
      .sort((a, b) => a.order - b.order)
      .map(m => m.moment);
  }

  play(uci: string): void {
    if (this.phase !== 'mine') return;
    void this.guard(() => this.playMine(uci));
  }

  askForHint(): void {
    void this.guard(() => this.loadHint());
  }

  reveal(): void {
    this.revealed = true;
    this.changed();
  }

  keepGoing(): void {
    if (this.phase !== 'paused') return;
    this.saved.moments.push({ fen: this.adviceFen, move: this.saved.moves.at(-1)!, advice: this.advice! });
    void this.nextTurn();
  }

  canTakeBack(): boolean {
    return this.phase === 'paused' || (this.phase === 'mine' && this.saved.moves.length >= 2);
  }

  takeBack(): void {
    if (!this.canTakeBack()) return;
    this.undo();
    if (this.chess.turn() !== this.saved.me) this.undo();
    const fen = this.chess.fen();
    this.saved.moments = this.saved.moments.filter(m => m.fen !== fen);
    this.advice = null;
    this.retrying = true;
    void this.nextTurn();
  }

  private undo(): void {
    this.chess.undo();
    this.saved.moves.pop();
  }

  private push(uci: string): void {
    playUci(this.chess, uci);
    this.saved.moves.push(uci);
  }

  private async guard(job: () => Promise<void>): Promise<void> {
    try {
      await job();
    } catch (error) {
      console.error(error);
      this.failed();
    }
  }

  private nextTurn(): Promise<void> {
    return this.guard(async () => {
      const id = ++this.turnId;
      this.hint = null;
      this.revealed = false;
      store.saveGame(this.saved);
      if (this.chess.isGameOver()) {
        this.phase = 'over';
        store.saveGame(null);
        this.changed();
        return;
      }
      if (this.chess.turn() === this.saved.me) {
        this.phase = 'mine';
        this.lines = study(this.engine, this.chess.fen());
        this.changed();
        if (this.saved.mode === 'guide') await this.loadHint();
        return;
      }
      this.phase = 'theirs';
      this.changed();
      const [uci] = await Promise.all([opponentMove(this.engine, this.chess.fen(), LEVELS[this.saved.level]), wait(600)]);
      if (id !== this.turnId) return;
      this.push(uci);
      await this.nextTurn();
    });
  }

  private async loadHint(): Promise<void> {
    const id = this.turnId;
    const fen = this.chess.fen();
    const found = await hint(this.engine, fen, await this.lines!);
    if (id !== this.turnId || this.phase !== 'mine') return;
    this.hint = found;
    this.changed();
  }

  private async playMine(uci: string): Promise<void> {
    const id = ++this.turnId;
    const fen = this.chess.fen();
    const lines = this.lines!;
    // A move the coach had already shown says nothing about what you would have found.
    const counts = !this.retrying && !this.revealed;
    this.retrying = false;
    this.push(uci);
    this.phase = 'judging';
    this.advice = null;
    this.changed();

    const advice = await judge(this.engine, fen, await lines, uci);
    if (id !== this.turnId) return;
    this.revealed = false;
    const slip = advice.grade === 'weak' || advice.grade === 'bad';
    if (counts && advice.habit) store.record(advice.habit, !slip);
    this.adviceFen = fen;
    if (this.saved.mode === 'own') {
      if (slip) this.saved.moments.push({ fen, move: uci, advice });
    } else {
      this.advice = advice;
      if (slip && !this.chess.isGameOver()) {
        this.phase = 'paused';
        this.changed();
        return;
      }
    }
    await this.nextTurn();
  }
}
