import '@fontsource-variable/albert-sans';
import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import './style.css';
import type { DrillId } from './drills.ts';
import { browserEngine } from './engine.ts';
import { icon, type IconName } from './icons.ts';
import { LESSONS } from './lessons.ts';
import { HomeScreen } from './screens/home.ts';
import { DrillsScreen, LessonsScreen, RulesScreen } from './screens/lists.ts';
import { NewGameScreen } from './screens/new-game.ts';
import { PlayScreen } from './screens/play.ts';
import { ProgressScreen } from './screens/progress.ts';
import { openReview } from './screens/review.ts';
import { SettingsScreen } from './screens/settings.ts';
import { LessonScreen, openDrill } from './screens/work.ts';
import { store } from './store.ts';
import type { App, Screen } from './ui.ts';

const MENU: { tab: Screen['tab']; path: string; name: string; icon: IconName }[] = [
  { tab: 'home', path: '', name: 'Home', icon: 'home' },
  { tab: 'play', path: 'play', name: 'Play', icon: 'play' },
  { tab: 'lessons', path: 'lessons', name: 'Lessons', icon: 'book' },
  { tab: 'drills', path: 'drills', name: 'Drills', icon: 'target' },
  { tab: 'progress', path: 'progress', name: 'Progress', icon: 'chart' },
  { tab: 'settings', path: 'settings', name: 'Settings', icon: 'gear' }
];

const shell = document.querySelector<HTMLElement>('#app')!;
shell.innerHTML = `<nav aria-label="Main"><img src="pieces/wn.svg" alt="">${MENU.map(
  m => `<a href="#/${m.path}" data-tab="${m.tab}">${icon(m.icon)}${m.name}</a>`
).join('')}</nav><main></main>`;
let root = shell.querySelector<HTMLElement>('main')!;
let screen: Screen | null = null;

const app: App = {
  engine: browserEngine(() => {
    app.engineState = 'broken';
    app.redraw();
  }),
  engineState: 'loading',
  redraw: () => screen?.draw(root),
  go(path) {
    if (location.hash === `#/${path}`) open();
    else location.hash = `#/${path}`;
  }
};
void app.engine.ready().then(() => {
  app.engineState = 'ready';
  app.redraw();
}).catch(() => {
  app.engineState = 'broken';
  app.redraw();
});

function find(name: string, id: string): Screen | null {
  switch (name) {
    case '':
      return new HomeScreen();
    case 'play': {
      const game = store.game();
      return game ? new PlayScreen(app, game) : new NewGameScreen(app);
    }
    case 'new':
      return store.game() ? null : new NewGameScreen(app);
    case 'lessons':
      return new LessonsScreen();
    case 'lesson': {
      const lesson = LESSONS.find(l => l.id === id);
      return lesson ? new LessonScreen(app, lesson) : null;
    }
    case 'rules':
      return new RulesScreen();
    case 'drills':
      return new DrillsScreen();
    case 'drill':
      return openDrill(app, id as DrillId);
    case 'progress':
      return new ProgressScreen();
    case 'review':
      return openReview(app, id);
    case 'settings':
      return new SettingsScreen(app);
  }
  return null;
}

/** Where to go when a page no longer exists, such as a round with no mistakes left. */
const INSTEAD: Record<string, string> = { new: 'play', lesson: 'lessons', drill: 'drills', review: 'progress' };

function open(): void {
  const [name = '', id = ''] = location.hash.replace(/^#\/?/, '').split('/');
  const next = find(name, decodeURIComponent(id));
  if (!next) return location.replace(`#/${INSTEAD[name] ?? ''}`);
  screen?.close?.();
  screen = next;
  // A new element drops whatever the last screen had attached.
  const fresh = document.createElement('main');
  root.replaceWith(fresh);
  root = fresh;
  document.title = next.tab === 'home' ? 'Chess Coach' : `${next.title} | Chess Coach`;
  for (const item of shell.querySelectorAll<HTMLElement>('nav a')) {
    if (item.dataset.tab === next.tab) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  next.draw(root);
  scrollTo(0, 0);
}

shell.addEventListener('click', event => {
  const target = (event.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (target) screen?.act?.(target.dataset.act!, target.dataset.value ?? '');
});
addEventListener('hashchange', open);
open();

if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js').catch(() => undefined);
