/* Runs a coached game: whose turn it is, when the coach speaks, and taking moves back. */
import { Chess } from 'chess.js';
import { hint, isSlip, judge, study, type Advice, type Hint } from './coach.ts';
import { playUci } from './board-facts.ts';
import type { Engine, Line } from './engine.ts';
import { LEVELS, opponentMove } from './opponent.ts';
import { keyMoments } from './moments.ts';
import { store, type FinishedGame, type Note, type Result, type SavedGame, type Settings } from './store.ts';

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
  /** Set once the game is over. */
  finished: FinishedGame | null = null;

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
    return { me: settings.color, level: settings.level, mode: settings.mode, moves: [], notes: [] };
  }

  start(): void {
    // You left while the coach was offering to take a mistake back.
    const last = this.noteAt(this.saved.moves.length - 1);
    if (last && this.saved.mode !== 'own' && isSlip(last.advice.grade) && !this.chess.isGameOver()) {
      this.advice = last.advice;
      this.phase = 'paused';
      return;
    }
    void this.nextTurn();
  }

  stop(): void {
    this.turnId++;
  }

  /** What the coach said about the move played at `ply`, if that move still stands. */
  noteAt(ply: number): Note | undefined {
    return this.saved.notes.find(n => n.ply === ply && !n.undone);
  }

  /** Ends the game now. Your moves are still kept for review. */
  end(): void {
    if (this.phase === 'over') return;
    this.turnId++;
    this.finish('stopped');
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
    void this.nextTurn();
  }

  canTakeBack(): boolean {
    return this.phase === 'paused' || (this.phase === 'mine' && this.saved.moves.length >= 2);
  }

  takeBack(): void {
    if (!this.canTakeBack()) return;
    this.undo();
    if (this.chess.turn() !== this.saved.me) this.undo();
    for (const note of this.saved.notes) if (note.ply >= this.saved.moves.length) note.undone = true;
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

  private finish(result: Result): void {
    const { me, level, mode, moves, notes } = this.saved;
    const kept = notes.filter(n => !n.undone);
    const key = kept.length ? keyMoments(notes) : [];
    this.phase = 'over';
    this.finished = {
      id: new Date().toISOString(),
      me,
      level,
      mode,
      moves,
      result,
      judged: kept.length,
      good: kept.filter(n => !isSlip(n.advice.grade)).length,
      chances: kept.map(n => ({ ply: n.ply, after: Math.round(n.advice.after) })),
      key
    };
    store.saveGame(null);
    if (kept.length) {
      store.addGame(this.finished);
      store.addMistakes(key.filter(n => isSlip(n.advice.grade)));
      if (result !== 'stopped') store.didToday({ game: true });
    }
    this.changed();
  }

  private nextTurn(): Promise<void> {
    return this.guard(async () => {
      const id = ++this.turnId;
      this.hint = null;
      this.revealed = false;
      store.saveGame(this.saved);
      if (this.chess.isGameOver()) {
        const lost = this.chess.isCheckmate() && this.chess.turn() === this.saved.me;
        this.finish(this.chess.isCheckmate() ? (lost ? 'loss' : 'win') : 'draw');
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
    const slip = isSlip(advice.grade);
    if (counts && advice.habit) store.record(advice.habit, !slip);
    this.saved.notes.push({ ply: this.saved.moves.length - 1, fen, move: uci, advice });
    if (this.saved.mode !== 'own') {
      this.advice = advice;
      if (slip && !this.chess.isGameOver()) {
        store.saveGame(this.saved);
        this.phase = 'paused';
        this.changed();
        return;
      }
    }
    await this.nextTurn();
  }
}
