/* One question with a board: tap a piece, make a move or choose an answer. Used by lessons, drills and reviews. */
import { Chess, type Color } from 'chess.js';
import type { Arrow, BoardState } from './board.ts';
import { moveFrom, playUci, say } from './board-facts.ts';
import { judge, study } from './coach.ts';
import type { Puzzle } from './drills.ts';
import type { Engine } from './engine.ts';
import type { Step } from './lessons.ts';
import { play } from './sound.ts';
import type { Mistake, Note } from './store.ts';

export interface Task {
  kind: 'show' | 'tap' | 'move' | 'choice';
  text: string;
  fen: string;
  side: Color;
  last?: string;
  arrows?: Arrow[];
  options?: string[];
  /** A "Nothing" button that answers 'none'. */
  nothing?: boolean;
  answers: string[];
  solution?: string;
  why: string;
  /** Help after a wrong answer. */
  hint?: string;
  /** How many tries you get before the answer appears. */
  tries: number;
  /** A test: take the first answer and say nothing about it. */
  silent?: boolean;
  /** Judges a move when more than one answer can be right. */
  judge?: (uci: string) => Promise<{ right: boolean; why: string }>;
}

const turn = (fen: string) => new Chess(fen).turn();

export function lessonTask(step: Step): Task {
  const base = { fen: step.fen, side: step.view ?? ('w' as const), tries: Infinity };
  const arrows = 'arrows' in step ? step.arrows?.map((move): Arrow => ({ move, color: 'blue' })) : undefined;
  if (step.kind === 'show') return { ...base, kind: 'show', text: step.text, arrows, answers: [], why: '' };
  if (step.kind === 'choice') return { ...base, kind: 'choice', text: step.ask, arrows, options: step.options, answers: [String(step.answer)], why: step.why, hint: step.hint };
  return { ...base, kind: step.kind, text: step.ask, answers: step.answers, solution: step.kind === 'move' ? step.answers[0] : undefined, why: step.why, hint: step.hint };
}

const TRIES = 2;
export const STOPPED = '<div class="result no"><h2>The coach has stopped</h2><p>Stockfish does not answer. Reload and try again.</p></div>';

export const puzzleTask = (p: Puzzle, silent = false): Task => ({
  ...p,
  text: p.ask,
  side: turn(p.fen),
  arrows: p.arrow ? [{ move: p.arrow, color: 'blue' }] : [],
  tries: silent || p.kind === 'choice' ? 1 : TRIES,
  silent
});

/** Puts you back in the position where you slipped. */
export function mistakeTask(engine: Engine, { fen, move, advice }: Mistake | Note): Task {
  const lines = study(engine, fen);
  lines.catch(() => undefined);
  const best = `${advice.better ?? ''}.${advice.reason ? ` ${advice.reason}` : ''}`;
  return {
    kind: 'move',
    text: `You played ${say(moveFrom(fen, move))}. Find something stronger.`,
    fen,
    side: turn(fen),
    arrows: [{ move, color: 'red' }],
    answers: [advice.betterMove!],
    solution: advice.betterMove!,
    why: `Better: ${best}`,
    tries: TRIES,
    judge: async uci => {
      const verdict = await judge(engine, fen, await lines, uci);
      // Anything close to the best move counts.
      if (verdict.grade === 'best' || verdict.grade === 'good') return { right: true, why: verdict.why };
      return { right: false, why: uci === move ? 'That is the move you played.' : verdict.why };
    }
  };
}

export class Exercise {
  readonly task: Task;
  state: 'asking' | 'checking' | 'right' | 'wrong' | 'shown' | 'failed' = 'asking';
  chosen: string | null = null;
  tries = 0;
  /** What to say about the last answer. */
  why: string;
  private changed: () => void;

  constructor(task: Task, changed: () => void) {
    this.task = task;
    this.why = task.why;
    this.changed = changed;
  }

  get done(): boolean {
    return this.task.kind === 'show' || this.state === 'right' || this.state === 'shown' || (this.state === 'wrong' && this.tries >= this.task.tries);
  }

  /** Right the first time, without help. */
  get clean(): boolean {
    return this.task.kind === 'show' || (this.state === 'right' && this.tries === 1);
  }

