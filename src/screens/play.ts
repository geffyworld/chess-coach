/* A coached game. */
import { Chess } from 'chess.js';
import { material, playUci, say } from '../board-facts.ts';
import { Board, type Arrow, type BoardState } from '../board.ts';
import { adviceCard, followMoves, headline, mark, tracker } from '../coach-card.ts';
import { Game } from '../game.ts';
import { HABITS } from '../habits.ts';
import { habitIcon, icon } from '../icons.ts';
import { LEVELS } from '../opponent.ts';
import { store, type SavedGame } from '../store.ts';
import { button, link, put, type App, type Screen } from '../ui.ts';

export class PlayScreen implements Screen {
  readonly tab = 'play';
  readonly title = 'Game';
  private app: App;
  private game: Game;
  private board: Board | null = null;
  /** How many moves the board shows, when looking back. */
  private looking: number | null = null;
  private ending = false;
  private asked = false;

  constructor(app: App, saved: SavedGame) {
    this.app = app;
    this.game = new Game(app.engine, saved, () => app.redraw(), () => {
      app.engineState = 'broken';
      app.redraw();
    });
    this.game.start();
  }

  close(): void {
    this.game.stop();
    this.board?.close();
  }

  act(action: string, value: string): void {
    const { game } = this;
    const count = game.saved.moves.length;
    if (action === 'look') this.looking = Number(value) === count ? null : Number(value);
    else if (action === 'now') this.looking = null;
    else if (action === 'ending') this.ending = true;
    else if (action === 'stay') this.ending = false;
    else if (action === 'end') {
      if (game.saved.notes.length) game.end();
      else {
        store.saveGame(null);
        return this.app.go('new');
      }
    } else if (action === 'reload') location.reload();
    else {
      this.looking = null;
      if (action === 'back') game.takeBack();
      else if (action === 'keep') game.keepGoing();
      else if (action === 'reveal') game.reveal();
      else if (action === 'hint') {
        this.asked = true;
        game.askForHint();
      }
    }
    this.app.redraw();
  }

  draw(root: HTMLElement): void {
    if (!this.board) {
      root.innerHTML = `<div class="stage game"><div class="boardbox"></div><aside aria-label="Coach">
        <section class="card coach" aria-live="polite"></section><div class="against"></div><div class="movebox" aria-label="Moves"></div><div class="actions"></div></aside></div>`;
      this.board = new Board(root.querySelector<HTMLElement>('.boardbox')!, {
        onMove: uci => {
          this.asked = false;
          this.game.play(uci);
        }
      });
    }
    const { game } = this;
    if (game.phase !== 'mine') this.asked = false;
    if (game.phase === 'over') this.ending = false;
    const { moves, mode, level, me } = game.saved;
    const own = mode === 'own' && game.phase !== 'over';
    put(root, '.coach', this.coach());
    const points = material(this.position(), me);
    put(
      root,
      '.against',
      `<h2>${LEVELS[level].name}</h2><p>${points === 0 ? 'Even' : `${points > 0 ? 'Up' : 'Down'} ${Math.abs(points)}`}</p>${game.phase === 'over' || this.ending ? '' : button('ending', 'End game', 'plain', { icon: 'flag' })}`
    );
    const list = tracker(moves, ply => (own ? undefined : game.noteAt(ply)?.advice.grade), this.looking ?? moves.length);
    if (put(root, '.movebox', list)) followMoves(root.querySelector('.movebox')!);
    put(root, '.actions', this.actions());
    this.board.set(this.view());
  }

  private position(): Chess {
    if (this.looking === null) return this.game.chess;
    const chess = new Chess();
    for (const uci of this.game.saved.moves.slice(0, this.looking)) playUci(chess, uci);
    return chess;
  }

  private view(): BoardState {
    const { game, looking } = this;
    const { me, moves, mode } = game.saved;
    const base = { fen: this.position().fen(), side: me, last: moves[(looking ?? moves.length) - 1] };
    if (looking !== null) {
      const reply = mode === 'own' ? null : game.noteAt(looking - 1)?.advice.reply;
      return { ...base, arrows: reply ? [{ move: reply, color: 'red' }] : [] };
    }
    const arrows: Arrow[] = [];
    if (game.phase === 'paused' && game.advice) {
      if (game.revealed) {
        // The better move belongs to the position before the slip.
        const before = new Chess();
        for (const uci of moves.slice(0, -1)) playUci(before, uci);
        return { fen: before.fen(), side: me, last: moves.at(-2), arrows: game.advice.betterMove ? [{ move: game.advice.betterMove, color: 'green' }] : [] };
      }
      if (game.advice.reply) arrows.push({ move: game.advice.reply, color: 'red' });
    }
    if (game.phase === 'mine' && game.hint) {
      if (game.hint.threat && game.hint.threatMove) arrows.push({ move: game.hint.threatMove, color: 'red' });
      if (game.revealed) arrows.push({ move: game.hint.move, color: 'green' });
    }
    return { ...base, arrows, open: game.phase === 'mine' && this.app.engineState === 'ready' && !this.ending };
  }

