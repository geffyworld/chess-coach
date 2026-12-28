/* Lessons, drills, the warm-up and the check-up: a board, a question and a way forward. */
import { Board } from '../board.ts';
import { DRILLS, ROUND, checkup, puzzleAt, round, type DrillId, type PuzzleId } from '../drills.ts';
import { Exercise, lessonTask, mistakeTask, puzzleTask, type Task } from '../exercise.ts';
import { HABITS } from '../habits.ts';
import { icon } from '../icons.ts';
import { LESSONS, type Lesson } from '../lessons.ts';
import { checkupForm, drillOf, learnedKinds, lesson as lessonWith, nextLesson } from '../plan.ts';
import { play } from '../sound.ts';
import { day, store } from '../store.ts';
import { button, link, put, tell, topRow, toTop, type App, type Screen } from '../ui.ts';

export interface Item {
  open(): Task;
  /** Runs after your first try. */
  answered?(right: boolean): void;
}

const lessonItem = (lesson: Lesson, step: number): Item => ({ open: () => lessonTask(lesson.steps[step]) });
const puzzleItem = (id: PuzzleId): Item => ({ open: () => puzzleTask(puzzleAt(...id)), answered: right => store.answerPuzzle(id, right) });

abstract class Work implements Screen {
  readonly tab: Screen['tab'];
  readonly title: string;
  protected app: App;
  protected items: Item[];
  /** How many questions there were before missed ones were added again. */
  protected count: number;
  protected at = 0;
  protected exercise: Exercise;
  protected results: boolean[] = [];
  private back: string;
  private board: Board | null = null;

  constructor(app: App, tab: Screen['tab'], title: string, back: string, items: Item[]) {
    this.app = app;
    this.tab = tab;
    this.title = title;
    this.back = back;
    this.items = items;
    this.count = items.length;
    this.exercise = this.open();
  }

  /** Runs once, when the last question is behind you. */
  protected abstract finish(): void;
  protected abstract ending(): string;
  protected abstract endActions(): string;
  /** Missed questions come round once more at the end. */
  protected again = false;

  protected get over(): boolean {
    return this.at >= this.items.length;
  }
  protected get right(): number {
    return this.results.slice(0, this.count).filter(Boolean).length;
  }

  private open(): Exercise {
    return new Exercise(this.items[this.at].open(), () => this.app.redraw());
  }

  close(): void {
    this.board?.close();
  }

  act(action: string, value: string): void {
    if (action === 'answer') void this.exercise.answer(value);
    if (action === 'show') this.exercise.show();
    if (action === 'next' && this.exercise.done && !this.over) {
      const right = this.exercise.clean;
      const first = this.at < this.count;
      this.results.push(right);
      if (first) this.items[this.at].answered?.(right);
      if (first && !right && this.again) this.items.push({ open: this.items[this.at].open });
      this.at++;
      if (this.over) {
        this.finish();
        play('right');
      } else this.exercise = this.open();
      toTop();
    }
    this.app.redraw();
  }

  draw(root: HTMLElement): void {
    if (!this.board) {
      root.innerHTML = `<div class="stage work"><div class="boardbox"></div><aside><div class="against">${topRow(this.back, `<h1 tabindex="-1">${this.title}</h1>`)}</div>
        <div class="pips" aria-hidden="true"></div><section class="card panel" aria-live="polite"></section><div class="actions"></div></aside></div>`;
      this.board = new Board(root.querySelector<HTMLElement>('.boardbox')!, {
        onMove: uci => void this.exercise.answer(uci),
        onTap: square => {
          if (this.exercise.task.kind === 'tap') void this.exercise.answer(square);
        }
      });
    }
    const { exercise } = this;
    put(root, '.pips', this.items.map((_, i) => `<i class="${this.pip(i)}"></i>`).join(''));
    const once = this.at >= this.count && !this.over ? '<p class="once">Once more</p>' : '';
    tell(root, '.panel', this.over ? this.ending() : once + exercise.panel());
    root.querySelector('.stage')!.classList.toggle('ended', this.over);
    put(root, '.actions', this.over ? this.endActions() : this.actions());
    // The last board stays, without its arrows.
    this.board.set(this.over ? { ...exercise.board(), arrows: [], rings: [], open: false } : exercise.board());
  }

  private actions(): string {
    const { exercise } = this;
    if (exercise.state === 'failed') return button('reload-app', 'Reload', 'main', { icon: 'again' });
    if (exercise.done) return button('next', 'Next', 'main', { icon: 'forward' });
    const { task, state, tries } = exercise;
    if (state === 'checking' || task.silent || task.kind === 'choice') return '';
    // A lesson lets you try twice before it offers the answer.
    return task.tries === Infinity && tries < 2 ? '' : button('show', 'Show me', 'plain', { icon: 'eye' });
  }

  private pip(i: number): string {
    const right = i < this.at ? this.results[i] : i === this.at && this.exercise.done && this.exercise.task.kind !== 'show' ? this.exercise.clean : undefined;
    if (right === undefined) return i === this.at ? 'on' : '';
    return this.exercise.task.silent ? 'on' : right ? 'yes' : 'no';
  }
}

const card = (disc: string, small: string, line: string) => `<div class="takeaway">${disc}<p>${small}</p><h2>${line}</h2></div>`;
const tick = `<span class="disc">${icon('check')}</span>`;

export class LessonScreen extends Work {
  private lesson: Lesson;

  constructor(app: App, lesson: Lesson) {
    super(app, 'lessons', lesson.name, 'lessons', lesson.steps.map((_, i) => lessonItem(lesson, i)));
    this.lesson = lesson;
  }

