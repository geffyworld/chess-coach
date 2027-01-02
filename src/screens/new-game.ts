/* Setting up a new game. */
import { face } from '../faces.ts';
import { Game } from '../game.ts';
import { icon, type IconName } from '../icons.ts';
import { pieceSrc } from '../look.ts';
import { LEVELS } from '../opponent.ts';
import { offer } from '../plan.ts';
import { store, type Mode, type Settings } from '../store.ts';
import { button, put, type App, type Screen } from '../ui.ts';

export const MODES: { id: Mode; name: string; about: string; icon: IconName }[] = [
  { id: 'guide', name: 'Guide me', about: 'Help before and after each move', icon: 'chat' },
  { id: 'think', name: 'Think first', about: 'Help after each move', icon: 'bulb' },
  { id: 'own', name: 'On my own', about: 'No help until the end', icon: 'person' }
];

const pick = (action: string, value: string, on: boolean, inside: string) =>
  `<button class="pick" data-act="${action}" data-value="${value}" aria-pressed="${on}">${inside}</button>`;

export class NewGameScreen implements Screen {
  readonly tab = 'play';
  readonly title = 'New game';
  private app: App;
  private ready = false;

  constructor(app: App) {
    this.app = app;
  }

  act(action: string, value: string): void {
    const settings = store.settings();
    if (action === 'level') settings.level = Number(value);
    if (action === 'mode') settings.mode = value as Mode;
    if (action === 'color') settings.color = value as Settings['color'];
    store.saveSettings(settings);
    if (action === 'start') {
      store.saveGame(Game.fresh(settings));
      this.app.go('play');
    } else this.app.redraw();
  }

  draw(root: HTMLElement): void {
    const { level, mode, color } = store.settings();
    if (!this.ready) {
      this.ready = true;
      root.innerHTML = '<div class="page setup"><h1 tabindex="-1">New game</h1><section class="who"></section><section class="how"></section><section class="side-of"></section><div class="start"></div></div>';
    }
    const next = offer();
    const tag = (on: boolean) => (on ? '<em class="next">Try this next</em>' : '');
    put(
      root,
      '.who',
      `<h2>Opponent</h2><div class="picks five">${LEVELS.map((l, i) => pick('level', String(i), level === i, `${face(i)}${l.who}<small>${l.name}</small>${tag(next?.level === i)}`)).join('')}</div><p class="about"><b>${LEVELS[level].name}.</b> ${LEVELS[level].about}</p>`
    );
    put(root, '.how', `<h2>Coach</h2><div class="picks three">${MODES.map(m => pick('mode', m.id, mode === m.id, `<i>${icon(m.icon)}</i><b>${m.name}</b><small>${m.about}</small>${tag(next?.mode === m.id && mode !== m.id)}`)).join('')}</div>`);
    put(root, '.side-of', `<h2>Your side</h2><div class="picks sides">${pick('color', 'w', color === 'w', `<img src="${pieceSrc('wk')}" alt="">White`)}${pick('color', 'b', color === 'b', `<img src="${pieceSrc('bk')}" alt="">Black`)}${pick('color', 'random', color === 'random', `<span class="either"><img src="${pieceSrc('wk')}" alt=""><img src="${pieceSrc('bk')}" alt=""></span>Random`)}</div>`);
    put(root, '.start', button('start', 'Start game', 'main', { icon: 'play' }));
  }
}
