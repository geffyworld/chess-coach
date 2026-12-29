/* Going over a finished game, one key moment at a time. You look for the better move before you see it. */
import { Chess } from 'chess.js';
import { moveFrom, playUci } from '../board-facts.ts';
import { Board, type BoardState } from '../board.ts';
import { adviceCard, followMoves, headline, mark, played, short, tracker } from '../coach-card.ts';
import { isSlip } from '../coach.ts';
import { Exercise, STOPPED, mistakeTask } from '../exercise.ts';
import { HABITS, type HabitId } from '../habits.ts';
import { icon } from '../icons.ts';
import { practice, stuckHabits } from '../plan.ts';
import { store, type FinishedGame, type Note } from '../store.ts';
import { button, calm, link, plural, put, tell, topRow, toTop, type App, type Screen } from '../ui.ts';
import { PlayScreen, RESULT } from './play.ts';

const W = 300;
const H = 76;
/** More moments than this don't fit side by side. */
const ROW = 5;
/** Playing through the game to another moment: the longest for one move, and for all of them, in milliseconds. */
const STEP = 150;
const WALK = 1800;

/** Your winning chance after each of your moves, with a dot on every key moment. */
export function chanceLine({ chances, key }: Pick<FinishedGame, 'chances' | 'key'>, on: number): string {
  if (chances.length < 3) return '';
  const end = chances.at(-1)!.ply || 1;
  const x = (ply: number) => (ply / end) * 100;
  const y = (after: number) => 100 - after;
  const path = chances.map((c, i) => `${i ? 'L' : 'M'}${((x(c.ply) * W) / 100).toFixed(1)} ${((y(c.after) * H) / 100).toFixed(1)}`).join('');
  return `<figure class="line"><figcaption>Your winning chance</figcaption><div class="plot"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="half" d="M0 ${H / 2}H${W}"/><path class="data" d="${path}"/></svg>
    ${key.map((n, i) => `<button data-act="moment" data-value="${i}" aria-label="Moment ${i + 1}, ${Math.round(n.advice.after)}%" class="${n.advice.grade}" ${on === i ? 'aria-current="true"' : ''} style="left:${x(n.ply)}%;top:${y(n.advice.after)}%"></button>`).join('')}
    </div><span class="hundred">100%</span><span class="fifty">50%</span><span class="zero">0%</span></figure>`;
}

/** The last review, so that you find your answers again after playing on. Open questions start afresh: leaving dropped their searches. */
let kept: { id: string; trials: (Exercise | null)[] } | null = null;

const placeAt = (id: string, moment: number) => `${encodeURIComponent(id)}~${moment}`;

export class ReviewScreen implements Screen {
  readonly tab = 'progress';
  readonly title = 'Review';
  private app: App;
  private game: FinishedGame;
  private board: Board | null = null;
  private at = 0;
  private looking: number | null = null;
  /** One question for every slip. They keep their answers when you go back to them. */
  private trials: (Exercise | null)[];
  private ending = false;
  /** Habits that this game showed have stuck. Said once. */
  private stuck: HabitId[] = [];
  /** The position before every move, and the last one. */
  private fens: string[];
  /** How many moves the board has played, and what it shows. */
  private ply = 0;
  private shown = '';
  /** Where the board is walking to, and its next step. */
  private goal = 0;
  private walk: ReturnType<typeof setTimeout> | undefined;

  constructor(app: App, game: FinishedGame, moment?: number) {
    this.app = app;
    this.game = game;
    this.at = moment ?? 0;
    this.trials = moment !== undefined && kept?.id === game.id ? kept.trials.map(t => (t?.done ? t : null)) : game.key.map(() => null);
    kept = { id: game.id, trials: this.trials };
    if (!game.key.length) this.looking = game.moves.length;
    const chess = new Chess();
    this.fens = [chess.fen(), ...game.moves.map(uci => (playUci(chess, uci), chess.fen()))];
  }