  protected finish(): void {
    store.finishLesson(this.lesson.id, this.results.flatMap((right, i) => (right ? [] : [i])));
  }
  protected ending(): string {
    return card(tick, 'Remember', this.lesson.line);
  }
  protected endActions(): string {
    const next = LESSONS[LESSONS.indexOf(this.lesson) + 1];
    return link(`drill/${drillOf(this.lesson)}`, 'Practise this', 'main', 'target') + (next ? link(`lesson/${next.id}`, 'Next lesson', 'plain', 'forward') : link('', 'Home', 'plain', 'home'));
  }
}

/** A round of questions with a score at the end. */
abstract class Round extends Work {
  protected again = true;
  protected best = false;
  protected abstract line: string;

  protected ending(): string {
    const more = this.items.length - this.count;
    return card(
      `<strong class="score">${this.right} of ${this.count}</strong>${this.best ? '<span class="best">New best</span>' : ''}`,
      more ? `${more} needed a second look` : 'All right the first time',
      this.line
    );
  }
}

export class DrillScreen extends Round {
  private id: DrillId;
  protected line: string;

  constructor(app: App, id: DrillId, items: Item[]) {
    super(app, 'drills', DRILLS[id].name, 'drills', items);
    this.id = id;
    this.line = id === 'mixed' || id === 'mistakes' ? HABITS.threat.name : HABITS[DRILLS[id].habit].line;
  }

  protected finish(): void {
    // A short round of your own mistakes can't be compared with the last one.
    this.best = store.finishDrill(this.id, this.right) && this.id !== 'mistakes';
    if (!nextLesson()) store.saveFocusRun(this.id);
  }
  protected endActions(): string {
    const more = this.id !== 'mistakes' || store.dueMistakes().length > 0;
    return link('', 'Home', 'main', 'home') + (more ? button('again', 'Another round', 'plain', { icon: 'again' }) : link('drills', 'All drills'));
  }
  act(action: string, value: string): void {
    if (action === 'again') this.app.go(`drill/${this.id}`);
    else super.act(action, value);
  }
}

const mistakeItem = (app: App, mistake: Parameters<typeof mistakeTask>[1] & { fen: string }): Item => ({
  open: () => mistakeTask(app.engine, mistake),
  answered: right => store.answerMistake(mistake.fen, right)
});

export function openDrill(app: App, id: DrillId): Screen | null {
  if (id === 'mistakes') {
    const due = store.dueMistakes();
    return due.length ? new DrillScreen(app, id, due.map(m => mistakeItem(app, m))) : null;
  }
  if (!DRILLS[id]) return null;
  const { ids, seen } = round(id, store.seen(id));
  store.saveSeen(id, seen);
  return new DrillScreen(app, id, ids.map(puzzleItem));
}

const shuffled = <T>(list: T[]) => list.map(x => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(x => x[1]);

/** What you got wrong lately, then questions from lessons you have finished. */
function warmupItems(app: App): Item[] {
  const today = day();
  const mistakes = store.dueMistakes().map(m => mistakeItem(app, m));
  const steps = store
    .lessonMisses()
    .filter(m => m.due <= today)
    .map((m): Item => ({ ...lessonItem(lessonWith(m.id), m.step), answered: right => store.answerLessonMiss(m, right) }));
  const misses = store.misses().filter(m => m.due <= today).map(m => puzzleItem([m.kind, m.i]));
  const items = [...mistakes, ...[...steps, ...misses].slice(0, 2)];
  const kinds = shuffled(learnedKinds());
  const rounds = kinds.map(kind => ({ kind, ...round(kind, store.seen(kind)) }));
  const used = new Map<DrillId, number>();
  while (items.length < ROUND) {
    const { kind, ids } = rounds[items.length % rounds.length];
    const n = used.get(kind) ?? 0;
    items.push(puzzleItem(ids[n % ids.length]));
    used.set(kind, n + 1);
  }
  for (const { kind, ids } of rounds) store.saveSeen(kind, [...new Set([...store.seen(kind), ...ids.slice(0, used.get(kind) ?? 0).map(id => id[1])])]);
  return shuffled(items);
}

export class WarmupScreen extends Round {
  protected line = HABITS.threat.name;

  constructor(app: App) {
    super(app, 'home', 'Warm-up', '', warmupItems(app));
  }
  protected finish(): void {
    store.didToday({ warmup: true });
  }
  protected endActions(): string {
    const next = store.today().lesson ? undefined : nextLesson();
    return (next ? link(`lesson/${next.id}`, `Lesson: ${next.name}`, 'main', 'book') : link('play', 'Play', 'main', 'play')) + link('', 'Home', 'plain', 'home');
  }
}

export class CheckupScreen extends Work {
  private before = store.checkups().at(-1);

  constructor(app: App) {
    super(app, 'progress', 'Check-up', '', checkup(checkupForm()).map(p => ({ open: () => puzzleTask(p, true) })));
  }
  protected finish(): void {
    store.addCheckup(this.right, this.count);
  }
  protected ending(): string {
    const { before } = this;
    return card(
      `<strong class="score">${this.right} of ${this.count}</strong>${before && this.right > before.right ? `<span class="best">Up ${this.right - before.right}</span>` : ''}`,
      before ? `Last time: ${before.right} of ${before.of}` : 'This is your starting point',
      before ? 'Same test, new positions' : 'We check again in two weeks'
    );
  }
  protected endActions(): string {
    return link('', 'Home', 'main', 'home') + link('progress', 'Progress', 'plain', 'chart');
  }
}
