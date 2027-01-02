/* A coached game. */
import { Chess } from 'chess.js';
import { NAME, material, moveFrom, other, playUci, wayOut } from '../board-facts.ts';
import { Board, type Arrow, type BoardState } from '../board.ts';
import { QUESTIONS, SHEET, adviceCard, followMoves, headline, mark, played, setUpSheet, short, showSheet, strip, percent, tone, track, tracker } from '../coach-card.ts';
import { GRADE_NAME, isSlip } from '../coach.ts';
import { Game } from '../game.ts';
import { HABITS } from '../habits.ts';
import { face } from '../faces.ts';
import { habitIcon, icon } from '../icons.ts';
import { LEVELS } from '../opponent.ts';
import { focus, offer, type Offer } from '../plan.ts';
import { gaveAway, store, type SavedGame } from '../store.ts';
import { button, link, plural, put, tell, topRow, type App, type Screen } from '../ui.ts';

/** Quick verdicts arrive before this, and the old words stay until then. */
const PATIENCE = 250;

/** Playing on from a key moment: where you came from, and how to start over. */
interface From {
  review: string;
  again: string;
}

export class PlayScreen implements Screen {
  readonly tab: Screen['tab'];
  readonly title: string;
  private from: From | null;
  private app: App;
  private game: Game;
  private board: Board | null = null;
  /** How many moves the board shows, when looking back. */
  private looking: number | null = null;
  private ending = false;
  /** The list of all moves is open. Only a phone needs it. */
  private listing = false;
  private asked = false;
  /** The coach has been checking for long enough to say so. */
  private slow = false;
  private offer: Offer | null = null;
  private offered = false;

  constructor(app: App, saved: SavedGame, from: From | null = null) {
    this.from = from;
    this.tab = from ? 'progress' : 'play';
    this.title = from ? 'Play on' : 'Game';
    this.app = app;
    this.game = new Game(
      app.engine,
      saved,
      () => app.redraw(),
      () => {
        app.engineState = 'broken';
        app.redraw();
      },
      () => !this.board?.busy && this.looking === null && !this.ending
    );
    this.game.start();
  }

  close(): void {
    this.game.stop();
    this.board?.close();
  }