  async answer(value: string): Promise<void> {
    if (this.done || this.state === 'checking' || this.state === 'failed') return;
    if (this.task.kind === 'tap' && value !== 'none' && new Chess(this.task.fen).get(value as never) === undefined) return;
    this.chosen = value;
    this.tries++;
    let right = this.task.answers.includes(value);
    if (this.task.judge && !right) {
      this.state = 'checking';
      this.changed();
      try {
        ({ right, why: this.why } = await this.task.judge(value));
      } catch {
        this.state = 'failed';
        return this.changed();
      }
    } else if (right) this.why = this.task.why;
    this.state = right ? 'right' : 'wrong';
    if (this.task.silent) play('move');
    else play(right ? 'right' : 'wrong');
    this.changed();
  }

  show(): void {
    this.why = this.task.why;
    this.state = 'shown';
    this.changed();
  }

  board(): BoardState {
    const { task, state, chosen, done } = this;
    const base: BoardState = { fen: task.fen, side: task.side, last: task.last, arrows: task.arrows };
    if (task.silent && done && task.kind === 'move') {
      const chess = new Chess(task.fen);
      playUci(chess, chosen!);
      return { ...base, fen: chess.fen(), last: chosen! };
    }
    if (task.silent && done) return task.kind === 'tap' && chosen !== 'none' ? { ...base, rings: [{ square: chosen!, color: 'blue' }] } : base;
    if (task.kind === 'tap') {
      const answers = (state === 'right' ? [chosen!] : task.answers).filter(a => a !== 'none');
      return {
        ...base,
        // Red is only for your own wrong tap. Their attack is amber.
        arrows: [...(task.arrows ?? []), ...(done && task.solution ? [{ move: task.solution, color: 'amber' as const }] : [])],
        rings: [
          ...(state === 'wrong' && chosen !== 'none' ? [{ square: chosen!, color: 'red' as const }] : []),
          ...(done ? answers.map(square => ({ square, color: 'green' as const })) : [])
        ]
      };
    }
    if (task.kind === 'choice') {
      const first = task.arrows?.[0]?.move;
      if (!done || !task.solution || !first) return base;
      // Their answer belongs to the position after your move.
      const chess = new Chess(task.fen);
      playUci(chess, first);
      return { ...base, fen: chess.fen(), last: first, arrows: [{ move: task.solution, color: 'amber' }] };
    }
    if (task.kind !== 'move') return base;
    if (state === 'right' || state === 'checking') {
      const chess = new Chess(task.fen);
      playUci(chess, chosen!);
      return { ...base, fen: chess.fen(), last: chosen!, arrows: [] };
    }
    if (state === 'failed') return base;
    if (done) return { ...base, arrows: task.solution ? [{ move: task.solution, color: 'green' }] : [] };
    return { ...base, open: true };
  }

  /** The question, or how it went. */
  panel(): string {
    const { task, state, done } = this;
    if (task.kind === 'show') return `<p class="lead">${task.text}</p>`;
    const you = `<p class="you"><img src="pieces/${task.side}k.svg" alt="">You are ${task.side === 'w' ? 'White' : 'Black'}</p>`;
    const ask = `${you}<p class="lead ask">${task.text}</p>`;
    const options = task.options
      ? `<div class="options">${task.options
          .map((o, i) => {
            const right = done && !task.silent && task.answers.includes(String(i));
            const wrong = state === 'wrong' && !task.silent && this.chosen === String(i);
            const chosen = task.silent && this.chosen === String(i);
            return `<button class="btn plain ${right ? 'yes' : wrong ? 'no' : chosen ? 'chosen' : ''}" data-act="answer" data-value="${i}" ${done ? 'disabled' : ''}>${o}</button>`;
          })
          .join('')}</div>`
      : task.nothing
        ? `<div class="options"><button class="btn plain ${done && !task.silent && task.answers.includes('none') ? 'yes' : ''}" data-act="answer" data-value="none" ${done ? 'disabled' : ''}>Nothing</button></div>`
        : '';
    return ask + options + this.result();
  }

  private result(): string {
    const { task, state, done } = this;
    if (state === 'checking') return '<p class="thinking">Checking your move</p>';
    if (state === 'failed') return STOPPED;
    if (task.silent) return '';
    if (state === 'right') return `<div class="result yes"><h2>Right</h2><p>${this.why}</p></div>`;
    if (state === 'shown') return `<div class="result"><p>${task.why}</p></div>`;
    if (state !== 'wrong') return '';
    if (done) return `<div class="result no"><h2>Not quite</h2><p>${this.why === task.why ? '' : `${this.why} `}${task.why}</p></div>`;
    return `<div class="result no"><h2>Not that one</h2><p>${task.judge ? this.why : (task.hint ?? 'Have another look.')}</p></div>`;
  }
}
