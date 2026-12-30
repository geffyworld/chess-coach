import { wayOut } from '../board-facts.ts';
import { Board } from '../board.ts';
import { ACCENTS, BOARDS, FRAMES, LASTS, LOOKS, PIECES, PLAIN, SCENES, SPEEDS, THEMES, applyLook, choose, pieceSrc, type Look } from '../look.ts';
import { play, unlockSound } from '../sound.ts';
import { day, store } from '../store.ts';
import { actMusic, drawMusic } from './music-card.ts';
import { button, escape, put, type App, type Screen } from '../ui.ts';

const TABS = { theme: 'Theme', board: 'Board', sound: 'Sound', you: 'You' };
type Tab = keyof typeof TABS;

/** The position beside the choices, and a move to and fro that shows how fast pieces travel. */
const SHOWN = { fen: 'r1bqk2r/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 6', side: 'w', last: 'd7d6', held: 'f3' } as const;
const THERE = { fen: 'r1bqk2r/ppp2ppp/2np1n2/2b1p1N1/2B1P3/2NP4/PPP2PPP/R1BQK2R b KQkq - 1 6', side: 'w', last: 'f3g5' } as const;
/** A checkmate in one, with the squares their king can go to. */
const HUNT = '4k3/R7/8/8/8/8/8/1R4K1 w - - 0 1';
const HUNTED = { fen: HUNT, side: 'w', hunt: { king: 'e8', out: wayOut(HUNT) } } as const;

const card = (title: string, inside: string) => `<section class="card"><h2>${title}</h2>${inside}</section>`;
const img = (piece: string, set?: string) => `<img src="${pieceSrc(piece, set)}" alt="">`;

export class SettingsScreen implements Screen {
  readonly tab = 'settings';
  readonly title = 'Settings';
  private app: App;
  private message = '';
  private erasing = false;
  private ready = false;
  private picker: HTMLInputElement | null = null;
  private open: Tab;
  private board: Board | null = null;
  private back = 0;

  constructor(app: App, tab = '') {
    this.app = app;
    this.open = tab in TABS ? (tab as Tab) : 'theme';
  }

  close(): void {
    clearTimeout(this.back);
    this.board?.close();
  }

  private look(look: Look): void {
    store.saveSettings({ ...store.settings(), look });
    applyLook(look);
  }

  /** A theme, board, pieces and background picked at random. Everything else stays. */
  private surprise(): void {
    const any = (key: keyof Look, now: string) => {
      const others = LOOKS[key].filter(c => c.id !== now);
      return others[Math.floor(Math.random() * others.length)].id;
    };
    const { look } = store.settings();
    const next = choose(look, 'theme', any('theme', look.theme));
    this.look({ ...next, board: any('board', look.board), pieces: any('pieces', look.pieces), scene: any('scene', look.scene) });
  }

  /** Plays a move on the small board and takes it back. */
  private demo(): void {
    clearTimeout(this.back);
    this.board?.set(THERE);
    this.back = window.setTimeout(() => this.board?.set(SHOWN), 1100);
  }

  /** Shows the checkmate helper on the small board for a moment. */
  private showHunt(): void {
    clearTimeout(this.back);
    this.board?.set(HUNTED);
    this.back = window.setTimeout(() => this.board?.set(SHOWN), 3000);
  }

  act(action: string, value: string): void {
    this.message = '';
    if (action === 'mates') {
      store.saveSettings({ ...store.settings(), mates: value === 'on' });
      if (value === 'on') this.showHunt();
      else {
        clearTimeout(this.back);
        this.board?.set(SHOWN);
      }
    }
    if (action === 'tab') {
      this.open = value as Tab;
      // Coming back to this page opens the same part of it.
      history.replaceState(null, '', `#/settings/${value}`);
      scrollTo(0, 0);
    }
    if (action === 'surprise') this.surprise();
    if (action === 'plain') this.look(PLAIN);
    if (action in LOOKS) {
      this.look(choose(store.settings().look, action as keyof Look, value));
      if (action === 'speed') this.demo();
    }
    if (action === 'backup') return void this.backup();
    if (action === 'load') return this.picker?.click();
    if (action === 'sound') {
      store.saveSettings({ ...store.settings(), sound: value === 'On' });
      unlockSound();
      play('move');
      play('right');
    }
    actMusic(action, value);
    if (action === 'ask-erase') this.erasing = true;
    if (action === 'cancel') this.erasing = false;
    if (action === 'erase') {
      store.startOver();
      applyLook(store.settings().look);
      this.erasing = false;
      this.message = 'Everything has been erased.';
    }
    this.app.redraw();
  }

