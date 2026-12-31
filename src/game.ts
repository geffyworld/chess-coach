/* Runs a coached game: whose turn it is, when the coach speaks, and taking moves back. */
import { Chess } from 'chess.js';
import { hint, isSlip, judge, study, type Advice, type Hint, type LastMove } from './coach.ts';
import { playUci } from './board-facts.ts';
import type { HabitId } from './habits.ts';
import type { Engine, Line } from './engine.ts';
import { LEVELS, opponentMove } from './opponent.ts';
import { keyMoments } from './moments.ts';
import { play as sound, playMove } from './sound.ts';
import { gaveAway, store, type FinishedGame, type Note, type Result, type SavedGame, type Settings } from './store.ts';

/** mine: your turn. judging: the coach is checking your move. paused: a mistake you may take back. */
export type Phase = 'mine' | 'judging' | 'paused' | 'theirs' | 'over';

/** Your winning chance below which a game is as good as lost, and for how many of your moves. */
const HOPELESS = { chance: 5, moves: 5 };
/** From this winning chance on, only the finish is left. */
const WON = 95;
/** A forced checkmate in this many moves or fewer is close enough to point out. */
const CLOSE = 3;
/** Your own moves when you play on from a key moment. */
export const PLAY_ON = 8;

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Whether their move was the answer that made yours a mistake. */
const answerTo = ({ reply, grade }: Advice, uci: string) => (reply && isSlip(grade) ? (uci === reply ? 'took it' : 'missed it') : null);

export class Game {
  readonly chess: Chess;
  readonly saved: SavedGame;
  phase: Phase = 'mine';
  advice: Advice | null = null;
  hint: Hint | null = null;
  /** The coach is asking what their last move wants. `chosen` is the square you tapped, or 'none'. */
  question: { square: string | null; chosen: string | null } | null = null;
  /** What they played after a mistake that you let stand. */
  answer: 'took it' | 'missed it' | null = null;
  /** The person asked to see the suggested move. */
  revealed = false;
  /** A good moment to stop: you have played enough for today, or the game is lost. Shown until your next move. */
  pause: 'enough' | 'gone' | null = null;
  /** You can force checkmate in this many moves. Only set when it is close and the helper is on. */
  mateIn: number | null = null;
  /** Set once the game is over. */
  finished: FinishedGame | null = null;

  private engine: Engine;
  private changed: () => void;
  private failed: () => void;
  private lines: Promise<Line[]> | null = null;
  /** Goes up whenever the position changes, so that late answers from the engine are dropped. */
  private turnId = 0;
  private retrying = false;
  /** False while a piece is picked up, so that a question never interrupts a move. */
  private idle: () => boolean;

  constructor(engine: Engine, saved: SavedGame, changed: () => void, failed: () => void, idle: () => boolean = () => true) {
    this.engine = engine;
    this.saved = saved;
    this.changed = changed;
    this.failed = failed;
    this.idle = idle;
    this.chess = new Chess(saved.start);
    for (const uci of saved.moves) playUci(this.chess, uci);
  }

  static fresh(settings: Settings): SavedGame {
    const me = settings.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : settings.color;
    return { me, level: settings.level, mode: settings.mode, moves: [], notes: [] };
  }

  start(): void {
    // You left while the coach was offering to take a mistake back.
    const last = this.noteAt(this.saved.moves.length - 1);
    if (last && this.saved.mode !== 'own' && last.advice.pause && !this.chess.isGameOver()) {
      this.advice = last.advice;
      this.phase = 'paused';
      return;
    }
    // Coming back to a game brings back what the coach said about your last move.
    const mine = this.chess.turn() === this.saved.me;
    const note = mine ? this.noteAt(this.saved.moves.length - 2) : last;
    if (note && this.saved.mode !== 'own') {
      this.advice = note.advice;
      if (mine) this.answer = answerTo(note.advice, this.saved.moves.at(-1)!);
    }
    void this.nextTurn();
  }

  stop(): void {
    this.turnId++;
  }

  /** Playing on from a key moment changes nothing that is saved. */
  private get counted(): boolean {
    return !this.saved.practice;
  }

