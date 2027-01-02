import '@fontsource-variable/albert-sans';
import '@lichess-org/chessground/assets/chessground.base.css';
import './look.css';
import './style.css';
import './studio.css';
import type { DrillId } from './drills.ts';
import { browserEngine } from './engine.ts';
import { icon, type IconName } from './icons.ts';
import { LESSONS } from './lessons.ts';
import { applyLook } from './look.ts';
import { FINISHES } from './finish.ts';
import { Game } from './game.ts';
import { FinishScreen } from './screens/finish.ts';
import { HomeScreen } from './screens/home.ts';
import { DrillsScreen, LessonsScreen, RulesScreen } from './screens/lists.ts';
import { NewGameScreen } from './screens/new-game.ts';
import { PlayScreen } from './screens/play.ts';
import { ProgressScreen } from './screens/progress.ts';
import { openPlayOn, openReview } from './screens/review.ts';
import { SettingsScreen } from './screens/settings.ts';
import { CheckupScreen, LessonScreen, WarmupScreen, openDrill } from './screens/work.ts';
import { unlockSound } from './sound.ts';
import { day, store, upgrade, whenFull } from './store.ts';
import { button, fit, link, type App, type Screen } from './ui.ts';

const MENU: { tab: Screen['tab']; path: string; name: string; icon: IconName }[] = [
  { tab: 'home', path: '', name: 'Home', icon: 'home' },
  { tab: 'play', path: 'play', name: 'Play', icon: 'play' },
  { tab: 'lessons', path: 'lessons', name: 'Lessons', icon: 'book' },
  { tab: 'drills', path: 'drills', name: 'Drills', icon: 'target' },
  { tab: 'progress', path: 'progress', name: 'Progress', icon: 'chart' },
  { tab: 'settings', path: 'settings', name: 'Settings', icon: 'gear' }
];

upgrade();

const shell = document.querySelector<HTMLElement>('#app')!;
shell.innerHTML = `<nav aria-label="Main"><img src="pieces/wn.svg" alt=""><i class="at" aria-hidden="true"></i>${MENU.map(
  m => `<a href="#/${m.path}" data-tab="${m.tab}">${icon(m.icon)}${m.name}</a>`
).join('')}</nav><div class="full" role="status"></div><main></main>`;
applyLook(store.settings().look);

/** Slides the marker in the menu to the current item. The menu hides behind a board on a phone, and the marker then keeps its place. */
const menu = shell.querySelector<HTMLElement>('nav')!;
function follow(): void {
  const item = menu.querySelector<HTMLElement>('a[aria-current]');
  const at = menu.querySelector<HTMLElement>('.at')!;
  if (!menu.offsetWidth) return;
  at.classList.toggle('off', !item?.offsetWidth);
  if (!item?.offsetWidth) return;
  // It doesn't travel to the very first one.
  if (!at.style.length) requestAnimationFrame(() => requestAnimationFrame(() => at.classList.add('ready')));
  at.style.cssText = `--x:${item.offsetLeft}px;--y:${item.offsetTop}px;--w:${item.offsetWidth}px;--h:${item.offsetHeight}px`;
}
new ResizeObserver(follow).observe(menu);
let root = shell.querySelector<HTMLElement>('main')!;
let screen: Screen | null = null;

const app: App = {
  engine: browserEngine(() => {
    app.engineState = 'broken';
    app.redraw();
  }),
  engineState: 'loading',
  redraw: () => show(),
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
      let game = store.game();
      if (!game && !store.played()) {
        // The very first game starts at once, with the easiest opponent and the most help.
        game = Game.fresh(store.settings());
        store.saveGame(game);
      }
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
    case 'warmup':
      return new WarmupScreen(app);
    case 'checkup':
      return new CheckupScreen(app);
    case 'finish': {
      const finish = FINISHES.find(f => f.id === id);
      return finish ? new FinishScreen(app, finish) : null;
    }
    case 'progress':
      return new ProgressScreen();
    case 'review':
      return openReview(app, id);
    case 'again':
      return openPlayOn(app, id);
    case 'settings':
      return new SettingsScreen(app, id);
  }
  return null;
}

/** Where to go when a page no longer exists, such as a round with no mistakes left. */
const INSTEAD: Record<string, string> = { new: 'play', lesson: 'lessons', drill: 'drills', finish: 'drills', review: 'progress', again: 'progress' };

