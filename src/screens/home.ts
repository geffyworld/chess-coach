import { Chess } from 'chess.js';
import { playUci } from '../board-facts.ts';
import { Board } from '../board.ts';
import { QUESTIONS } from '../coach-card.ts';
import { face } from '../faces.ts';
import { HABITS } from '../habits.ts';
import { habitIcon, icon, type IconName } from '../icons.ts';
import { LEVELS } from '../opponent.ts';
import { focus, todayPlan, week, type PlanStep } from '../plan.ts';
import { store } from '../store.ts';
import { escape, link, plural, type Screen } from '../ui.ts';

const ICON: Record<PlanStep['id'], IconName> = { warmup: 'sun', checkup: 'chart', lesson: 'book', drill: 'target', finish: 'flag', play: 'play' };
const DAY = 'SMTWTFS';
/** Steps you have already seen finished, so that each tick is drawn only once. */
const celebrated = new Set<string>();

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
    const work = focus();
    const days = week();
    const count = days.filter(Boolean).length;
    // One blue button at a time: the game in progress, or the next step.
    const next = game ? null : plan.steps.find(s => !s.done);
    const today = store.today().day;

    const step = (s: PlanStep) => {
      const key = `${today}/${s.id}`;
      const fresh = s.done && !celebrated.has(key);
      if (s.done) celebrated.add(key);
      return `<li class="${s.done ? `done${fresh ? ' fresh' : ''}` : s === next ? 'now' : ''}"><span class="dot">${icon(s.done ? 'check' : ICON[s.id])}</span><b>${s.name}${s.part ? `<small>${s.part}</small>` : ''}</b>${
        s.done ? '<em>Done</em>' : link(s.path, s.id === 'play' && game ? 'Continue' : 'Start', s === next ? 'main' : 'plain')
      }</li>`;
    };
    const title = plan.done ? `${icon('check')}Done for today` : plan.back ? 'Welcome back' : 'Today';
    const initial = (i: number) => DAY[(new Date().getDay() + 1 + i) % 7];

    root.innerHTML = `<div class="page home"><header><h1 tabindex="-1">${greeting}${name ? `, ${escape(name)}` : ''}</h1><a class="btn plain gear" href="#/settings" aria-label="Settings">${icon('gear')}</a></header>
      <section class="card now-playing"><div class="boardbox"></div><div class="bar">${face(game?.level ?? level)}<div><h2>${LEVELS[game?.level ?? level].who}</h2><p>${
        game ? `Move ${chess.moveNumber()}, ${chess.turn() === game.me ? 'your' : 'their'} turn` : 'Ready when you are'
      }</p></div>${game ? link('play', 'Continue', 'main', 'play') : link(store.played() ? 'new' : 'play', 'New game', 'plain', 'play')}</div></section>
      <div class="side"><section><h2 class="${plan.done ? 'all-done' : ''}">${title}</h2><ol class="today">${plan.steps.map(step).join('')}</ol></section>
      <section class="card week">${work ? `<div class="habit"><span>${habitIcon(work.habit)}</span><div><p>Remember</p><b>${HABITS[work.habit].line}</b></div></div>` : `<h2>Every move, ask</h2>${QUESTIONS}`}
        ${count ? `<div class="days" role="img" aria-label="${plural(count, 'day')} of practice this week">${days.map((on, i) => `<span class="${on ? 'on' : ''}">${on ? icon('check') : ''}<small>${initial(i)}</small></span>`).join('')}</div>` : ''}</section></div></div>`;
    this.board = new Board(root.querySelector<HTMLElement>('.boardbox')!, { still: true });
    this.board.set({ fen: chess.fen(), side: game?.me ?? (store.settings().color === 'b' ? 'b' : 'w'), last: game?.moves.at(-1) });
  }
}
