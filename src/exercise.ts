/* One question with a board: tap a piece, make a move or choose an answer. Used by lessons, drills and reviews. */
import { Chess, type Color } from 'chess.js';
import type { Arrow, BoardState } from './board.ts';
import { moveFrom, playUci, say } from './board-facts.ts';
import { isSlip, judge, study } from './coach.ts';
import type { Puzzle } from './drills.ts';
import type { Engine } from './engine.ts';
import type { Step } from './lessons.ts';
import type { Mistake, Note } from './store.ts';

export interface Task {
  kind: 'show' | 'tap' | 'move' | 'choice';
  text: string;
  fen: string;
  side: Color;
  last?: string;
  arrows?: Arrow[];
  options?: string[];
  answers: string[];
  solution?: string;
  why: string;
  /** Wrong answers may be tried again. */
  retry: boolean;
  /** Judges a move when more than one answer can be right. */
  judge?: (uci: string) => Promise<{ right: boolean; why: string }>;
}

const turn = (fen: string) => new Chess(fen).turn();

export function lessonTask(step: Step): Task {
  const base = { fen: step.fen, side: step.view ?? ('w' as const), retry: true };
  const arrows = 'arrows' in step ? step.arrows?.map((move): Arrow => ({ move, color: 'blue' })) : undefined;
  if (step.kind === 'show') return { ...base, kind: 'show', text: step.text, arrows, answers: [], why: '' };
  if (step.kind === 'choice') return { ...base, kind: 'choice', text: step.ask, arrows, options: step.options, answers: [String(step.answer)], why: step.why };
  return { ...base, kind: step.kind, text: step.ask, answers: step.answers, solution: step.kind === 'move' ? step.answers[0] : undefined, why: step.why };
}

export const puzzleTask = (p: Puzzle): Task => ({
  ...p,
  text: p.ask,
  side: turn(p.fen),
  arrows: p.arrow ? [{ move: p.arrow, color: 'blue' }] : [],
  retry: false
});

/** Puts you back in the position where you slipped. */
export function mistakeTask(engine: Engine, { fen, move, advice }: Mistake | Note): Task {
  const lines = study(engine, fen);
  lines.catch(() => undefined);
  const best = `${advice.better ?? ''}.`;
  return {
    kind: 'move',
    text: `You played ${say(moveFrom(fen, move))} here. Find a stronger move.`,
    fen,
    side: turn(fen),
    answers: [advice.betterMove!],
    solution: advice.betterMove!,
    why: best,
    retry: false,
    judge: async uci => {
      const verdict = await judge(engine, fen, await lines, uci);
      if (!isSlip(verdict.grade)) return { right: true, why: verdict.why };
      return { right: false, why: `${uci === move ? advice.why : verdict.why} Better: ${best}` };
    }
  };
}

export class Exercise {
  readonly task: Task;
  state: 'asking' | 'checking' | 'right' | 'wrong' | 'shown' = 'asking';
  chosen: string | null = null;
  tries = 0;
  why: string;
  private changed: () => void;

  constructor(task: Task, changed: () => void) {
    this.task = task;
    this.why = task.why;
    this.changed = changed;
  }

  get done(): boolean {
    return this.task.kind === 'show' || this.state === 'right' || this.state === 'shown' || (this.state === 'wrong' && !this.task.retry);
  }

  async answer(value: string): Promise<void> {
    if (this.done || this.state === 'checking') return;
    if (this.task.kind === 'tap' && new Chess(this.task.fen).get(value as never) === undefined) return;
    this.chosen = value;
    this.tries++;
    let right = this.task.answers.includes(value);
    if (this.task.judge) {
      this.state = 'checking';
      this.changed();
      ({ right, why: this.why } = await this.task.judge(value));
    }
    this.state = right ? 'right' : 'wrong';
    this.changed();
  }

  show(): void {
    this.state = 'shown';
    this.changed();
  }

  board(): BoardState {
    const { task, state, chosen } = this;
    const finished = state === 'shown' || (state === 'wrong' && !task.retry);
    const answers = state === 'right' && task.kind !== 'choice' ? [chosen!] : task.answers;
    const base: BoardState = { fen: task.fen, side: task.side, last: task.last, arrows: task.arrows };
    if (task.kind === 'tap') {
      return {
        ...base,
        arrows: [...(task.arrows ?? []), ...(this.done && task.solution ? [{ move: task.solution, color: 'red' as const }] : [])],
        rings: [
          ...(state === 'wrong' ? [{ square: chosen!, color: 'red' as const }] : []),
          ...(this.done ? answers.map(square => ({ square, color: 'green' as const })) : [])
        ]
      };
    }
    if (task.kind !== 'move') return base;
    if (state === 'right' || state === 'checking') {
      const chess = new Chess(task.fen);
      playUci(chess, chosen!);
      return { ...base, fen: chess.fen(), last: chosen!, arrows: [] };
    }
    if (finished) return { ...base, arrows: [...(task.solution ? [{ move: task.solution, color: 'green' as const }] : [])] };
    return { ...base, open: true };
  }

  /** The question, or how it went. */
  panel(): string {
    const { task, state } = this;
    if (task.kind === 'show') return `<p class="lead">${task.text}</p>`;
    const ask = `<p class="lead ask">${task.text}</p>`;
    const options = task.options
      ? `<div class="options">${task.options
          .map((o, i) => {
            const right = this.done && task.answers.includes(String(i));
            const wrong = state === 'wrong' && this.chosen === String(i);
            return `<button class="btn plain ${right ? 'yes' : wrong ? 'no' : ''}" data-act="answer" data-value="${i}" ${this.done ? 'disabled' : ''}>${o}</button>`;
          })
          .join('')}</div>`
      : '';
    const result =
      state === 'checking'
        ? '<p class="thinking">Checking your move</p>'
        : state === 'right'
          ? `<div class="result yes"><h2>Right</h2><p>${this.why}</p></div>`
          : state === 'shown'
            ? `<div class="result"><p>${this.why}</p></div>`
            : state === 'wrong'
              ? `<div class="result no"><h2>Not quite</h2><p>${task.retry ? 'Have another look.' : this.why}</p></div>`
              : '';
    return ask + options + result;
  }
}