  private keep(game: SavedGame | null): void {
    if (this.counted) store.saveGame(game);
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
    if (this.phase !== 'mine' || this.asking) return;
    void this.guard(() => this.playMine(uci));
  }

  /** Waiting for you to say what they are after. */
  get asking(): boolean {
    return !!this.question && this.question.chosen === null;
  }

  /** Your answer to "What does their last move want?" */
  reply(square: string): void {
    if (!this.asking) return;
    if (square !== 'none' && this.chess.get(square as never)?.color !== this.saved.me) return;
    this.question!.chosen = square;
    const right = square === (this.question!.square ?? 'none');
    if (this.counted) store.record('threat', right);
    sound(right ? 'right' : 'wrong');
    this.changed();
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
    return this.phase === 'paused' || (this.phase === 'mine' && this.saved.moves.length >= (this.saved.practice ? 4 : 2));
  }

  takeBack(): void {
    if (!this.canTakeBack()) return;
    sound('back');
    this.undo();
    if (this.chess.turn() !== this.saved.me) this.undo();
    for (const note of this.saved.notes) if (note.ply >= this.saved.moves.length) note.undone = true;
    this.advice = null;
    this.answer = null;
    this.retrying = true;
    void this.nextTurn();
  }

  private undo(): void {
    this.chess.undo();
    this.saved.moves.pop();
  }

