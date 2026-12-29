/* Finish the win: a won position to play out against Stockfish at full strength. */
import { Chess } from 'chess.js';
import { moveFrom, playUci, say } from '../board-facts.ts';
import { Board, type BoardState } from '../board.ts';
import { headline, played } from '../coach-card.ts';
import { preferQueen } from '../coach.ts';
import { FINISHES, letOut, stepOf, teachingMove, type Finish } from '../finish.ts';
import { icon } from '../icons.ts';
import { LEVELS, opponentMove } from '../opponent.ts';
import { play, playMove } from '../sound.ts';
import { store } from '../store.ts';
import { button, link, plural, put, tell, topRow, type App, type Screen } from '../ui.ts';

/** Moves that count as having practised it, won or not. */
const TRIED = 12;

const GOAL: Record<Finish['goal'], string> = { mate: 'Give checkmate', promote: 'Turn your pawn into a queen', win: 'Win the game' };

/** With a queen or a rook, checkmate always comes in the same three steps. Two rooks need only their one line. */
const STEPS = ['Trap him', 'Walk your king up', 'Finish'];
const hasSteps = (finish: Finish) => finish.id === 'queen' || finish.id === 'rook';

export class FinishScreen implements Screen {
  readonly tab = 'drills';
  readonly title: string;
  private app: App;
  private finish: Finish;
  private chess: Chess;
  private moves: string[] = [];
  private board: Board | null = null;
  private state: 'mine' | 'theirs' | 'won' | 'drawn' | 'late' = 'mine';
  private warning = '';
  /** Your last move gave their king room again. */
  private loose = false;
  private help: { uci: string; reason: string | null } | null = null;
  private helping = false;
  private step = 0;
  private turnId = 0;

  constructor(app: App, finish: Finish) {
    this.app = app;
    this.finish = finish;
    this.title = finish.name;
    this.chess = new Chess(finish.fen);
    // Carry on where you left. If they were still thinking, it is your move again.
    try {
      const saved = store.finishing(finish.id);
      for (const uci of saved.slice(0, saved.length - (saved.length % 2))) {
        playUci(this.chess, uci);
        this.moves.push(uci);
      }
    } catch {
      this.chess = new Chess(finish.fen);
      this.moves = [];
    }
  }

  close(): void {
    this.turnId++;
    this.board?.close();
  }

  private get used(): number {
    return Math.ceil(this.moves.length / 2);
  }

  act(action: string): void {
    if (action === 'restart') {
      this.turnId++;
      this.chess = new Chess(this.finish.fen);
      this.moves = [];
      this.state = 'mine';
    }
    if (action === 'back' && (this.state === 'mine' || this.state === 'drawn') && this.moves.length) {
      this.turnId++;
      play('back');
      do {
        this.chess.undo();
        this.moves.pop();
      } while (this.chess.turn() !== 'w');
      this.state = 'mine';
    }
    if (action === 'reload') return location.reload();
    if (action === 'help') return void this.suggest();
    this.warning = '';
    this.loose = false;
    this.help = null;
    this.app.redraw();
  }

  private async suggest(): Promise<void> {
    const id = this.turnId;
    this.helping = true;
    this.app.redraw();
    const best = await this.lesson();
    this.helping = false;
    if (id === this.turnId && this.state === 'mine') this.help = best;
    this.app.redraw();
  }

  /** A move that follows the method, not just the fastest one. */
  private async lesson(): Promise<{ uci: string; reason: string | null } | null> {
    // You may move or take back before the answer comes, and it belongs to the position you asked about.
    const asked = new Chess(this.chess.fen());
    const { engine } = this.app;
    const { goal } = this.finish;
    try {
      const lines = await engine.search(asked.fen(), goal === 'win' ? { depth: 18, movetime: 700 } : { depth: 18, movetime: 1500, lines: 8 });
      const queens = goal === 'mate' ? lines : await preferQueen(engine, asked.fen(), lines);
      if (!queens.length) return null;
      return goal === 'win' ? { uci: queens[0].pv[0], reason: null } : teachingMove(this.finish, asked, queens);
    } catch {
      this.app.engineState = 'broken';
      return null;
    }
  }

  private async best(): Promise<string | null> {
    try {
      return (await this.app.engine.search(this.chess.fen(), { depth: 18, movetime: 700 }))[0]?.pv[0] ?? null;
    } catch {
      this.app.engineState = 'broken';
      return null;
    }
  }

  /** Full-strength Stockfish, or a weaker opponent in the games that start from move one. */
  private async reply(): Promise<string | null> {
    const { level } = this.finish;
    if (level === null) return this.best();
    try {
      return await opponentMove(this.app.engine, this.chess.fen(), LEVELS[level], { last: this.moves.at(-2) });
    } catch {
      this.app.engineState = 'broken';
      return null;
    }
  }

  private push(uci: string): void {
    const move = playUci(this.chess, uci);
    playMove(move, this.chess, { theirs: move.color === 'b' });
    this.moves.push(uci);
  }

  private async mine(uci: string): Promise<void> {
    if (this.state !== 'mine') return;
    const id = ++this.turnId;
    this.warning = '';
    const shown = this.help?.uci === uci;
    this.help = null;
    const ahead = new Chess(this.chess.fen());
    playUci(ahead, uci);
    if (ahead.isStalemate()) {
      this.warning = 'Careful, that would be stalemate. They would have no legal move, and the game would be a draw.';
      play('slip');
      return this.app.redraw();
    }
    // The coach never scolds you for its own move.
    this.loose = !shown && hasSteps(this.finish) && letOut(this.chess, ahead);
    this.push(uci);
    if (this.used === TRIED) store.didFinish(this.finish.id);
    if (this.over()) return;
    this.state = 'theirs';
    this.app.redraw();
    const [reply] = await Promise.all([this.reply(), new Promise(resolve => setTimeout(resolve, 450))]);
    if (id !== this.turnId || !reply) return this.app.redraw();
    this.push(reply);
    this.state = 'mine';
    if (!this.over()) this.app.redraw();
  }

