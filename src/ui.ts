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

type Kind = 'main' | 'plain';
export const button = (action: string, label: string, kind: Kind = 'plain', { value = '', icon: name }: { value?: string; icon?: IconName } = {}) =>
  `<button class="btn ${kind}" data-act="${action}" data-value="${escape(value)}">${name ? icon(name) : ''}${label}</button>`;

/** A button that opens another screen. */
export const link = (path: string, label: string, kind: Kind = 'plain', name?: IconName) =>
  `<a class="btn ${kind}" href="#/${path}">${name ? icon(name) : ''}${label}</a>`;

/** Brings the board back into view on a phone. */
export const toTop = () => scrollTo({ top: 0, behavior: 'smooth' });

export const meter = (part: number, whole: number) =>
  `<div class="meter" aria-hidden="true"><i style="width:${whole ? Math.round((100 * part) / whole) : 0}%"></i></div>`;

/** Replaces an element's contents only if they changed, so that focus and scrolling survive. */
const shown = new WeakMap<Element, string>();
export function put(root: ParentNode, selector: string, html: string): boolean {
  const element = root.querySelector(selector)!;
  if (shown.get(element) === html) return false;
  shown.set(element, html);
  element.innerHTML = html;
  return true;
}
