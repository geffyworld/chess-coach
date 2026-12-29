import { play, unlockSound } from '../sound.ts';
import { day, store } from '../store.ts';
import { actMusic, drawMusic } from './music-card.ts';
import { button, escape, put, type App, type Screen } from '../ui.ts';

export class SettingsScreen implements Screen {
  readonly tab = 'settings';
  readonly title = 'Settings';
  private app: App;
  private message = '';
  private erasing = false;
  private ready = false;
  private picker: HTMLInputElement | null = null;

  constructor(app: App) {
    this.app = app;
  }

  act(action: string, value: string): void {
    this.message = '';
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
    this.app.redraw();
    scrollTo(0, 0);
  }

  draw(root: HTMLElement): void {
    const { name, sound } = store.settings();
    if (!this.ready) {
      this.ready = true;
      root.innerHTML = `<div class="page narrow settings"><header><h1 tabindex="-1">Settings</h1></header><div class="said" role="status"></div>
        <section class="card"><label for="name"><h2>Your name</h2></label><input id="name" autocomplete="given-name" maxlength="30" value="${escape(name)}"></section>
        <section class="card sound"></section>
        <section class="card music"></section>
        <section class="card"><h2>Backup</h2><p>Your games and progress are saved on this device only. A backup file lets you move them to another one.</p>
          <div class="row">${button('backup', 'Save a backup', 'main', { icon: 'up' })}${button('load', 'Load a backup', 'plain', { icon: 'undo' })}<input type="file" accept="application/json,.json" hidden></div></section>
        <section class="card erase"></section>
        <section class="card"><h2>About</h2><p>Stockfish 19 checks every move. This app is free software under the GPL-3.0 licence.</p>
          <div class="row"><a class="btn plain" href="https://github.com/geffyworld/chess-coach" target="_blank" rel="noopener">Source code</a><a class="btn plain" href="https://stockfishchess.org" target="_blank" rel="noopener">Stockfish</a></div></section></div>`;
      root.querySelector<HTMLInputElement>('#name')!.oninput = event => store.saveSettings({ ...store.settings(), name: (event.target as HTMLInputElement).value.trim() });
      const picker = root.querySelector<HTMLInputElement>('input[type=file]')!;
      picker.onchange = () => {
        const file = picker.files?.[0];
        picker.value = '';
        if (file) void this.load(file);
      };
      this.picker = picker;
    }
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
}