  /** True if the last move ended it. */
  private over(): boolean {
    const { chess, finish } = this;
    const queen = finish.goal === 'promote' && chess.turn() === 'w' && chess.board().flat().some(p => p?.color === 'w' && p.type === 'q');
    if (chess.isCheckmate() ? chess.turn() === 'b' : queen) {
      this.state = 'won';
      store.addFinish(finish.id, this.used);
      play('win');
    } else if (chess.isGameOver()) {
      this.state = 'drawn';
      play(chess.isCheckmate() ? 'loss' : 'draw');
    } else if (this.used >= finish.limit && chess.turn() === 'w') {
      this.state = 'late';
      play('draw');
    }
    else return false;
    store.didFinish(finish.id);
    this.app.redraw();
    return true;
  }

  private keep(): void {
    store.saveFinishing(this.finish.id, this.state === 'mine' || this.state === 'theirs' ? this.moves : []);
  }

  draw(root: HTMLElement): void {
    if (!this.board) {
      root.innerHTML = `<div class="stage work"><div class="boardbox"></div><aside><div class="against">${topRow('drills', `<h1 tabindex="-1">${this.title}</h1><p class="count"></p>`)}</div>
        <section class="card panel coach" aria-live="polite"></section><div class="actions"></div></aside></div>`;
      this.board = new Board(root.querySelector<HTMLElement>('.boardbox')!, { onMove: uci => void this.mine(uci) });
    }
    this.keep();
    put(root, '.count', `${Math.min(this.used + (this.state === 'mine' ? 1 : 0), this.finish.limit)} of ${this.finish.limit} moves`);
    tell(root, '.panel', this.panel());
    put(root, '.actions', this.actions());
    const view: BoardState = {
      fen: this.chess.fen(),
      side: 'w',
      last: this.moves.at(-1),
      open: this.state === 'mine' && this.app.engineState === 'ready',
      arrows: this.help ? [{ move: this.help.uci, color: 'green' }] : []
    };
    this.board.set(view);
  }

  private panel(): string {
    const { finish, state } = this;
    if (this.app.engineState === 'broken') return `${headline('The coach has stopped', icon('cross'), 'bad')}<p>Stockfish did not load. Check your connection, then reload.</p>`;
    if (this.app.engineState === 'loading') return `${headline('Getting ready', icon('sun'))}<p class="thinking">Loading Stockfish</p>`;
    if (state === 'won')
      return `<div class="takeaway"><span class="disc">${icon('check')}</span><p>Done in ${plural(this.used, 'move')}${finish.par && this.used > finish.par ? `. The fastest is ${finish.par}` : ''}</p><h2>${finish.line}</h2></div>`;
    if (state === 'drawn' && this.chess.isCheckmate()) return `${headline('They gave checkmate', icon('flag'), 'weak')}<p>Take back and look at what they were aiming at.</p>`;
    if (state === 'drawn') return `${headline("It's a draw", icon('flag'), 'weak')}<p>${this.chess.isThreefoldRepetition() ? 'The same position came up three times.' : 'The win slipped away.'} Take back and try another way.</p>`;
    if (state === 'late') return `${headline('Out of moves', icon('flag'), 'weak')}<p>You were winning all along. Go again and remember: <b>${finish.line}</b>.</p>`;
    const theirs = this.state === 'mine' ? this.chess.history({ verbose: true }).at(-1) : undefined;
    return `${headline(GOAL[finish.goal], icon('target'), 'plain', theirs ? played('They', theirs) : 'You are White')}${hasSteps(finish) ? this.steps() : `<p class="better">${finish.line}.</p>`}${
      this.warning ? `<p class="result no">${this.warning}</p>` : this.help ? `<p class="better"><b>Try:</b> ${say(moveFrom(this.chess.fen(), this.help.uci))}.${this.help.reason ? ` ${this.help.reason}` : ''}</p>` : this.loose ? '<p class="result no">That let him out. Trap him again.</p>' : ''
    }`;
  }

  /** On their turn the step stays as it was on yours. */
  private steps(): string {
    if (this.state === 'mine') this.step = stepOf(this.finish, this.chess);
    return `<ol class="method">${STEPS.map((name, i) => `<li ${i === this.step ? 'aria-current="step"' : ''}><span>${i + 1}</span>${name}</li>`).join('')}</ol>`;
  }

  private actions(): string {
    const { state } = this;
    if (this.app.engineState === 'broken') return button('reload', 'Reload', 'main', { icon: 'again' });
    const next = FINISHES[FINISHES.indexOf(this.finish) + 1];
    if (state === 'won') return button('restart', 'Play it again', 'plain', { icon: 'again' }) + (next ? link(`finish/${next.id}`, next.name, 'main', 'forward') : link('drills', 'All drills', 'main'));
    if (state === 'late') return button('restart', 'Start again', 'main', { icon: 'again' });
    if (state === 'drawn') return button('restart', 'Start again') + button('back', 'Take back', 'main', { icon: 'undo' });
    const off = state !== 'mine';
    return button('back', 'Take back', 'plain', { icon: 'undo', off: off || !this.moves.length }) + button('help', 'Show a move', 'plain', { icon: 'eye', off: off || this.helping || !!this.help });
  }
}