/** The words beside or under a board. */
const fitCards = () => root.querySelectorAll<HTMLElement>('.stage :is(.coach, .panel)').forEach(fit);
// A phone may turn, and Safari's bars come and go.
const sizes = new ResizeObserver(fitCards);
// The letters are a little wider once their font has loaded.
void document.fonts.ready.then(fitCards);

/** Draws the screen. If that goes wrong, you can still get out. */
function show(): void {
  try {
    screen?.draw(root);
    fitCards();
  } catch (error) {
    console.error(error);
    root.innerHTML = `<div class="page narrow"><h1 tabindex="-1">Something went wrong</h1><div class="row">${button('reload-app', 'Reload', 'main', { icon: 'again' })}${link('settings', 'Settings', 'plain', 'gear')}</div></div>`;
  }
}

/** The day the screen was opened, so that an app left open overnight starts a new day. */
let opened = day();
let first = true;
/** A newer version has been saved. The app moves to it the next time you go Home. */
let updated = false;

/** The last tap on a button or a link, so that a double tap doesn't press what just took its place. */
let tapped = { at: -Infinity, x: 0, y: 0 };
const DOUBLE = 350;
/** Buttons that people tap quickly on purpose. */
const QUICK = ['look', 'earlier', 'later', 'try-back', 'moment', 'answer'];

function open(): void {
  // The last screen no longer needs the searches it asked for.
  app.engine.leave();
  const [name = '', id = ''] = location.hash.replace(/^#\/?/, '').split('/');
  const next = find(name, decodeURIComponent(id));
  if (!next) return location.replace(`#/${INSTEAD[name] ?? ''}`);
  screen?.close?.();
  screen = next;
  opened = day();
  // A new element drops whatever the last screen had attached.
  const fresh = document.createElement('main');
  root.replaceWith(fresh);
  root = fresh;
  sizes.disconnect();
  sizes.observe(root);
  document.title = next.tab === 'home' ? 'Chess Coach' : `${next.title} | Chess Coach`;
  for (const item of shell.querySelectorAll<HTMLElement>('nav a')) {
    if (item.dataset.tab === next.tab) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  follow();
  show();
  scrollTo(0, 0);
  if (updated && next.tab === 'home') return location.reload();
  if (!first) root.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  first = false;
}

shell.addEventListener('click', event => {
  const target = event.target as HTMLElement;
  const control = target.closest<HTMLElement>('[data-act], a[href^="#/"]');
  // Clicks from a keyboard or a screen reader have no count.
  if (control && event.detail && !QUICK.includes(control.dataset.act ?? '')) {
    const again = event.timeStamp - tapped.at < DOUBLE && Math.hypot(event.clientX - tapped.x, event.clientY - tapped.y) < 30;
    tapped = { at: event.timeStamp, x: event.clientX, y: event.clientY };
    if (again) return event.preventDefault();
  }
  // Tapping the page you are on opens it afresh.
  const a = target.closest<HTMLAnchorElement>('a[href^="#/"]');
  if (a && a.hash === (location.hash || '#/')) {
    event.preventDefault();
    return open();
  }
  const button = target.closest<HTMLElement>('[data-act]');
  if (button?.dataset.act === 'reload-app') location.reload();
  else if (button) screen?.act?.(button.dataset.act!, button.dataset.value ?? '');
});
// A finger only counts as a touch that allows sound once it lifts. A mouse or a key counts at once.
for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(type, unlockSound);
addEventListener('hashchange', open);
document.addEventListener('visibilitychange', () => {
  const list = screen && ['home', 'drills', 'progress'].includes(screen.tab) && root.querySelector('.page');
  if (document.visibilityState === 'visible' && list && opened !== day()) open();
});
whenFull(() => {
  shell.querySelector('.full')!.innerHTML = `<p class="notice">This device is out of space. ${link('settings/you', 'Save a backup', 'plain')}</p>`;
});
open();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const { serviceWorker } = navigator;
  const before = !!serviceWorker.controller;
  serviceWorker.addEventListener('controllerchange', () => (updated = before));
  void serviceWorker
    .register('./sw.js')
    .then(saved =>
      // A Home Screen app can stay open for weeks, so it looks for a new version whenever you come back.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void saved?.update().catch(() => undefined);
      })
    )
    .catch(() => undefined);
}