  private push(uci: string): void {
    const move = playUci(this.chess, uci);
    this.saved.moves.push(uci);
    playMove(move, this.chess, { theirs: move.color !== this.saved.me });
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
    // A first try says what you would have done, even if you took it back.
    const free = notes.filter(n => n.free);
    const won = kept.findIndex((_, i) => kept.slice(i).every(n => n.advice.after >= WON));
    const slips: FinishedGame['slips'] = {};
    const counted = new Set<number>();
    for (const { ply, advice } of notes) {
      if (!advice.habit || !isSlip(advice.grade) || counted.has(ply)) continue;
      counted.add(ply);
      slips[advice.habit] = (slips[advice.habit] ?? 0) + 1;
    }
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
      key,
      free: free.length,
      given: free.filter(gaveAway).length,
      dropped: new Set(notes.filter(n => n.advice.given >= 2).map(n => n.ply)).size,
      extra: result === 'win' && won >= 0 ? kept.length - 1 - won : 0,
      slips
    };
    this.keep(null);
    if (kept.length && this.counted) {
      store.addGame(this.finished);
      store.addMistakes(notes.filter(n => isSlip(n.advice.grade)));
      if (result !== 'stopped') store.didToday({ game: true });
    }
    if (result !== 'stopped') sound(result);
    this.changed();
  }

  private nextTurn(): Promise<void> {
    return this.guard(async () => {
      const id = ++this.turnId;
      this.hint = null;
      this.mateIn = null;
      // Moves taken back leave nothing behind.
      for (const ply of Object.keys(this.saved.mates ?? {})) if (Number(ply) >= this.saved.moves.length) delete this.saved.mates![Number(ply)];
      this.question = null;
      this.revealed = false;
      this.keep(this.saved);
      if (this.chess.isGameOver()) {
        const lost = this.chess.isCheckmate() && this.chess.turn() === this.saved.me;
        this.finish(this.chess.isCheckmate() ? (lost ? 'loss' : 'win') : 'draw');
        return;
      }
      if (!this.counted && this.saved.notes.filter(n => !n.undone).length >= PLAY_ON) return this.finish('stopped');
      if (this.chess.turn() === this.saved.me) {
        this.phase = 'mine';
        this.lines = study(this.engine, this.chess.fen());
        this.changed();
        if (this.saved.mode !== 'own' && store.settings().mates) {
          const mate = (await this.lines)[0]?.mate;
          if (id !== this.turnId) return;
          if (mate && mate > 0 && mate <= CLOSE) {
            this.mateIn = mate;
            this.saved.mates = { ...this.saved.mates, [this.saved.moves.length]: mate };
            this.keep(this.saved);
            this.changed();
          }
        }
        if (this.saved.mode === 'guide') await this.loadHint();
        else if (this.saved.mode === 'think') await this.ask(id);
        return;
      }
      this.phase = 'theirs';
      this.changed();
      const [uci] = await Promise.all([opponentMove(this.engine, this.chess.fen(), LEVELS[this.saved.level], { last: this.saved.moves.at(-2) }), wait(600)]);
      if (id !== this.turnId) return;
      this.answer = this.advice && answerTo(this.advice, uci);
      this.push(uci);
      await this.nextTurn();
    });
  }

  /** The move before the one to play, so that the coach can tell taking back from taking something free. */
  private last(): LastMove | undefined {
    const move = this.chess.history({ verbose: true }).at(-1);
    return move && { uci: move.from + move.to + (move.promotion ?? ''), captured: move.captured };
  }

  private async loadHint(): Promise<void> {
    const id = this.turnId;
    const fen = this.chess.fen();
    const found = await hint(this.engine, fen, await this.lines!, this.last());
    if (id !== this.turnId || this.phase !== 'mine') return;
    this.hint = found;
    this.changed();
  }

  /** Now and then, asks you to find their threat before you move. Sometimes there is none. */
  private async ask(id: number): Promise<void> {
    const ply = this.saved.moves.length;
    const asked = this.saved.asked ?? { ply: -9, times: 0 };
    // With checkmate this close, their threats can wait.
    if (this.mateIn || this.retrying || ply < 4 || asked.times >= 4 || ply - asked.ply < 4 || this.chess.isCheck()) return;
    const { threat, threatMove } = await hint(this.engine, this.chess.fen(), await this.lines!, this.last());
    if (id !== this.turnId || this.phase !== 'mine' || this.hint || !this.idle()) return;
    const square = threatMove?.slice(2, 4) ?? null;
    // A threat of checkmate has no single piece to tap, and quiet positions only come up now and then.
    if (threat ? !this.chess.get(square as never) || threat.includes('checkmate') : Math.random() > 0.15) return;
    this.saved.asked = { ply, times: asked.times + 1 };
    this.question = { square, chosen: null };
    this.threat = !threat ? null : { text: threat, move: threatMove! };
    this.changed();
  }

  /** What they threaten, once you have answered the question about it. */
  threat: { text: string; move: string } | null = null;

  private async playMine(uci: string): Promise<void> {
    const id = ++this.turnId;
    const fen = this.chess.fen();
    const lines = this.lines!;
    const last = this.last();
    // A move the coach had already shown says nothing about what you would have found.
    const counts = !this.retrying && !this.revealed;
    // A hint gives away the habit it names, and a threat it points out gives away the danger.
    const told: (string | null)[] = this.hint ? [this.hint.habit, ...(this.hint.threat ? ['threat', 'guard'] : [])] : this.question ? ['threat', 'guard'] : [];
    // The helper gives away that there is a checkmate to find.
    if (this.mateIn) told.push('forcing', 'finish');
    const free = counts && !this.hint?.threat && !this.question;
    this.pause = !this.retrying && this.counted && store.didMove() ? 'enough' : null;
    this.retrying = false;
    this.push(uci);
    this.phase = 'judging';
    this.advice = null;
    this.answer = null;
    this.question = null;
    this.mateIn = null;
    this.changed();

    const advice = await judge(this.engine, fen, await lines, uci, last);
    if (id !== this.turnId) return;
    this.revealed = false;
    if (counts && this.counted) for (const [habit, kept] of Object.entries(advice.chance)) if (!told.includes(habit)) store.record(habit as HabitId, kept);
    this.saved.notes.push({ ply: this.saved.moves.length - 1, fen, move: uci, advice, free });
    if (this.saved.mode !== 'own') {
      const kept = this.saved.notes.filter(n => !n.undone).slice(-HOPELESS.moves);
      if (!this.saved.gone && this.counted && kept.length === HOPELESS.moves && kept.every(n => n.advice.after < HOPELESS.chance)) {
        this.saved.gone = true;
        this.pause = 'gone';
      }
      this.advice = advice;
      if (advice.pause && !this.chess.isGameOver()) {
        this.keep(this.saved);
        this.phase = 'paused';
        sound('slip');
        this.changed();
        return;
      }
    }
    await this.nextTurn();
  }
}
