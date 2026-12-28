/* Going over a finished game, one key moment at a time. */
import { Chess } from 'chess.js';
import { moveFrom, playUci, say } from '../board-facts.ts';
import { Board, type BoardState } from '../board.ts';
import { adviceCard, followMoves, headline, mark, tracker } from '../coach-card.ts';
import { isSlip } from '../coach.ts';
import { Exercise, mistakeTask } from '../exercise.ts';
import { icon } from '../icons.ts';
import { store, type FinishedGame, type Note } from '../store.ts';
import { button, link, put, toTop, type App, type Screen } from '../ui.ts';
import { RESULT } from './play.ts';

const W = 300;
const H = 76;

/** Your winning chance after each of your moves, with a button on every key moment. */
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

export class ReviewScreen implements Screen {
  readonly tab = 'progress';
  readonly title = 'Review';
  private app: App;
  private game: FinishedGame;
  private board: Board | null = null;
  private at = 0;
  private looking: number | null = null;
  private trial: Exercise | null = null;

  constructor(app: App, game: FinishedGame) {
    this.app = app;
    this.game = game;
    if (!game.key.length) this.looking = game.moves.length;
  }

  close(): void {
    this.board?.close();
  }

  act(action: string, value: string): void {
    if (action === 'moment') this.show(Number(value));
    if (action === 'next') this.show(this.at + 1);
    if (action === 'look') {
      this.looking = Number(value);
      this.trial = null;
    }
    if (action === 'try') this.trial = new Exercise(mistakeTask(this.app.engine, this.game.key[this.at]), () => this.app.redraw());
    if (action === 'show') this.trial?.show();
    this.app.redraw();
    if (action !== 'show') toTop();
  }

  private show(index: number): void {
    this.at = index;
    this.looking = null;
    this.trial = null;
  }

  draw(root: HTMLElement): void {
    const { game, at, looking } = this;
    if (!this.board) {
      const share = game.judged ? `${game.good} of ${game.judged} good moves` : '';
      root.innerHTML = `<div class="stage review"><div class="boardbox"></div><aside aria-label="Review">
        <div class="against"><h1>${RESULT[game.result]}</h1><p>${share}</p></div><div class="graph"></div><nav class="steps" aria-label="Key moments"></nav>
        <section class="card coach" aria-live="polite"></section><div class="movebox" aria-label="Moves"></div><div class="actions"></div></aside></div>`;
      this.board = new Board(root.querySelector<HTMLElement>('.boardbox')!, { onMove: uci => void this.trial?.answer(uci) });
    }
    const on = looking === null ? at : -1;
    put(root, '.graph', chanceLine(game, on));
    put(
      root,
      '.steps',
      game.key.map((n, i) => `<button data-act="moment" data-value="${i}" ${on === i ? 'aria-current="true"' : ''} aria-label="Moment ${i + 1}">${i + 1}${mark(n.advice.grade)}</button>`).join('')
    );
    put(root, '.coach', this.card());
    const list = tracker(game.moves, ply => this.gradeAt(ply), looking ?? game.key[at].ply + 1);
    if (put(root, '.movebox', list)) followMoves(root.querySelector('.movebox')!);
    put(root, '.actions', this.actions());
    this.board.set(this.view());
  }

  private gradeAt(ply: number) {
    return this.game.key.find(n => n.ply === ply && !n.undone)?.advice.grade;
  }

  private view(): BoardState {
    const { game, looking, trial } = this;
    if (trial) return trial.board();
    if (looking !== null) {
      const chess = new Chess();
      for (const uci of game.moves.slice(0, looking)) playUci(chess, uci);
      return { fen: chess.fen(), side: game.me, last: game.moves[looking - 1] };
    }
    const { fen, move, advice } = game.key[this.at];
    if (!isSlip(advice.grade)) return { fen, side: game.me, arrows: [{ move, color: 'green' }] };
    return {
      fen,
      side: game.me,
      arrows: [{ move, color: 'red' }, ...(advice.betterMove ? [{ move: advice.betterMove, color: 'green' as const }] : [])]
    };
  }

  private card(): string {
    const { game, looking, trial } = this;
    if (trial) return `<div class="panel">${trial.panel()}</div>`;
    if (looking !== null) {
      if (!looking) return headline('No moves', icon('eye'));
      const chess = new Chess();
      for (const uci of game.moves.slice(0, looking)) playUci(chess, uci);
      const move = chess.history({ verbose: true }).at(-1)!;
      return headline(`Move ${Math.ceil(looking / 2)}`, icon('eye'), 'plain', `${move.color === game.me ? 'You' : 'They'} played ${say(move)}`);
    }
    const note = game.key[this.at];
    return adviceCard(note.advice, true, `Move ${Math.floor(note.ply / 2) + 1}: ${this.played(note)}`);
  }

  private played(note: Note): string {
    return `${say(moveFrom(note.fen, note.move))}${note.undone ? ', taken back' : ''}`;
  }

  private actions(): string {
    const { game, at, looking, trial } = this;
    const more = at + 1 < game.key.length;
    if (looking !== null && game.key.length) return button('moment', 'Back to key moments', 'main', { value: String(at) });
    if (looking !== null) return link('new', 'New game', 'main', 'play');
    const next = more ? button('next', 'Next moment', 'main', { icon: 'forward' }) : link('new', 'New game', 'main', 'play');
    if (trial) return trial.done ? next : trial.state === 'asking' ? button('show', 'Show me', 'plain', { icon: 'eye' }) : '';
    const { advice } = game.key[at];
    const retry = isSlip(advice.grade) && advice.betterMove && this.app.engineState === 'ready';
    return next + (retry ? button('try', 'Try it again', 'plain', { icon: 'again' }) : '') + (more ? '' : link('', 'Home', 'plain', 'home'));
  }
}

export const openReview = (app: App, id: string): Screen | null => {
  const game = store.games().find(g => g.id === id);
  return game ? new ReviewScreen(app, game) : null;
};
