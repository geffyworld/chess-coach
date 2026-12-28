import { Chess } from 'chess.js';
import { playUci } from '../board-facts.ts';
import { Board } from '../board.ts';
import { DRILLS } from '../drills.ts';
import { HABITS } from '../habits.ts';
import { habitIcon, icon, type IconName } from '../icons.ts';
import { LEVELS } from '../opponent.ts';
import { strongest, todayPlan } from '../plan.ts';
import { store } from '../store.ts';
import { escape, link, meter, type Screen } from '../ui.ts';

export class HomeScreen implements Screen {
  readonly tab = 'home';
  readonly title = 'Home';
  private board: Board | null = null;

  close(): void {
    this.board?.close();
  }

  draw(root: HTMLElement): void {
    if (this.board) return;
    const game = store.game();
    const { name, level } = store.settings();
    const chess = new Chess();
    for (const uci of game?.moves ?? []) playUci(chess, uci);
    const hour = new Date().getHours();
    const greeting = hour < 5 || hour >= 18 ? 'Good evening' : hour < 12 ? 'Good morning' : 'Good afternoon';
    const plan = todayPlan();
    const best = strongest();

    let started = false;
    const step = (done: boolean, label: string, name: IconName, path: string) => {
      const now = !done && !started;
      if (now) started = true;
      return `<li class="${done ? 'done' : now ? 'now' : ''}"><span class="dot">${icon(done ? 'check' : name)}</span><b>${label}</b>${
        done ? '<em>Done</em>' : link(path, now ? 'Start' : 'Open', now ? 'main' : 'plain')
      }</li>`;
    };

    root.innerHTML = `<div class="page home"><header><h1>${greeting}${name ? `, ${escape(name)}` : ''}</h1><a class="btn plain gear" href="#/settings" aria-label="Settings">${icon('gear')}</a></header>
      <section class="card now-playing"><div class="boardbox"></div><div class="bar"><div><h2>${game ? LEVELS[game.level].name : 'Ready to play?'}</h2>${
        game ? `<p>Move ${chess.moveNumber()}, ${chess.turn() === game.me ? 'your' : 'their'} turn</p>` : `<p>${LEVELS[level].name}</p>`
      }</div>${game ? link('play', 'Continue', 'main', 'play') : link('new', 'New game', 'main', 'play')}</div></section>
      <div class="side"><section><h2>Today</h2><ol class="today">${step(plan.lessonDone, plan.lesson.name, 'book', `lesson/${plan.lesson.id}`)}${step(
        plan.drillDone,
        DRILLS[plan.drill].name,
        'target',
        `drill/${plan.drill}`
      )}${step(plan.gameDone, 'One full game', 'play', game ? 'play' : 'new')}</ol></section>
      ${
        best
          ? `<section class="strongest"><h2>Your strongest habit</h2><div class="habit"><span>${habitIcon(best.id)}</span><div><b>${HABITS[best.id].name}</b>${meter(best.kept, best.total)}</div><strong>${best.kept} of ${best.total}</strong></div></section>`
          : ''
      }</div></div>`;
    this.board = new Board(root.querySelector<HTMLElement>('.boardbox')!, { still: true });
    this.board.set({ fen: chess.fen(), side: game?.me ?? store.settings().color, last: game?.moves.at(-1) });
  }
}