  private coach(): string {
    const { game, looking } = this;
    if (this.app.engineState === 'broken')
      return `${headline('The coach has stopped', icon('cross'), 'bad')}<p>Stockfish did not load. Check your connection, then reload. Your game is saved.</p>`;
    if (this.app.engineState === 'loading') return `${headline('Getting ready', icon('sun'))}<p class="thinking">Loading Stockfish</p>`;
    if (this.ending) return `${headline('End this game?', icon('flag'))}<p>You can go over your key moments right away.</p>`;
    if (looking !== null) {
      const note = game.saved.mode === 'own' && game.phase !== 'over' ? undefined : game.noteAt(looking - 1);
      if (note) return adviceCard(note.advice, true);
      const move = this.position().history({ verbose: true }).at(-1)!;
      return headline(`Move ${Math.ceil(looking / 2)}`, icon('eye'), 'plain', `${move.color === game.saved.me ? 'You' : 'They'} played ${say(move)}`);
    }
    switch (game.phase) {
      case 'judging':
        return `${headline('You moved', icon('eye'))}<p class="thinking">Checking your move</p>`;
      case 'paused':
        return adviceCard(game.advice!, game.revealed);
      case 'theirs':
        return game.advice ? adviceCard(game.advice, true) : `${headline('Their move', icon('eye'))}<p class="thinking">${LEVELS[game.saved.level].name} is thinking</p>`;
      case 'over':
        return this.over();
      case 'mine':
        return this.yourMove();
    }
  }

  private yourMove(): string {
    const { game } = this;
    const { hint, advice } = game;
    const last = advice ? `<p class="recap">${mark(advice.grade)}<span>${advice.why}</span></p>` : '';
    const theirs = game.chess.history({ verbose: true }).at(-1);
    const under = game.chess.isCheck() ? 'You are in check' : theirs ? `They played ${say(theirs)}` : 'You start';
    if (hint) {
      const habit = hint.threat && hint.habit !== 'forcing' ? 'threat' : hint.habit;
      const title = habit ? (hint.threat && habit === 'threat' ? 'Deal with the threat' : HABITS[habit].ask) : 'Improve your laziest piece';
      return `${headline(title, habitIcon(habit), hint.threat ? 'bad' : 'plain', under)}
        ${hint.threat ? `<p>${hint.threat}</p>` : ''}${game.revealed ? `<p class="better"><b>Try:</b> ${hint.moveText}.</p>` : ''}${last}`;
    }
    if (game.saved.mode === 'guide' || this.asked) return `${headline('Your move', icon('eye'), 'plain', under)}<p class="thinking">Looking at the position</p>${last}`;
    return `${headline('Threat? Forcing? Safe?', icon('eye'), 'plain', under)}${last}`;
  }

  private over(): string {
    const { chess, finished } = this.game;
    const { result } = finished!;
    const why = chess.isCheckmate()
      ? 'The game ended in checkmate.'
      : result === 'stopped'
        ? 'You ended the game early.'
        : chess.isStalemate()
          ? 'The player to move had no legal move and was not in check. That is stalemate.'
          : chess.isInsufficientMaterial()
            ? 'Neither side has enough pieces left to give checkmate.'
            : chess.isThreefoldRepetition()
              ? 'The same position came up three times.'
              : 'Fifty moves passed without a capture or a pawn move.';
    return `${headline(RESULT[result], icon(result === 'win' ? 'star' : 'flag'), result === 'win' ? 'good' : 'plain')}<p>${why}</p>`;
  }

  private actions(): string {
    const { game } = this;
    if (this.app.engineState === 'broken') return button('reload', 'Reload', 'main', { icon: 'again' });
    if (this.app.engineState === 'loading') return '';
    if (this.ending) return button('end', game.saved.notes.length ? 'End and review' : 'End game', 'main', { icon: 'flag' }) + button('stay', 'Keep playing');
    if (this.looking !== null) return button('now', 'Back to the game', 'main', { icon: 'forward' });
    if (game.phase === 'over') {
      const { key, id } = game.finished!;
      return (key.length ? link(`review/${encodeURIComponent(id)}`, 'See your key moments', 'main', 'eye') : '') + link('new', 'New game', key.length ? 'plain' : 'main', 'play');
    }
    if (game.phase === 'paused')
      return button('back', 'Take back', 'main', { icon: 'undo' }) + (game.revealed ? '' : button('reveal', 'Better move', 'plain', { icon: 'eye' })) + button('keep', 'Go on', 'plain', { icon: 'forward' });
    if (game.phase !== 'mine') return '';
    const help = game.hint
      ? game.revealed
        ? ''
        : button('reveal', 'Show me a move', 'main', { icon: 'eye' })
      : game.saved.mode === 'think' && !this.asked
        ? button('hint', 'Give me a hint', 'main', { icon: 'eye' })
        : '';
    return help + (game.canTakeBack() ? button('back', 'Take back', 'plain', { icon: 'undo' }) : '');
  }
}

export const RESULT = { win: 'You won!', loss: 'They won this one', draw: "It's a draw", stopped: 'Game ended' };
