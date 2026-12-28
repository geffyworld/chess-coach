/* Setting up a new game. */
import { Game } from '../game.ts';
import { LEVELS } from '../opponent.ts';
import { store, type Mode } from '../store.ts';
import { button, type App, type Screen } from '../ui.ts';

export const MODES: { id: Mode; name: string; about: string }[] = [
  { id: 'guide', name: 'Guide me', about: 'A nudge before each move and a tip after it' },
  { id: 'think', name: 'Think first', about: 'A tip after each move, and hints when you ask' },
  { id: 'own', name: 'On my own', about: 'No help until the game ends' }
];

const pick = (action: string, value: string, on: boolean, inside: string) =>
  `<button class="pick" data-act="${action}" data-value="${value}" aria-pressed="${on}">${inside}</button>`;

export class NewGameScreen implements Screen {
  readonly tab = 'play';
  readonly title = 'New game';
  private app: App;

  constructor(app: App) {
    this.app = app;
  }

  act(action: string, value: string): void {
    const settings = store.settings();
    if (action === 'level') settings.level = Number(value);
    if (action === 'mode') settings.mode = value as Mode;
    if (action === 'color') settings.color = value as 'w' | 'b';
    store.saveSettings(settings);
    if (action === 'start') {
      store.saveGame(Game.fresh(settings));
      this.app.go('play');
    } else this.app.redraw();
  }

  draw(root: HTMLElement): void {
    const { level, mode, color } = store.settings();
    root.innerHTML = `<div class="page setup"><h1>New game</h1>
      <section><h2>Opponent</h2><div class="picks four">${LEVELS.map((l, i) =>
        pick('level', String(i), level === i, `<img src="pieces/b${'pnrq'[i]}.svg" alt="">${l.name}`)
      ).join('')}</div></section>
      <section><h2>Coach</h2><div class="picks three">${MODES.map(m => pick('mode', m.id, mode === m.id, `<b>${m.name}</b><small>${m.about}</small>`)).join('')}</div></section>
      <section><h2>Your side</h2><div class="picks two">${pick('color', 'w', color === 'w', '<img src="pieces/wk.svg" alt="">White')}${pick('color', 'b', color === 'b', '<img src="pieces/bk.svg" alt="">Black')}</div></section>
      ${button('start', 'Start game', 'main', { icon: 'play' })}</div>`;
  }
}
