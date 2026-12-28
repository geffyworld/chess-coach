import '@fontsource-variable/nunito';
import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import './style.css';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Dests, Key } from '@lichess-org/chessground/types';
import { Chess, type PieceSymbol } from 'chess.js';
import { NAME, material, moveFrom, say } from './board-facts.ts';
import { GRADE_NAME, type Advice } from './coach.ts';
import { browserEngine } from './engine.ts';
import { Game } from './game.ts';
import { HABITS, type HabitId } from './habits.ts';
import { habitIcon, icon } from './icons.ts';
import { LEVELS } from './opponent.ts';
import { store, type Mode, type Moment } from './store.ts';

const MODES: Record<Mode, { name: string; about: string }> = {
  guide: { name: 'Guide me', about: 'A nudge before each move, and a tip after it.' },
  think: { name: 'Think first', about: 'You choose, then the coach tells you how it went.' },
  own: { name: 'On my own', about: 'No help until the game ends.' }
};
const MODE_ORDER: Mode[] = ['guide', 'think', 'own'];

const app = document.querySelector<HTMLDivElement>('#app')!;
let settings = store.settings();
let game: Game | null = null;
let board: Api | null = null;
let viewing: Moment | null = null;
let promotion: { from: string; to: string } | null = null;
let broken = false;

const engine = browserEngine(() => fail());
let loaded = false;
void engine.ready().then(() => {
  loaded = true;
  draw();
});

function fail(): void {
  broken = true;
  draw();
}

const cap = (text: string) => text[0].toUpperCase() + text.slice(1);
const button = (action: string, label: string, kind = '', value = '') =>
  `<button class="btn ${kind}" data-act="${action}" ${value && `data-value="${value}"`}>${label}</button>`;

/* ---------- home ---------- */

function choice(title: string, action: string, items: { value: string; name: string; on: boolean }[], about: string): string {
  return `<fieldset><legend>${title}</legend><div class="choice ${items.length === 4 ? 'four' : ''}">${items
    .map(i => `<button data-act="${action}" data-value="${i.value}" aria-pressed="${i.on}">${i.name}</button>`)
    .join('')}</div>${about ? `<p class="about">${about}</p>` : ''}</fieldset>`;
}

function habitRows(): string {
  const tally = store.tally();
  return (Object.keys(HABITS) as HabitId[])
    .map(id => {
      const { kept = 0, missed = 0 } = tally[id] ?? {};
      const total = kept + missed;
      return `<li class="habit h-${id}">${habitIcon(id)}<div><b>${HABITS[id].name}</b><span>${HABITS[id].about}</span></div><em>${total ? `${kept} of ${total}` : ''}</em></li>`;
    })
    .join('');
}

function home(): string {
  const saved = store.game();
  const started = !!saved?.moves.length;
  return `<main class="home">
    <header><h1>Chess Coach</h1><p>Play a game. Learn one habit at a time.</p></header>
    <section class="card setup">
      ${started ? `${button('resume', 'Continue your game', 'go wide')}<p class="or">or start a new one</p>` : ''}
      ${choice(
        'Opponent',
        'level',
        LEVELS.map((l, i) => ({ value: String(i), name: l.name, on: settings.level === i })),
        LEVELS[settings.level].about
      )}
      ${choice(
        'Coach',
        'mode',
        MODE_ORDER.map(m => ({ value: m, name: MODES[m].name, on: settings.mode === m })),
        MODES[settings.mode].about
      )}
      ${choice(
        'You play',
        'color',
        [
          { value: 'w', name: 'White', on: settings.color === 'w' },
          { value: 'b', name: 'Black', on: settings.color === 'b' }
        ],
        ''
      )}
      ${button('new', 'Start a new game', started ? 'wide' : 'go wide')}
    </section>
    <section class="card"><h2>Your habits</h2><ul class="habits">${habitRows()}</ul>
    <p class="about">The numbers show how often you kept each habit without being shown the move.</p></section>
    <footer>Moves are judged by <a href="https://stockfishchess.org">Stockfish 19</a>. Your games stay on this device.
    <a href="https://github.com/geffyworld/chess-coach">Source code</a>, GPL-3.0.</footer>
  </main>`;
}

/* ---------- the coach's panel ---------- */

function habitTag(id: HabitId | null): string {
  return id ? `<div class="remember h-${id}">${habitIcon(id)}<div><b>${HABITS[id].name}</b><span>${HABITS[id].line}</span></div></div>` : '';
}

function adviceHtml(advice: Advice, showBetter: boolean): string {
  return `<div class="tip g-${advice.grade}"><h2>${GRADE_NAME[advice.grade]}</h2><p>${advice.why}</p>
    ${showBetter && advice.better ? `<p class="better"><b>${advice.grade === 'good' ? 'Even stronger' : 'Better'}:</b> ${advice.better}</p>` : ''}
    ${habitTag(advice.habit)}</div>`;
}

const routine = `<ol class="routine"><li><b>Threat?</b> What does their last move want?</li><li><b>Forcing?</b> Do I have a check, a capture or a threat?</li><li><b>Safe?</b> What can they take if I play this?</li></ol>`;

