/* Small helpers that every screen shares. */
import type { Engine } from './engine.ts';
import { icon, type IconName } from './icons.ts';

/** One screen of the app. `draw` runs on every change and must be safe to repeat. */
export interface Screen {
  /** Which item of the menu it belongs to. */
  tab: 'home' | 'play' | 'lessons' | 'drills' | 'progress' | 'settings';
  title: string;
  draw(root: HTMLElement): void;
  act?(action: string, value: string): void;
  close?(): void;
}

export interface App {
  engine: Engine;
  engineState: 'loading' | 'ready' | 'broken';
  redraw(): void;
  go(path: string): void;
}

export const cap = (text: string) => text[0].toUpperCase() + text.slice(1);
export const escape = (text: string) => text.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

type Kind = 'main' | 'plain' | 'danger';
export const button = (action: string, label: string, kind: Kind = 'plain', { value = '', icon: name, off = false }: { value?: string; icon?: IconName; off?: boolean } = {}) =>
  `<button class="btn ${kind}" data-act="${action}" data-value="${escape(value)}"${off ? ' disabled' : ''}>${name ? icon(name) : ''}${label}</button>`;

/** A button that opens another screen. */
export const link = (path: string, label: string, kind: Kind = 'plain', name?: IconName) =>
  `<a class="btn ${kind}" href="#/${path}">${name ? icon(name) : ''}${label}</a>`;

/** Motion is off when the device asks for less of it. */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Brings the board back into view on a phone. */
export const toTop = () => scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });

/** The top row of every screen with a board. The way back only shows on a phone, where the menu is hidden. */
export const topRow = (path: string, inside: string) =>
  `<a class="btn plain back" href="#/${path}" aria-label="Back">${icon('back')}</a>${inside}`;

/** One block for each of the latest chances, oldest first. */
export const blocks = (kept: boolean[], length: number) =>
  `<div class="blocks${length > 10 ? ' twenty' : ''}" aria-hidden="true">${Array.from({ length }, (_, i) => `<i style="--i:${i}" class="${i < kept.length ? (kept[i] ? 'yes' : 'no') : ''}"></i>`).join('')}</div>`;

/** Rows of choices with one chosen. */
const choices = (element: HTMLElement) => [element, ...element.querySelectorAll<HTMLElement>('.picks')].filter(e => e.matches('.picks, .tabs, .steps'));
const chosen = (group: HTMLElement) => group.querySelector<HTMLElement>('[aria-pressed="true"], [aria-current]');
interface Spot {
  key?: string;
  box?: DOMRect;
}
const spot = (group: HTMLElement): Spot => ({ key: group.querySelector<HTMLElement>('[data-act]')?.dataset.act, box: chosen(group)?.getBoundingClientRect() });

/** The mark behind the chosen one slides over from the last one. */
function glide(group: HTMLElement, from: Spot | undefined, to: Spot): void {
  if (!from?.box?.width || !to.box?.width || from.key !== to.key) return;
  const [x, y] = [from.box.x - to.box.x, from.box.y - to.box.y];
  if (!x && !y) return;
  const now = chosen(group)!;
  now.style.cssText += `;--from-x:${x}px;--from-y:${y}px`;
  now.classList.add('glide');
}

/** Replaces an element's contents only if they changed, so that focus and scrolling survive. */
const shown = new WeakMap<Element, string>();
export function put(root: ParentNode, selector: string, html: string): boolean {
  const element = root.querySelector<HTMLElement>(selector)!;
  if (shown.get(element) === html) return false;
  shown.set(element, html);
  const held = document.activeElement as HTMLElement | null;
  const inside = held && held !== element && element.contains(held) ? held : null;
  const { act, value } = inside?.dataset ?? {};
  const were = [...choices(element)].map(spot);
  element.innerHTML = html;
  [...choices(element)].forEach((group, i) => glide(group, were[i], spot(group)));
  if (inside) {
    const same = [...element.querySelectorAll<HTMLElement>('[data-act]')].find(e => e.dataset.act === act && e.dataset.value === value);
    // A button that is switched off can't hold the keyboard, and the one beside it does something else.
    const next = same?.matches(':disabled') ? document.querySelector<HTMLElement>('main h1') : (same ?? element.querySelector<HTMLElement>('button:enabled, a[href]'));
    next?.focus({ preventScroll: true });
  }
  return true;
}

/** Like `put`, for a card of words: a new headline eases in, and small changes don't. */
export function tell(root: ParentNode, selector: string, html: string): void {
  if (!put(root, selector, html)) return;
  const element = root.querySelector<HTMLElement>(selector)!;
  // On a small screen, what you got right or wrong matters more than the question.
  const result = element.querySelector<HTMLElement>('.result');
  if (result) element.scrollTop += result.getBoundingClientRect().bottom - element.getBoundingClientRect().bottom + 14;
  const title = element.querySelector('h2, .ask, .lead')?.textContent ?? '';
  if (element.dataset.title === title) {
    // Or every new line would ease in again.
    element.classList.remove('fresh');
    return;
  }
  element.dataset.title = title;
  element.classList.remove('fresh');
  void element.offsetWidth;
  element.classList.add('fresh');
  if (!result) element.scrollTop = 0;
}

/** Steps in studio.css that each make the words of a card a little smaller. */
const STEPS = 4;
/** Takes the first step at which a card shows all its words without scrolling. */
export function fit(card: HTMLElement): void {
  delete card.dataset.fit;
  if (!matchMedia('(max-width: 699px)').matches) return;
  for (let step = 1; step <= STEPS && card.scrollHeight > card.clientHeight; step++) card.dataset.fit = String(step);
}