  close(): void {
    clearTimeout(this.walk);
    this.board?.close();
  }

  act(action: string, value: string): void {
    if (action === 'moment') this.show(Number(value));
    if (action === 'next') this.show(this.at + 1);
    if (action === 'look') this.looking = Number(value);
    if (action === 'show') this.trial?.show();
    this.app.redraw();
    if (action !== 'show') toTop();
  }

  private show(index: number): void {
    this.looking = null;
    this.ending = index >= this.game.key.length;
    if (this.ending) return this.finish();
    this.at = index;
  }

  private get trial(): Exercise | null {
    return this.trials[this.at];
  }

  /** The better move leaves a game to play. */
  private get canPlayOn(): boolean {
    const { fen, advice } = this.game.key[this.at];
    const chess = new Chess(fen);
    return !!advice.betterMove && !!playUci(chess, advice.betterMove) && !chess.isGameOver() && this.app.engineState !== 'broken';
  }

  private isSlip = (note: Note) => isSlip(note.advice.grade) && !!note.advice.betterMove;

  private finish(): void {
    store.fixGame(this.game.id, this.trials.filter(t => t?.state === 'right').length);
    const habit = this.lesson();
    // Looking back at an old game doesn't change what to work on now.
    if (store.games()[0]?.id !== this.game.id) return;
    if (habit) store.saveFocus(habit);
    const now = stuckHabits();
    const fresh = now.filter(id => !store.stuck().includes(id));
    if (fresh.length) this.stuck = fresh;
    store.saveStuck(now);
  }

  /** The habit that slipped most in this game. */
  private lesson(): HabitId | null {
    const count = this.counts();
    const cost = (id: HabitId) => this.game.key.filter(n => n.advice.habit === id).reduce((sum, n) => sum + n.advice.loss, 0);
    return (Object.keys(count) as HabitId[]).filter(id => id in HABITS).sort((a, b) => count[b]! - count[a]! || cost(b) - cost(a))[0] ?? null;
  }

  private counts(): Partial<Record<HabitId, number>> {
    if (this.game.slips) return this.game.slips;
    const count: Partial<Record<HabitId, number>> = {};
    for (const { advice } of this.game.key) if (advice.habit && isSlip(advice.grade)) count[advice.habit] = (count[advice.habit] ?? 0) + 1;
    return count;
  }

  draw(root: HTMLElement): void {
    const { game, at, looking } = this;
    const first = !this.board;
    if (!this.board) {
      const share = game.dropped === undefined ? '' : `Pieces given away: ${game.dropped}`;
      root.innerHTML = `<div class="stage review"><div class="boardbox"></div><aside aria-label="Review">
        <div class="against">${topRow('progress', `<h1 tabindex="-1">${game.result === 'stopped' ? 'Ended' : RESULT[game.result]}</h1><p>${share}</p>`)}</div><div class="graph"></div><nav class="steps" aria-label="Key moments"></nav>
        <section class="card coach" aria-live="polite"></section><div class="movebox" aria-label="Moves"></div><div class="actions"></div></aside></div>`;
      this.board = new Board(root.querySelector<HTMLElement>('.boardbox')!, { onMove: uci => void this.trial?.answer(uci) });
      // The dots are small, so a tap anywhere on the chart finds the nearest one.
      root.querySelector('.graph')!.addEventListener('click', event => {
        const { clientX, clientY } = event as MouseEvent;
        const near = [...root.querySelectorAll<HTMLElement>('.plot button')]
          .map(dot => ({ dot, box: dot.getBoundingClientRect() }))
          .map(({ dot, box }) => ({ dot, far: Math.hypot(box.x + box.width / 2 - clientX, box.y + box.height / 2 - clientY) }))
          .sort((a, b) => a.far - b.far)[0];
        event.stopPropagation();
        if (near) this.act('moment', near.dot.dataset.value!);
      });
    }
    if (looking === null && !this.ending && !this.trial && this.isSlip(game.key[at]) && this.app.engineState !== 'broken')
      this.trials[at] = new Exercise(mistakeTask(this.app.engine, game.key[at]), () => this.app.redraw());
    const on = looking === null && !this.ending ? at : -1;
    put(root, '.graph', chanceLine(game, on));
    put(root, '.steps', this.steps(on));
    tell(root, '.coach', this.card());
    put(root, '.actions', this.actions());
    const list = tracker(game.moves, ply => this.gradeAt(ply), looking ?? (this.ending ? game.moves.length : game.key[at].ply + 1));
    followMoves(root.querySelector('.movebox')!, put(root, '.movebox', list));
    this.travel(first);
  }