function theirMove(g: Game): string {
  const last = g.chess.history({ verbose: true }).at(-1);
  return last && last.color !== g.saved.me ? `<p class="last">They played <b>${say(last)}</b>.</p>` : '';
}

function yourTurn(g: Game): string {
  const { hint, revealed } = g;
  const guide = g.saved.mode === 'guide';
  const check = g.chess.isCheck() ? `<p>You are in check. Move the king, block the check, or take the piece giving it.</p>` : '';
  let help = '';
  if (hint) {
    help = `${hint.threat ? `<p class="warn">${hint.threat}</p>` : ''}
      ${hint.habit && (!hint.threat || hint.habit === 'forcing') ? `<div class="remember h-${hint.habit}">${habitIcon(hint.habit)}<div><b>${HABITS[hint.habit].ask}</b><span>${HABITS[hint.habit].line}</span></div></div>` : hint.threat ? '' : '<p>No simple rule stands out here. Look for the piece that is doing the least.</p>'}
      ${revealed ? `<p class="better"><b>Try:</b> ${hint.moveText}.</p>` : `<div class="row">${button('reveal', 'Show me a move')}</div>`}`;
  } else if (guide) help = '<p class="thinking">Looking at the position</p>';
  else if (g.saved.mode === 'think') help = `${routine}<div class="row">${button('hint', 'Give me a hint')}</div>`;
  return `${theirMove(g)}<h2>Your move</h2>${check}${help}`;
}

function gameEnd(g: Game): string {
  const { chess, saved } = g;
  const title = chess.isCheckmate() ? (chess.turn() === saved.me ? 'They won this one' : 'You won!') : "It's a draw";
  const why = chess.isCheckmate()
    ? 'The game ended in checkmate.'
    : chess.isStalemate()
      ? 'The player to move had no legal move and was not in check. That is stalemate.'
      : chess.isInsufficientMaterial()
        ? 'Neither side has enough pieces left to give checkmate.'
        : chess.isThreefoldRepetition()
          ? 'The same position came up three times.'
          : 'Fifty moves passed without a capture or a pawn move.';
  const moments = g.keyMoments();
  return `<h2>${title}</h2><p>${why}</p>
    ${
      moments.length
        ? `<h3>Moments to learn from</h3><div class="moments">${moments
            .map((m, i) => {
              const habit = m.advice.habit;
              return `<button data-act="moment" data-value="${i}" class="${habit ? `h-${habit}` : ''}">${habit ? habitIcon(habit) : icon('eye')}<span><b>${cap(say(moveFrom(m.fen, m.move)))}</b>${habit ? HABITS[habit].name : 'See a better move'}</span></button>`;
            })
            .join('')}</div>`
        : '<p>You had no big slips to go over. Well played.</p>'
    }
    <div class="row">${button('new', 'Play again', 'go')}${button('home', 'Home')}</div>`;
}

function panel(g: Game): string {
  if (broken)
    return `<h2>The coach has stopped</h2><p>Stockfish did not load or stopped working. Check your connection, then reload. Your game is saved.</p><div class="row">${button('reload', 'Reload', 'go')}</div>`;
  if (!loaded) return '<h2>Getting ready</h2><p class="thinking">Loading Stockfish</p>';
  if (viewing)
    return `<p class="last">You played <b>${say(moveFrom(viewing.fen, viewing.move))}</b>.</p>${adviceHtml(viewing.advice, true)}<div class="row">${button('unview', 'Back to the list')}</div>`;
  const tip = g.advice;
  switch (g.phase) {
    case 'judging':
      return '<h2>You moved</h2><p class="thinking">Checking your move</p>';
    case 'paused':
      return `${adviceHtml(tip!, g.revealed)}<div class="row">${button('back', 'Take it back', 'go')}${g.revealed ? '' : button('reveal', 'Show a better move')}${button('keep', 'Keep going')}</div>`;
    case 'theirs':
      return `${tip ? adviceHtml(tip, true) : ''}<p class="thinking">They are thinking</p>`;
    case 'over':
      return gameEnd(g);
    case 'mine':
      return `${yourTurn(g)}${tip ? `<details open><summary>About your last move</summary>${adviceHtml(tip, true)}</details>` : ''}`;
  }
}

/* ---------- the board ---------- */

function legalMoves(chess: Chess): Dests {
  const moves: Dests = new Map();
  for (const m of chess.moves({ verbose: true })) moves.set(m.from, [...(moves.get(m.from) ?? []), m.to]);
  return moves;
}

const arrow = (uci: string, brush: string): DrawShape => ({ orig: uci.slice(0, 2) as Key, dest: uci.slice(2, 4) as Key, brush });

function shapes(g: Game): DrawShape[] {
  if (viewing) {
    const { advice, move } = viewing;
    return [arrow(move, 'red'), ...(advice.betterMove ? [arrow(advice.betterMove, 'green')] : [])];
  }
  if (g.phase === 'paused' && g.advice) {
    // A better move belongs to the position before the slip, so it is told in words, not drawn here.
    return g.advice.reply ? [arrow(g.advice.reply, 'red')] : [];
  }
  if (g.phase === 'mine' && g.hint) {
    const list: DrawShape[] = [];
    if (g.hint.threatMove && g.hint.threat) list.push(arrow(g.hint.threatMove, 'red'));
    if (g.revealed) list.push(arrow(g.hint.move, 'green'));
    return list;
  }
  return [];
}