  act(action: string, value: string): void {
    const { game } = this;
    const count = game.saved.moves.length;
    const step = (to: number) => (this.looking = to >= count ? null : Math.max(to, 1));
    if (action === 'look') {
      step(Number(value));
      this.listing = false;
    } else if (action === 'earlier') step((this.looking ?? count) - 1);
    else if (action === 'later') step((this.looking ?? count) + 1);
    else if (action === 'list') this.listing = true;
    else if (action === 'close-list') this.listing = false;
    else if (action === 'now') this.looking = null;
    else if (action === 'ending') this.ending = true;
    else if (action === 'stay') this.ending = false;
    else if (action === 'end') return this.end();
    else if (action === 'afresh') return this.app.go(this.from!.again);
    else if (action === 'reload') location.reload();
    else if (action === 'nothing') game.reply('none');
    else if (action === 'accept' || action === 'decline') {
      const { offer } = this;
      if (!offer) return;
      store.saveOffer(offer.kind);
      if (offer.mode) store.saveOffer('mode');
      if (action === 'accept') store.saveSettings({ ...store.settings(), ...(offer.mode && { mode: offer.mode }), ...(offer.level !== undefined && { level: offer.level }) });
      this.offer = null;
      if (action === 'accept') return this.app.go(offer.path ?? 'new');
    } else {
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

  private end(): void {
    const { game } = this;
    if (!game.saved.notes.length) {
      store.saveGame(null);
      return this.app.go('new');
    }
    this.ending = false;
    this.looking = null;
    game.end();
    if (game.finished!.key.length) this.app.go(`review/${encodeURIComponent(game.finished!.id)}`);
  }

  draw(root: HTMLElement): void {
    const { game } = this;
    const { moves, mode, level, me } = game.saved;
    if (!this.board) {
      root.innerHTML = `<div class="stage game"><div class="boardbox"></div><aside aria-label="Coach">
        <div class="against"></div><section class="card coach yours" aria-live="polite"></section><section class="card coach now" aria-live="polite"></section><div class="movebox" aria-label="Moves"></div><div class="actions"></div></aside></div>${SHEET}`;
      setUpSheet(root, () => (this.listing = false));
      this.board = new Board(root.querySelector<HTMLElement>('.boardbox')!, {
        onMove: uci => {
          this.asked = false;
          this.slow = false;
          setTimeout(() => {
            this.slow = true;
            if (this.game.phase === 'judging') this.app.redraw();
          }, PATIENCE);
          this.game.play(uci);
        },
        onTap: square => {
          if (this.looking === null && !this.ending) this.game.reply(square);
        }
      });
    }
    if (game.phase !== 'mine') this.asked = false;
    if (game.phase === 'over' && !this.offered) {
      // Their last move may have ended the game while the question was open.
      this.ending = false;
      this.offered = true;
      if (!this.from && game.finished!.result !== 'stopped') this.offer = offer();
    }
    const own = mode === 'own' && game.phase !== 'over';
    // While a piece hangs after a mistake, the count would mislead.
    const points = game.phase === 'over' || game.phase === 'paused' || game.phase === 'judging' ? null : material(this.position(), me);
    const count = points === null || points === 0 ? '' : `${Math.abs(points)} ${points > 0 ? 'ahead' : 'behind'}`;
    const { from } = this;
    const leave = game.phase === 'over' || this.ending ? '' : from ? link(from.review, 'Stop') : button('ending', 'End game');
    put(root, '.against', topRow(from?.review ?? '', `${from ? '' : face(level)}<h1 tabindex="-1">${from ? 'Play on' : LEVELS[level].who}</h1><p>${count}</p>${leave}`));
    if (game.phase !== 'judging' || this.slow || this.looking !== null) {
      const [yours, now] = [this.yours(), this.now()];
      root.querySelector('aside')!.classList.toggle('pair', !!yours && (!!now || matchMedia('(max-width: 699px)').matches));
      root.querySelector('aside')!.classList.toggle('waiting', game.phase === 'theirs');
      tell(root, '.yours', yours);
      tell(root, '.now', now);
      root.querySelector('.now')!.classList.toggle('won', game.finished?.result === 'win' && this.looking === null);
    }
    put(root, '.actions', this.actions());
    const on = this.looking ?? moves.length;
    const list = tracker(moves, ply => (own ? undefined : game.noteAt(ply)?.advice.grade), on, game.saved.start);
    const changed = put(root, '.movebox', strip(list, on, moves.length));
    followMoves(root.querySelector('.movebox')!, changed);
    showSheet(root, this.listing, list);
    this.board.set(this.view());
  }

  private position(): Chess {
    if (this.looking === null) return this.game.chess;
    const chess = new Chess(this.game.saved.start);
    for (const uci of this.game.saved.moves.slice(0, this.looking)) playUci(chess, uci);
    return chess;
  }

  private view(): BoardState {
    const { game, looking } = this;
    const { me, moves, mode } = game.saved;
    const base = { fen: this.position().fen(), side: me, last: moves[(looking ?? moves.length) - 1] };
    if (looking !== null) {
      const reply = mode === 'own' ? null : game.noteAt(looking - 1)?.advice.reply;
      return { ...base, hunt: this.mateThen(looking) ? this.hunt(base.fen) : undefined, arrows: reply ? [{ move: reply, color: 'red' }] : [] };
    }
    const arrows: Arrow[] = [];
    let rings: BoardState['rings'] = [];
    if (game.phase === 'paused' && game.advice) {
      if (game.revealed) {
        // The better move belongs to the position before the slip.
        const before = new Chess(game.saved.start);
        for (const uci of moves.slice(0, -1)) playUci(before, uci);
        return { fen: before.fen(), side: me, last: moves.at(-2), arrows: game.advice.betterMove ? [{ move: game.advice.betterMove, color: 'green' }] : [] };
      }
      if (game.advice.reply) arrows.push({ move: game.advice.reply, color: 'red' });
    }
    if (game.phase === 'mine') {
      // With checkmate on the board, nothing they want matters.
      if (game.hint?.threatMove && game.hint.threat && game.mateIn !== 1) arrows.push({ move: game.hint.threatMove, color: 'red' });
      // Nothing to fear yet, so it is not red.
      if (game.hint?.planMove && !game.mateIn) arrows.push({ move: game.hint.planMove, color: 'amber' });
      if (game.question?.chosen && game.threat) arrows.push({ move: game.threat.move, color: 'red' });
      if (game.revealed && game.hint) arrows.push({ move: game.hint.move, color: 'green' });
      else if (game.hint && game.mateIn) {
        const squares = game.mateIn === 1 ? [game.hint.move.slice(0, 2)] : game.hint.clueSquares;
        if (mode === 'think') rings = squares.map(square => ({ square, color: 'blue' }));
      } else if (game.hint) rings = (mode === 'think' && game.hint.clueSquares.length ? game.hint.clueSquares : game.hint.squares).map(square => ({ square, color: 'blue' }));
    }
    const hunt = game.phase === 'mine' && game.mateIn ? this.hunt(base.fen) : undefined;
    return { ...base, arrows, rings, hunt, open: game.phase === 'mine' && !game.asking && this.app.engineState === 'ready' && !this.ending };
  }

  /** Their king and where it can go. */
  private hunt(fen: string): NonNullable<BoardState['hunt']> {
    return { king: new Chess(fen).findPiece({ type: 'k', color: other(this.game.saved.me) })[0], out: wayOut(fen) };
  }

  /** How far away checkmate was at an earlier point, if the helper spoke up there. */
  private mateThen(looking: number): number | undefined {
    return store.settings().mates ? this.game.saved.mates?.[looking] : undefined;
  }

  /** What the coach says about your last move. It stays until you move again, whatever they answer. */
  private yours(): string {
    const { game, looking } = this;
    if (this.app.engineState !== 'ready' || this.ending) return '';
    if (looking !== null) {
      const note = game.saved.mode === 'own' && game.phase !== 'over' ? undefined : game.noteAt(looking - 1);
      if (note) return adviceCard(note.advice, true);
      const move = this.position().history({ verbose: true }).at(-1)!;
      return headline(`Move ${Math.ceil(looking / 2)}`, icon('eye'), 'plain', played(move.color === game.saved.me ? 'You' : 'They', move)) + this.mateBack(looking);
    }
    if (game.phase === 'judging') return `${headline('You moved', icon('eye'))}<p class="thinking">Checking your move</p>`;
    if (!game.advice || game.phase === 'over') return '';
    if (game.phase === 'paused') return adviceCard(game.advice, game.revealed);
    const move = game.chess.history({ verbose: true }).at(game.phase === 'mine' ? -2 : -1)!;
    const after = game.answer === 'took it' ? ' They found it.' : game.answer === 'missed it' ? ' They missed it.' : '';
    return adviceCard(game.advice, true, `${GRADE_NAME[game.advice.grade]}: ${short(move)}`, after);
  }

  /** What is going on now: their answer, and what to look for. Empty while your own move needs all the room. */
  private now(): string {
    const { game } = this;
    if (this.app.engineState === 'broken')
      return `${headline('The coach has stopped', icon('cross'), 'bad')}<p>Stockfish did not load. Check your connection, then reload. Your game is saved.</p>`;
    if (this.app.engineState === 'loading') return `${headline('Getting ready', icon('sun'))}<p class="thinking">Loading Stockfish</p>`;
    if (this.ending) return `${headline('End this game?', icon('flag'))}<p>${game.saved.notes.length ? 'You can go over your key moments right away.' : 'Nothing is lost. You have not moved yet.'}</p>`;
    if (this.looking !== null) return '';
    switch (game.phase) {
      case 'judging':
      case 'paused':
        return '';
      case 'theirs':
        return `${headline('Their move', icon('eye'))}<p class="thinking">${LEVELS[game.saved.level].who} is thinking</p>`;
      case 'over':
        return this.over();
      case 'mine':
        return this.yourMove() + this.lastMove() + this.stopHere();
    }
  }

  /** Your last move in one line, for a phone, where one card shows at a time. It opens the whole card. */
  private lastMove(): string {
    const { advice, saved } = this.game;
    if (!advice) return '';
    const fell = advice.before - advice.after >= 3;
    return `<button class="verdict ${fell ? tone(advice.grade) : ''}" data-act="look" data-value="${saved.moves.length - 1}"><span class="glance">${mark(advice.grade)}<span>Your move: ${GRADE_NAME[advice.grade].toLowerCase()}</span>${percent(advice)}${icon('next')}${track(advice)}</span></button>`;
  }

  /** A good moment to stop, said once. */
  private stopHere(): string {
    const { game } = this;
    if (!game.pause || game.asking) return '';
    const text = game.pause === 'enough' ? "That's today's play done." : 'This one is gone. The lesson is in the key moments.';
    return `<div class="offer"><p>${text}</p><div class="row">${button('end', 'Stop and review')}</div></div>`;
  }

  private yourMove(): string {
    const { game } = this;
    const { hint, question } = game;
    const { moves, mode } = game.saved;
    const theirs = game.chess.history({ verbose: true }).at(-1);
    const under = theirs ? played('They', theirs) : 'You start';
    const habit = moves.length < 2 ? focus()?.habit : undefined;
    const last = habit ? `<p class="recap">${icon('star')}<span>Remember: <b>${HABITS[habit].line}</b></span></p>` : '';
    // A hint asked for after the question takes its place.
    if (question && (game.asking || !hint)) {
      if (game.asking) return `${headline('What does their last move want?', icon('eye'), 'plain', under)}<p>Tap the piece they are after.</p>`;
      const right = question.chosen === (question.square ?? 'none');
      return `${headline(right ? 'Yes' : 'Look again', icon(right ? 'check' : 'alert'), right ? 'good' : 'weak', under)}<p>${game.threat ? `${game.threat.text} Now deal with it.` : 'No real threat this time. Your plan comes first.'}</p>`;
    }
    if (game.mateIn) return this.mate(game.mateIn, under);
    if (hint)
      return `${headline(hint.title, habitIcon(hint.threat ? 'threat' : hint.habit), hint.threat ? 'bad' : 'plain', under)}
        ${hint.threat ? `<p>${hint.threat}</p>` : ''}${hint.plan ? `<p class="plan"><b>Their plan:</b> ${hint.plan}.</p>` : ''}${hint.aim && !game.revealed ? `<p><b>Your plan:</b> ${hint.aim}.</p>` : ''}${mode === 'think' && hint.clue && !hint.aim && !game.revealed ? `<p>${hint.clue}</p>` : ''}${game.revealed ? `<p class="better"><b>Try:</b> ${hint.moveText}.${hint.reason ? ` ${hint.reason}` : ''}</p>` : ''}${last}`;
    if (mode === 'guide' || this.asked) return `${headline('Your move', icon('eye'), 'plain', under)}<p class="thinking">Looking at the position</p>${last}`;
    return `${headline('Your move', icon('play'), 'plain', under)}${QUESTIONS}${last}`;
  }

  /** The same help when you look back at a position. */
  private mateBack(looking: number): string {
    const moves = this.mateThen(looking);
    if (!moves) return '';
    const out = wayOut(this.position().fen()).length;
    return `<p>${moves === 1 ? 'You could give checkmate here.' : 'Checkmate was close here.'} ${out ? `Their king could only go to the purple square${out === 1 ? '' : 's'}.` : 'Their king was trapped, with nowhere to go.'}</p>`;
  }

  /** Checkmate is close: what to look for, and where their king can still go. */
  private mate(moves: number, under: string): string {
    const { chess, hint, revealed, saved } = this.game;
    const out = wayOut(chess.fen()).length;
    const them = out === 1 ? 'the purple square' : 'the purple squares';
    const now = moves === 1;
    const look = now
      ? out
        ? `Checkmate is a check with no way out. Which check closes ${them}?`
        : "Their king is trapped, with nowhere to go. Which check can't they stop?"
      : out
        ? `Their king can go to ${them}. Which check or move shuts it in?`
        : 'Their king is trapped, with nowhere to go. Look at every check.';
    const from = hint?.move.slice(0, 2);
    // A hint you ask for says something new: which piece to look at.
    const clue = saved.mode === 'think' && hint && !revealed ? (now ? `Look at your ${NAME[moveFrom(chess.fen(), hint.move).piece]} on ${from}.` : hint.clue) : null;
    const threat = !now && !clue && hint?.threat ? `<p>${hint.threat}</p>` : '';
    return `${headline(now ? 'You can checkmate now' : 'Checkmate is close', habitIcon('finish'), 'good', under)}${threat}${revealed && hint ? '' : `<p>${clue ?? look}</p>`}${
      revealed && hint ? `<p class="better"><b>Try:</b> ${hint.moveText}.${hint.reason && !now ? ` ${hint.reason}` : ''}</p>` : ''
    }`;
  }

  private over(): string {
    const { chess, finished } = this.game;
    if (this.from) return this.verdict();
    const { result, dropped } = finished!;
    const share = `<p>${dropped ? `Pieces given away: ${dropped}` : 'You gave no pieces away.'}</p>`;
    const ask = this.offer
      ? `<div class="offer"><p>${this.offer.text}</p><div class="row">${button('accept', this.offer.yes)}${button('decline', this.offer.no)}</div></div>`
      : '';
    if (result === 'win') return `${headline('Checkmate. You won.', icon('star'), 'won')}${share}${ask}`;
    if (result === 'loss') return `${headline('They won', icon('flag'))}<p>${isWorth(finished!.key) ? "Let's find the moment it turned." : 'You played well. They found the finish.'}</p>${ask}`;
    const why =
      result === 'stopped'
        ? 'You ended the game early.'
        : chess.isStalemate()
          ? chess.turn() === finished!.me
            ? 'You were not in check, but you had no legal move. That is stalemate, a draw.'
            : 'Their king was not in check, but they had no legal move. That is stalemate, a draw.'
          : chess.isInsufficientMaterial()
            ? 'Neither side has enough pieces left to give checkmate.'
            : chess.isThreefoldRepetition()
              ? 'The same position came up three times.'
              : 'Fifty moves passed without a capture or a pawn move.';
    return `${headline(RESULT[result], icon('flag'))}<p>${why}</p>${ask}`;
  }

  /** One line on how playing on went. */
  private verdict(): string {
    const { chess, finished, saved } = this.game;
    const { result, chances, me } = finished!;
    const slip = saved.notes.find(n => !n.undone && gaveAway(n));
    const lead = material(chess, me);
    if (result === 'win') return `${headline('You finished it', icon('star'), 'won')}<p>Checkmate, from the move you missed.</p>`;
    if (result === 'loss') return `${headline('They turned it round', icon('flag'), 'weak')}<p>Try once more.</p>`;
    if (slip) return `${headline(`It slipped again on move ${slip.fen.split(' ')[5]}`, icon('alert'), 'weak')}<p>${slip.advice.why}</p>`;
    if (result === 'draw') return `${headline("It's a draw", icon('flag'))}<p>Try once more, or carry on with the review.</p>`;
    if (lead > 0) return `${headline('You kept your lead', icon('check'), 'good')}<p>${plural(lead, 'point')} ahead, and nothing given away.</p>`;
    if (chances.at(-1)!.after >= chances[0].after - 10) return `${headline('You held your ground', icon('check'), 'good')}<p>${plural(chances.length, 'move')} without giving anything away.</p>`;
    return `${headline('It got harder', icon('alert'), 'weak')}<p>Nothing was lost for free. Try once more.</p>`;
  }

  private actions(): string {
    const { game } = this;
    if (this.app.engineState === 'broken') return button('reload', 'Reload', 'main', { icon: 'again' });
    if (this.app.engineState === 'loading') return '';
    if (this.ending) return button('stay', 'Keep playing') + button('end', game.saved.notes.length ? 'End and review' : 'End game', 'main');
    if (this.looking !== null) return button('now', 'Back to the game', 'main', { icon: 'forward' });
    if (game.phase === 'over' && this.from) return button('afresh', 'Try again', 'plain', { icon: 'again' }) + link(this.from.review, 'Back to the review', 'main', 'forward');
    if (game.phase === 'over') {
      const { key, id } = game.finished!;
      return link('new', 'New game', key.length ? 'plain' : 'main', 'play') + (key.length ? link(`review/${encodeURIComponent(id)}`, 'Key moments', 'main', 'eye') : '');
    }
    if (game.phase === 'paused')
      return button('keep', 'Go on') + (game.revealed ? '' : button('reveal', 'Better move')) + button('back', 'Take back', 'main', { icon: 'undo' });
    if (game.asking) return button('nothing', 'Nothing', 'plain');
    // The buttons keep their places while it isn't your turn, so that nothing jumps.
    const off = game.phase !== 'mine';
    const back = button('back', 'Take back', 'plain', { icon: 'undo', off: off || !game.canTakeBack() });
    if (game.saved.mode === 'own') return back;
    if (game.saved.mode === 'think' && !game.hint) return back + button('hint', 'Give me a hint', 'plain', { icon: 'eye', off: off || this.asked });
    return back + button('reveal', 'Show a move', 'plain', { icon: 'eye', off: off || !game.hint || game.revealed });
  }
}

const isWorth = (key: { advice: { grade: Parameters<typeof isSlip>[0] } }[]) => key.some(n => isSlip(n.advice.grade));

export const RESULT = { win: 'You won', loss: 'They won', draw: 'Draw', stopped: 'Ended early' };