  /** Plays quickly through the moves between the position on the board and the one to show. */
  private travel(first: boolean): void {
    const { game, fens } = this;
    const to = this.looking ?? (this.ending ? game.moves.length : game.key[this.at].ply);
    // On its way there already. It shows the latest view when it arrives.
    if (this.walk !== undefined && to === this.goal) return;
    clearTimeout(this.walk);
    this.walk = undefined;
    this.goal = to;
    const show = (state: BoardState) => {
      this.shown = state.fen;
      this.board!.set(state);
    };
    if (first || to === this.ply || calm()) {
      this.ply = to;
      return show(this.view());
    }
    const within = Math.min(STEP, WALK / Math.abs(to - this.ply));
    const step = () => {
      // A move that you tried goes back first.
      if (this.shown === fens[this.ply]) this.ply += Math.sign(to - this.ply);
      const there = this.ply === to;
      show(there ? { ...this.view(), within } : { fen: fens[this.ply], side: game.me, last: game.moves[this.ply - 1], within });
      this.walk = there ? undefined : setTimeout(step, within);
    };
    step();
  }

  private steps(on: number): string {
    const { key } = this.game;
    if (!key.length) return '';
    if (key.length <= ROW)
      return key.map((n, i) => `<button data-act="moment" data-value="${i}" ${on === i ? 'aria-current="true"' : ''} aria-label="Moment ${i + 1}">${i + 1}${mark(n.advice.grade)}</button>`).join('');
    const go = (to: number, name: 'back' | 'next', label: string) =>
      `<button class="arrow" data-act="moment" data-value="${to}" aria-label="${label}" ${to < 0 || to >= key.length ? 'disabled' : ''}>${icon(name)}</button>`;
    return `${go(this.at - 1, 'back', 'Previous moment')}<b>${this.at + 1} of ${key.length}</b>${go(this.at + 1, 'next', 'Next moment')}`;
  }

  private gradeAt(ply: number) {
    return this.game.key.find(n => n.ply === ply && !n.undone)?.advice.grade;
  }

  private view(): BoardState {
    const { game, looking, trial } = this;
    if (looking !== null || this.ending) {
      const shown = looking ?? game.moves.length;
      return { fen: this.fens[shown], side: game.me, last: game.moves[shown - 1] };
    }
    if (trial) return trial.board();
    const { fen, move, advice } = game.key[this.at];
    return { fen, side: game.me, arrows: [{ move, color: isSlip(advice.grade) ? 'red' : 'green' }] };
  }