function syncBoard(g: Game): void {
  const chess = viewing ? new Chess(viewing.fen) : g.chess;
  const mine = !viewing && g.phase === 'mine' && loaded && !broken && !promotion;
  const last = viewing ? undefined : chess.history({ verbose: true }).at(-1);
  board!.set({
    fen: chess.fen(),
    orientation: g.saved.me === 'w' ? 'white' : 'black',
    turnColor: chess.turn() === 'w' ? 'white' : 'black',
    check: chess.isCheck(),
    lastMove: last ? [last.from as Key, last.to as Key] : [],
    movable: { free: false, color: mine ? (g.saved.me === 'w' ? 'white' : 'black') : undefined, dests: mine ? legalMoves(chess) : new Map() }
  });
  board!.setAutoShapes(shapes(g));
}

function onBoardMove(from: string, to: string): void {
  if (!game) return;
  const promotes = game.chess.moves({ verbose: true }).some(m => m.from === from && m.to === to && m.promotion);
  if (promotes) {
    promotion = { from, to };
    draw();
  } else game.play(from + to);
}

function balance(g: Game): string {
  const points = material(viewing ? new Chess(viewing.fen) : g.chess, g.saved.me);
  return points === 0 ? 'Pieces are level' : `You are ${points > 0 ? 'ahead' : 'behind'} by ${Math.abs(points)}`;
}

function drawGame(g: Game): void {
  if (!app.querySelector('.game')) {
    app.innerHTML = `<main class="game">
      <div class="top">${button('home', `${icon('back')}Home`, 'quiet')}<span class="level"></span><span class="balance" title="A pawn is 1, knights and bishops 3, a rook 5, a queen 9"></span></div>
      <div class="boardbox"><div class="board"></div><div class="promo" hidden></div></div>
      <aside aria-label="Coach"><div class="says" aria-live="polite"></div><div class="undo"></div></aside></main>`;
    board = Chessground(app.querySelector<HTMLElement>('.board')!, {
      highlight: { lastMove: true, check: true },
      animation: { duration: 220 },
      premovable: { enabled: false },
      drawable: { enabled: false },
      movable: { showDests: true, events: { after: onBoardMove } }
    });
  }
  const put = (selector: string, html: string) => {
    const element = app.querySelector<HTMLElement>(selector)!;
    if (element.innerHTML !== html) element.innerHTML = html;
  };
  put('.level', LEVELS[g.saved.level].name);
  put('.balance', balance(g));
  put('.says', panel(g));
  put('.undo', g.phase === 'mine' && g.canTakeBack() && !broken ? button('back', `${icon('undo')}Take back my last move`, 'quiet') : '');
  const promo = app.querySelector<HTMLElement>('.promo')!;
  promo.hidden = !promotion;
  promo.innerHTML = promotion
    ? `<p>Turn your pawn into</p><div>${(['q', 'n', 'r', 'b'] as PieceSymbol[]).map(p => button('promote', cap(NAME[p]), p === 'q' ? 'go' : '', p)).join('')}</div>`
    : '';
  syncBoard(g);
}

/* ---------- putting it together ---------- */

function draw(): void {
  if (game) drawGame(game);
  else {
    board = null;
    app.innerHTML = home();
  }
}

function open(saved = Game.fresh(settings)): void {
  game?.stop();
  viewing = null;
  promotion = null;
  game = new Game(engine, saved, draw, fail);
  game.start();
  scrollTo(0, 0);
}

function leave(): void {
  game?.stop();
  game = null;
  viewing = null;
  promotion = null;
  draw();
}

const actions: Record<string, (value: string) => void> = {
  level: v => change({ level: Number(v) }),
  mode: v => change({ mode: v as Mode }),
  color: v => change({ color: v as 'w' | 'b' }),
  new: () => open(),
  resume: () => open(store.game() ?? undefined),
  home: leave,
  hint: () => {
    const says = app.querySelector<HTMLElement>('.says .row');
    if (says) says.innerHTML = '<p class="thinking">Looking at the position</p>';
    game?.askForHint();
  },
  reveal: () => game?.reveal(),
  back: () => game?.takeBack(),
  keep: () => game?.keepGoing(),
  promote: v => {
    const move = promotion;
    promotion = null;
    if (move) game?.play(move.from + move.to + v);
  },
  moment: v => {
    viewing = game?.keyMoments()[Number(v)] ?? null;
    draw();
  },
  unview: () => {
    viewing = null;
    draw();
  },
  reload: () => location.reload()
};

function change(update: Partial<typeof settings>): void {
  settings = { ...settings, ...update };
  store.saveSettings(settings);
  draw();
}

app.addEventListener('click', event => {
  const target = (event.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (target) actions[target.dataset.act!]?.(target.dataset.value ?? '');
});

draw();
