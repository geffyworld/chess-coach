/* Lessons, drills, the warm-up and the check-up: a board, a question and a way forward. */
import { Board } from '../board.ts';
import { CHECKUPS, DRILLS, PUZZLE_KINDS, ROUND, checkup, firstCheckup, round, type DrillId, type Puzzle, type PuzzleId, type PuzzleKind } from '../drills.ts';
import { Exercise, lessonTask, mistakeTask, puzzleTask, type Task } from '../exercise.ts';
import { icon } from '../icons.ts';
import { LESSONS, type Lesson } from '../lessons.ts';
import { checkupForm, comparable, drillOf, learnedKinds, lesson as lessonWith, nextLesson, todayPlan } from '../plan.ts';
import { play } from '../sound.ts';
import { store } from '../store.ts';
import { button, link, put, tell, topRow, toTop, type App, type Screen } from '../ui.ts';

export interface Item {
  open(): Task;
  /** Runs after your first try. */
  answered?(right: boolean): void;
}

const lessonItem = (lesson: Lesson, step: number): Item => ({ open: () => lessonTask(lesson.steps[step]) });
const puzzleItem = (app: App, id: PuzzleId, open: boolean): Item => ({
  open: () => puzzleTask(id, { open: open ? app.engine : undefined }),
  answered: right => store.answerPuzzle(id, right)
});
/** Two rounds of a kind are enough to know what it looks like. After that, noticing it is part of the question. */
const FAMILIAR = 2 * ROUND;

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
  /** Said above the first question. */
  protected opening = '';
  /** Missed questions come round once more at the end. */
  protected again = false;

  protected get over(): boolean {
    return this.at >= this.items.length;
  }
  protected get right(): number {
    return this.results.slice(0, this.count).filter(Boolean).length;
  }

  protected open(): Exercise {
    return new Exercise(this.items[this.at].open(), () => this.app.redraw());
  }

  close(): void {
    this.board?.close();
  }

  act(action: string, value: string): void {
    if (action === 'answer') void this.exercise.answer(value);
    if (action === 'show') this.exercise.show();
    if (action === 'skip') this.exercise.skip();
    if ((action === 'next' || action === 'skip') && this.exercise.done && !this.over) {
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
    const once = this.at >= this.count && !this.over ? '<p class="once">Once more</p>' : this.at === 0 && !exercise.done ? this.opening : '';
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
    if (task.unsure && state !== 'checking') return button('skip', "I don't know");
    if (state === 'checking' || task.silent || task.kind === 'choice') return '';
    // A lesson lets you try twice before it offers the answer.
    return task.tries === Infinity && tries < 2 ? '' : button('show', 'Show me', 'plain', { icon: 'eye' });
  }

  protected pip(i: number): string {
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
    const { finish } = this.lesson;
    return link(finish ? `finish/${finish}` : `drill/${drillOf(this.lesson)}`, 'Practise this', 'main', 'target') + (next ? link(`lesson/${next.id}`, 'Next lesson', 'plain', 'forward') : link('', 'Home', 'plain', 'home'));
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
    this.line = DRILLS[id].line;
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
  // Naming what to look for is a help that fades. A mixed round never says.
  const familiar = (store.drills()[id]?.rounds ?? 0) >= 2;
  return new DrillScreen(app, id, ids.map((puzzle, i) => puzzleItem(app, puzzle, id === 'mixed' || (familiar && i % 2 === 1))));
}

const shuffled = <T>(list: T[]) => list.map(x => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(x => x[1]);

/** A warm-up for someone with only a lesson or two behind them is shorter. */
const SHORT = 5;
const LESSONS_FOR_FULL = 3;
const REVIEW = 3;
/** With more missed questions waiting than this, they fill the warm-up. */
const BACKLOG = 6;

/** What you got wrong lately, one question from an old lesson, then fresh ones from lessons you have finished. */
function warmupItems(app: App): Item[] {
  const size = store.lessons().length < LESSONS_FOR_FULL ? SHORT : ROUND;
  const boosted = store.boost();
  // What you got wrong says what to look for again, until you have solved it once.
  const puzzle = (id: PuzzleId, missed = false) => puzzleItem(app, id, !missed && !boosted.includes(id[0]) && store.practised(id[0]) >= FAMILIAR);
  const items = store.dueMistakes().slice(0, REVIEW).map(m => mistakeItem(app, m));
  const recall = store.recall();
  const misses = store.dueMisses();
  const room = size - items.length;
  for (const due of misses.slice(0, misses.length > BACKLOG ? room - (recall ? 1 : 0) : Math.min(REVIEW, room - 2)))
    items.push(
      'puzzle' in due
        ? puzzle([due.puzzle.kind, due.puzzle.i], due.puzzle.solved === 0)
        : { ...lessonItem(lessonWith(due.lesson.id), due.lesson.step), answered: right => store.answerLessonMiss(due.lesson, right) }
    );
  if (recall) items.push({ ...lessonItem(lessonWith(recall.id), recall.step), answered: right => store.answerRecall(recall, right) });

  const learned = learnedKinds();
  const boost = boosted.filter(kind => learned.includes(kind));
  const kinds = [...boost, ...shuffled(learned.filter(kind => !boost.includes(kind)))];
  const rounds = kinds.map(kind => ({ kind, ids: round(kind, store.seen(kind)).ids, used: 0 }));
  for (let i = 0; items.length < size; i++) {
    const from = rounds[i % rounds.length];
    items.push(puzzle(from.ids[from.used++ % from.ids.length]));
  }
  for (const { kind, ids, used } of rounds) store.saveSeen(kind, [...new Set([...store.seen(kind), ...ids.slice(0, used).map(id => id[1])])]);
  return shuffled(items);
}

export class WarmupScreen extends Round {
  /** A line from a lesson you know, so that it comes back too. */
  protected line = shuffled(store.lessons().map(id => lessonWith(id).line))[0] ?? DRILLS.safe.line;

  constructor(app: App) {
    super(app, 'home', 'Warm-up', '', warmupItems(app));
  }
  protected finish(): void {
    store.finishWarmup();
  }
  protected endActions(): string {
    const next = todayPlan().steps.find(s => !s.done);
    if (!next) return link('', 'Home', 'main', 'home');
    return link(next.path, next.id === 'lesson' ? `Lesson: ${next.name}` : next.name, 'main', next.id === 'lesson' ? 'book' : 'play') + link('', 'Home', 'plain', 'home');
  }
}

/** A difference smaller than this is luck as often as progress. */
const REAL_CHANGE = 4;

export class CheckupScreen extends Work {
  private first = !store.checkups().length;
  private before = comparable(2 * PUZZLE_KINDS.length);
  private puzzles: Puzzle[];
  private score = 0;
  private missed: number[] = [];
  /** Going through the answers afterwards. */
  private answers = false;

  constructor(app: App) {
    const first = !store.checkups().length;
    const puzzles = first ? firstCheckup() : checkup(checkupForm());
    const items = puzzles.map((p, i): Item => ({ open: () => puzzleTask([kindOf(i), 0], { silent: true, unsure: true, open: first ? undefined : app.engine }, p) }));
    super(app, 'progress', first ? 'Starting point' : 'Check-up', '', items);
    this.puzzles = puzzles;
    this.opening = first ? `<p class="under">${this.count} quick questions. Most will be new to you. That's the point.</p>` : '';
  }

  act(action: string, value: string): void {
    if (action === 'answers') {
      this.answers = true;
      this.at = 0;
      this.opening = '';
      this.items = this.missed.map(i => ({ open: () => puzzleTask([kindOf(i), 0], {}, this.puzzles[i]) }));
      this.exercise = this.open();
      toTop();
    }
    super.act(action, value);
  }
  protected open(): Exercise {
    const exercise = super.open();
    if (this.answers) exercise.show();
    return exercise;
  }
  protected pip(i: number): string {
    return this.answers ? (i <= this.at ? 'on' : '') : super.pip(i);
  }
  protected finish(): void {
    if (this.answers) return;
    this.score = this.right;
    this.missed = this.results.flatMap((right, i) => (right ? [] : [i]));
    // Two questions of a kind, and neither of them right.
    const weak = this.first ? [] : PUZZLE_KINDS.filter(kind => this.missed.filter(i => kindOf(i) === kind).length === 2);
    store.addCheckup(this.score, this.count, weak);
  }
  protected ending(): string {
    const { before, score, count, first } = this;
    const up = before ? score - before.right : 0;
    const weak = store.checkups().at(-1)?.weak ?? [];
    const learned = learnedKinds();
    // Don't send anyone to something their lessons haven't covered yet.
    const work = weak.find(kind => learned.includes(kind)) ?? (nextLesson() ? undefined : weak[0]);
    const fulls = store.checkups().length - 1;
    const small = first ? 'This is your starting point' : before ? `Last time: ${before.right} of ${before.of}` : 'We check again in two weeks';
    const line = first
      ? score === count
        ? 'A strong start.'
        : 'Your lessons cover the rest.'
      : work
        ? `Work on: ${DRILLS[work].name}`
        : weak.length
          ? 'Your next lessons cover the rest'
          : !before
            ? 'Now we have a score to beat'
            : Math.abs(up) < REAL_CHANGE
              ? 'About the same as last time'
              : fulls > CHECKUPS
                ? 'Same test as before'
                : 'Same test, new positions';
    return card(`<strong class="score">${score} of ${count}</strong>${up >= REAL_CHANGE ? `<span class="best">Up ${up}</span>` : ''}`, small, line);
  }
  protected endActions(): string {
    return (this.missed.length && !this.answers ? button('answers', 'See the answers', 'plain', { icon: 'eye' }) : link('progress', 'Progress', 'plain', 'chart')) + link('', 'Home', 'main', 'home');
  }
}

/** The questions of a check-up go through the kinds in order. */
const kindOf = (i: number): PuzzleKind => PUZZLE_KINDS[i % PUZZLE_KINDS.length];
