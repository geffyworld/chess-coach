/* Lessons and drills: a board, a question and a way forward. */
import { Board } from '../board.ts';
import { DRILLS, ROUND, round, type DrillId } from '../drills.ts';
import { Exercise, lessonTask, mistakeTask, puzzleTask, type Task } from '../exercise.ts';
import { HABITS } from '../habits.ts';
import { icon } from '../icons.ts';
import { LESSONS, type Lesson } from '../lessons.ts';
import { store } from '../store.ts';
import { button, link, put, toTop, type App, type Screen } from '../ui.ts';

abstract class Work implements Screen {
  abstract readonly tab: 'lessons' | 'drills';
  abstract readonly title: string;
  protected app: App;
  protected at = 0;
  protected exercise: Exercise;
  protected results: boolean[] = [];
  private tasks: (() => Task)[];
  private board: Board | null = null;

  constructor(app: App, tasks: (() => Task)[]) {
    this.app = app;
    this.tasks = tasks;
    this.exercise = this.open();
  }

  /** Runs once, when the last question is behind you. */
  protected abstract finish(): void;
  protected abstract ending(): string;
  protected abstract endActions(): string;

  protected get over(): boolean {
    return this.at >= this.tasks.length;
  }

  private open(): Exercise {
    return new Exercise(this.tasks[this.at](), () => this.app.redraw());
  }

  close(): void {
    this.board?.close();
  }

  act(action: string, value: string): void {
    if (action === 'answer') void this.exercise.answer(value);
    if (action === 'show') this.exercise.show();
    if (action === 'next' && this.exercise.done && !this.over) {
      this.results.push(this.exercise.state === 'right' && this.exercise.tries === 1);
      this.answered(this.at, this.results.at(-1)!);
      this.at++;
      if (this.over) this.finish();
      else this.exercise = this.open();
      toTop();
    }
    this.app.redraw();
  }

  protected answered(_index: number, _right: boolean): void {}

  draw(root: HTMLElement): void {
    if (!this.board) {
      root.innerHTML = `<div class="stage work"><div class="boardbox"></div><aside><div class="against"><h1>${this.title}</h1></div>
        <div class="pips" aria-hidden="true"></div><section class="card panel" aria-live="polite"></section><div class="actions"></div></aside></div>`;
      this.board = new Board(root.querySelector<HTMLElement>('.boardbox')!, {
        onMove: uci => void this.exercise.answer(uci),
        onTap: square => {
          if (this.exercise.task.kind === 'tap') void this.exercise.answer(square);
        }
      });
    }
    const { exercise } = this;
    put(root, '.pips', this.tasks.map((_, i) => `<i class="${i === this.at ? 'on' : i > this.at ? '' : this.pip(this.results[i])}"></i>`).join(''));
    put(root, '.panel', this.over ? this.ending() : exercise.panel());
    const stuck = exercise.task.kind !== 'choice' && (exercise.task.retry ? exercise.tries >= 2 : exercise.state === 'asking');
    put(
      root,
      '.actions',
      this.over
        ? this.endActions()
        : exercise.done
          ? button('next', 'Next', 'main', { icon: 'forward' })
          : stuck && exercise.state !== 'checking'
            ? button('show', 'Show me', 'plain', { icon: 'eye' })
            : ''
    );
    this.board.set(exercise.board());
  }

  protected pip(right: boolean): string {
    return right ? 'yes' : 'no';
  }
}

export class LessonScreen extends Work {
  readonly tab = 'lessons';
  readonly title: string;
  private lesson: Lesson;

  constructor(app: App, lesson: Lesson) {
    super(app, lesson.steps.map(step => () => lessonTask(step)));
    this.lesson = lesson;
    this.title = lesson.name;
  }

  protected pip(): string {
    return 'yes';
  }
  protected finish(): void {
    store.finishLesson(this.lesson.id);
  }
  protected ending(): string {
    return `<div class="takeaway">${icon('star')}<p>Remember</p><h2>${this.lesson.line}</h2></div>`;
  }
  protected endActions(): string {
    const next = LESSONS[LESSONS.indexOf(this.lesson) + 1];
    const habit = Object.values(HABITS).find(h => h.lesson === this.lesson.id);
    return (
      (next ? link(`lesson/${next.id}`, 'Next lesson', 'main', 'forward') : link('new', 'Play a game', 'main', 'play')) +
      (habit ? link(`drill/${habit.drill}`, 'Practise this', 'plain', 'target') : link('lessons', 'All lessons'))
    );
  }
}

export class DrillScreen extends Work {
  readonly tab = 'drills';
  readonly title: string;
  private id: DrillId;
  private positions: string[];

  constructor(app: App, id: DrillId, tasks: (() => Task)[], positions: string[] = []) {
    super(app, tasks);
    this.id = id;
    this.title = DRILLS[id].name;
    this.positions = positions;
  }

  protected answered(index: number, right: boolean): void {
    if (this.id === 'mistakes') store.answerMistake(this.positions[index], right);
  }
  protected finish(): void {
    store.finishDrill(this.id, this.results.filter(Boolean).length);
  }
  protected ending(): string {
    const right = this.results.filter(Boolean).length;
    return `<div class="takeaway">${icon(right === this.results.length ? 'star' : 'target')}<p>${right} of ${this.results.length} right</p><h2>${this.id === 'mixed' || this.id === 'mistakes' ? 'Threat? Forcing? Safe?' : HABITS[DRILLS[this.id].habit].line}</h2></div>`;
  }
  protected endActions(): string {
    const more = this.id !== 'mistakes' || store.dueMistakes().length > 0;
    return (more ? button('again', 'Another round', 'main', { icon: 'again' }) : link('new', 'Play a game', 'main', 'play')) + link('drills', 'All drills');
  }
  act(action: string, value: string): void {
    if (action === 'again') this.app.go(`drill/${this.id}`);
    else super.act(action, value);
  }
}

export function openDrill(app: App, id: DrillId): Screen | null {
  if (id === 'mistakes') {
    const due = store.dueMistakes().slice(0, ROUND);
    return due.length ? new DrillScreen(app, id, due.map(m => () => mistakeTask(app.engine, m)), due.map(m => m.fen)) : null;
  }
  if (!DRILLS[id]) return null;
  const { puzzles, seen } = round(id, store.seen(id));
  store.saveSeen(id, seen);
  return new DrillScreen(app, id, puzzles.map(p => () => puzzleTask(p)));
}