  private async backup(): Promise<void> {
    const name = `chess-coach-${day()}.json`;
    const file = new File([store.backup()], name, { type: 'application/json' });
    // A Home Screen app on iPad can't download files, but it can hand them to Files.
    if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
      try {
        return await navigator.share({ files: [file] });
      } catch (error) {
        if ((error as Error).name === 'AbortError') return;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }

  private async load(file: File): Promise<void> {
    const said = {
      done: 'Your backup has been loaded.',
      'wrong file': "That file isn't a Chess Coach backup. Nothing was changed.",
      full: 'This device has no room for that backup. Nothing was changed.'
    };
    this.message = said[store.restore(await file.text())];
    applyLook(store.settings().look);
    this.app.redraw();
    scrollTo(0, 0);
  }

  draw(root: HTMLElement): void {
    const { name, sound } = store.settings();
    if (!this.ready) {
      this.ready = true;
      root.innerHTML = `<div class="page settings"><header><h1 tabindex="-1">Settings</h1><div class="tabs" role="group" aria-label="Kinds of settings"></div></header>
        <div class="look" hidden><div class="shown"><div class="boardbox"></div><div class="row">${button('surprise', 'Surprise me', 'plain', { icon: 'swap' })}${button('plain', 'Reset look', 'plain', { icon: 'undo' })}</div></div>
          <div class="choices" data-tab="theme"></div><div class="choices" data-tab="board"></div></div>
        <div class="other" data-tab="sound"><section class="card sound"></section><section class="card music"></section></div>
        <div class="other" data-tab="you"><div class="said" role="status"></div>
        <section class="card"><label for="name"><h2>Your name</h2></label><input id="name" autocomplete="given-name" maxlength="30" value="${escape(name)}"></section>
        <section class="card"><h2>Backup</h2><p>Your games and progress are saved on this device only. A backup file lets you move them to another one.</p>
          <div class="row">${button('backup', 'Save a backup', 'main', { icon: 'up' })}${button('load', 'Load a backup', 'plain', { icon: 'undo' })}<input type="file" accept="application/json,.json" hidden></div></section>
        <section class="card erase"></section>
        <section class="card"><h2>About</h2><p>Stockfish 19 checks every move. This app is free software under the GPL-3.0 licence. The 3D pieces come from a chess set by Riley Queen at Poly Haven.</p>
          <div class="row"><a class="btn plain" href="https://github.com/geffyworld/chess-coach" target="_blank" rel="noopener">Source code</a><a class="btn plain" href="https://stockfishchess.org" target="_blank" rel="noopener">Stockfish</a></div></section></div></div>`;
      this.board = new Board(root.querySelector<HTMLElement>('.boardbox')!, { still: true });
      this.board.set(SHOWN);
      root.querySelector<HTMLInputElement>('#name')!.oninput = event => store.saveSettings({ ...store.settings(), name: (event.target as HTMLInputElement).value.trim() });
      const picker = root.querySelector<HTMLInputElement>('input[type=file]')!;
      picker.onchange = () => {
        const file = picker.files?.[0];
        picker.value = '';
        if (file) void this.load(file);
      };
      this.picker = picker;
    }
    this.drawLook(root);
    const box = root.querySelector<HTMLInputElement>('#name')!;
    if (document.activeElement !== box) box.value = name;
    put(root, '.said', this.message ? `<p class="notice">${this.message}</p>` : '');
    put(
      root,
      '.sound',
      `<h2>Sound effects</h2><div class="picks two">${['On', 'Off'].map(v => `<button class="pick" data-act="sound" data-value="${v}" aria-pressed="${sound === (v === 'On')}">${v}</button>`).join('')}</div>`
    );
    drawMusic(root);
    put(
      root,
      '.erase',
      `<h2>Start over</h2>${
        this.erasing
          ? `<p>This erases your games, lessons and scores from this device. It can't be undone.</p><div class="row">${button('erase', 'Erase everything', 'danger', { icon: 'cross' })}${button('cancel', 'Keep everything')}</div>`
          : `<div class="row">${button('ask-erase', 'Erase everything', 'plain', { icon: 'cross' })}</div>`
      }`
    );
  }

  private drawLook(root: HTMLElement): void {
    const { look, mates } = store.settings();
    put(root, '.tabs', Object.entries(TABS).map(([id, name]) => `<button data-act="tab" data-value="${id}" aria-pressed="${id === this.open}">${name}</button>`).join(''));
    for (const part of root.querySelectorAll<HTMLElement>('[data-tab]')) part.hidden = part.dataset.tab !== this.open;
    root.querySelector<HTMLElement>('.look')!.hidden = !['theme', 'board'].includes(this.open);

    /** A grid of small pictures to choose from. */
    const samples = <T extends { id: string; name: string }>(key: keyof Look, choices: T[], picture: (choice: T) => string, size = '') =>
      `<div class="samples ${size}">${choices.map(c => `<button data-act="${key}" data-value="${c.id}" aria-pressed="${look[key] === c.id}">${picture(c)}${c.name}</button>`).join('')}</div>`;
    const words = (key: keyof Look, choices: { id: string; name: string }[], width: string) =>
      `<div class="picks ${width}">${choices.map(c => `<button class="pick" data-act="${key}" data-value="${c.id}" aria-pressed="${look[key] === c.id}">${c.name}</button>`).join('')}</div>`;

    put(
      root,
      '.choices[data-tab="theme"]',
      card(
        'Theme',
        samples('theme', THEMES, t => `<span class="sample page-like theme-sample" data-theme="${t.id}" data-scene="${t.scene}"><i class="bar"></i><i class="squares" data-board="${t.board}">${img('bn', t.pieces)}${img('wq', t.pieces)}</i><i class="words"></i></span>`, 'big')
      ) +
        card('Main colour', samples('accent', ACCENTS, a => `<span class="sample colour" ${a.id === 'theme' ? `data-theme="${look.theme}" style="background:var(--blue)"` : `data-accent="${a.id}"`}></span>`, 'eight')) +
        card('Background', samples('scene', SCENES, s => `<span class="sample page-like scene-sample" data-theme="${look.theme}" data-scene="${s.id}"></span>`))
    );
    put(
      root,
      '.choices[data-tab="board"]',
      card('Pieces', samples('pieces', PIECES, p => `<span class="sample squares piece-sample">${img('wn', p.id)}${img('bq', p.id)}</span>`)) +
        card('Board', samples('board', BOARDS, b => `<span class="sample squares board-sample" data-board="${b.id}"></span>`)) +
        card('Last move', samples('last', LASTS, l => `<span class="sample colour last" data-last="${l.id}"></span>`, 'six')) +
        card('Frame', words('frame', FRAMES, 'three')) +
        card('Piece speed', words('speed', SPEEDS, 'four')) +
        card('On the board', `<div class="pair-of"><div><h3>Letters and numbers</h3>${words('coords', LOOKS.coords, 'two')}</div><div><h3>Dots where a piece can go</h3>${words('dots', LOOKS.dots, 'two')}</div></div>`) +
        card(
          'Checkmate helper',
          `<p>When you can force checkmate within three moves, the squares their king can go to turn purple.</p><div class="picks two">${LOOKS.dots.map(c => `<button class="pick" data-act="mates" data-value="${c.id}" aria-pressed="${mates === (c.id === 'on')}">${c.name}</button>`).join('')}</div>`
        )
    );
  }
}