  private card(): string {
    const { game, looking, trial } = this;
    if (looking !== null) {
      if (!looking) return headline('No moves', icon('eye'));
      const chess = new Chess();
      for (const uci of game.moves.slice(0, looking)) playUci(chess, uci);
      const move = chess.history({ verbose: true }).at(-1)!;
      return headline(`Move ${Math.ceil(looking / 2)}`, icon('eye'), 'plain', played(move.color === game.me ? 'You' : 'They', move));
    }
    if (this.ending) return this.summary();
    const note = game.key[this.at];
    const under = `Move ${Math.floor(note.ply / 2) + 1}: ${this.said(note)}`;
    if (!trial) return adviceCard(note.advice, true, under);
    if (trial.state === 'right') return `${headline('You fixed it', icon('check'), 'good', under)}<p>${trial.why}</p>${note.advice.reply ? `<p>${note.advice.why}</p>` : ''}`;
    if (trial.done) return adviceCard(note.advice, true, under);
    if (trial.state === 'failed') return STOPPED;
    if (trial.state === 'checking') return `${headline('Find a better move', icon('target'), 'plain', under)}<p class="thinking">Checking your move</p>`;
    const again = trial.state === 'wrong' ? `<p class="better"><b>Not that one.</b> ${trial.why}</p>` : '';
    return `${headline('Find a better move', icon('target'), 'plain', under)}${again || (note.advice.reply ? `<p>${note.advice.why}</p>` : '')}`;
  }

  private summary(): string {
    const habit = this.lesson();
    const slips = this.trials.filter(Boolean);
    const found = slips.filter(t => t!.state === 'right').length;
    const first = slips.filter(t => t!.clean).length;
    const score =
      (slips.length ? `<p class="under">You found ${found} of ${slips.length}${first && found > 1 ? `, ${first === found ? 'all' : first} first time` : ''}</p>` : '') +
      this.stuck.map(id => `<p class="under">Now a habit: ${HABITS[id].line}</p>`).join('');
    if (!habit) return `<div class="takeaway"><span class="disc">${icon('star')}</span><p>Next game, remember</p><h2>${HABITS.threat.name}</h2>${score}</div>`;
    const times = this.counts()[habit]!;
    return `<div class="takeaway"><span class="disc blue">${icon('star')}</span><p>Next game, remember</p><h2>${HABITS[habit].line}</h2><p>This slipped ${times === 1 ? 'once' : plural(times, 'time')}.</p>${score}</div>`;
  }

  private said(note: Note): string {
    return `${short(moveFrom(note.fen, note.move))}${note.undone ? ', taken back' : ''}`;
  }

  private actions(): string {
    const { game, at, looking, trial } = this;
    if (looking !== null && game.key.length) return button('moment', 'Back to key moments', 'main', { value: String(at) });
    if (looking !== null) return link('new', 'New game', 'main', 'play');
    if (this.ending) {
      const habit = this.lesson();
      return link('new', 'New game', habit ? 'plain' : 'main', 'play') + (habit ? link(practice(habit).path, 'Practise this', 'main', 'target') : '');
    }
    if (trial?.state === 'failed') return button('reload-app', 'Reload', 'main', { icon: 'again' });
    if (trial && !trial.done) return button('show', 'Show me', 'plain', { icon: 'eye' });
    const again = trial && this.canPlayOn ? link(`again/${placeAt(game.id, at)}`, 'Play on', 'plain', 'play') : '';
    return again + button('next', at + 1 < game.key.length ? 'Next moment' : 'Sum up', 'main', { icon: 'forward' });
  }
}

/** "<game>~<moment>" */
function find(place: string): { game: FinishedGame; moment?: number } | null {
  const [id, moment] = place.split('~');
  const game = store.games().find(g => g.id === id);
  return game ? { game, moment: game.key[Number(moment)] ? Number(moment) : undefined } : null;
}

export function openReview(app: App, place: string): Screen | null {
  const found = find(place);
  return found && new ReviewScreen(app, found.game, found.moment);
}

/** A key moment again, from the better move on, against the same opponent. */
export function openPlayOn(app: App, place: string): Screen | null {
  const { game, moment } = find(place) ?? {};
  const note = moment === undefined ? undefined : game?.key[moment];
  if (!game || !note?.advice.betterMove) return null;
  const at = placeAt(game.id, moment!);
  return new PlayScreen(
    app,
    { me: game.me, level: game.level, mode: 'think', start: note.fen, moves: [note.advice.betterMove], notes: [], practice: true },
    { review: `review/${at}`, again: `again/${at}` }
  );
}
