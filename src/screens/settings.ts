import { icon } from '../icons.ts';
import { day, store } from '../store.ts';
import { button, escape, type App, type Screen } from '../ui.ts';

export class SettingsScreen implements Screen {
  readonly tab = 'settings';
  readonly title = 'Settings';
  private app: App;
  private message = '';
  private erasing = false;

  constructor(app: App) {
    this.app = app;
  }

  act(action: string): void {
    this.message = '';
    if (action === 'backup') return void this.backup();
    if (action === 'ask-erase') this.erasing = true;
    if (action === 'cancel') this.erasing = false;
    if (action === 'erase') {
      store.erase();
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

  draw(root: HTMLElement): void {
    root.innerHTML = `<div class="page narrow settings"><header><h1>Settings</h1></header>
      ${this.message ? `<p class="notice" role="status">${this.message}</p>` : ''}
      <section class="card"><label for="name"><h2>Your name</h2></label><input id="name" autocomplete="given-name" maxlength="30" value="${escape(store.settings().name)}"></section>
      <section class="card"><h2>Backup</h2><p>Your games and progress are saved on this device only. A backup file lets you move them to another one.</p>
        <div class="row">${button('backup', 'Save a backup', 'main', { icon: 'up' })}<label class="btn plain">${icon('undo')}Load a backup<input type="file" accept="application/json,.json" hidden></label></div></section>
      <section class="card"><h2>Start over</h2>${
        this.erasing
          ? `<p>This erases your games, lessons and scores from this device. It can't be undone.</p><div class="row">${button('erase', 'Erase everything', 'main', { icon: 'cross' })}${button('cancel', 'Keep everything')}</div>`
          : `<div class="row">${button('ask-erase', 'Erase everything', 'plain', { icon: 'cross' })}</div>`
      }</section>
      <section class="card"><h2>About</h2><p>Stockfish 19 checks every move. This app is free software under the GPL-3.0 licence.</p>
        <div class="row"><a class="btn plain" href="https://github.com/geffyworld/chess-coach" target="_blank" rel="noopener">Source code</a><a class="btn plain" href="https://stockfishchess.org" target="_blank" rel="noopener">Stockfish</a></div></section></div>`;
    root.querySelector<HTMLInputElement>('#name')!.onchange = event =>
      store.saveSettings({ ...store.settings(), name: (event.target as HTMLInputElement).value.trim() });
    root.querySelector<HTMLInputElement>('input[type=file]')!.onchange = async event => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (!file) return;
      this.message = store.restore(await file.text()) ? 'Your backup has been loaded.' : "That file isn't a Chess Coach backup. Nothing was changed.";
      this.app.redraw();
    };
  }
}
