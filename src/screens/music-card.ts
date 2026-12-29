/* The music part of the settings. */
import { TRACKS, TRACK_IDS, type TrackId } from '../music.ts';
import { unlockSound } from '../sound.ts';
import { store } from '../store.ts';
import { put } from '../ui.ts';

const BARS = '<span class="bars" aria-hidden="true"><i></i><i></i><i></i></span>';

/** Choosing a track plays it at once. Returns false if the tap was about something else. */
export function actMusic(action: string, value: string): boolean {
  if (action === 'music') store.saveSettings({ ...store.settings(), music: value === 'On' });
  else if (action === 'track') store.saveSettings({ ...store.settings(), music: true, track: value as TrackId });
  else return false;
  unlockSound();
  return true;
}

export function drawMusic(root: HTMLElement): void {
  const { music, track, volume } = store.settings();
  const pick = (action: string, value: string, label: string, on: boolean) => `<button class="pick" data-act="${action}" data-value="${value}" aria-pressed="${on}">${label}</button>`;
  const fresh = put(
    root,
    '.music',
    `<h2>Music</h2><div class="picks two">${['On', 'Off'].map(v => pick('music', v, v, music === (v === 'On'))).join('')}</div>
    <div class="picks tracks" role="group" aria-label="Track">${TRACK_IDS.map(id => pick('track', id, `${TRACKS[id].name}${music && id === track ? BARS : ''}`, music && id === track)).join('')}</div>
    ${music ? '<label class="volume">Volume<input type="range" min="5" max="100" step="5"></label>' : ''}`
  );
  const slider = root.querySelector<HTMLInputElement>('.volume input');
  if (!fresh || !slider) return;
  const fill = () => slider.style.setProperty('--at', `${((Number(slider.value) - 5) / 95) * 100}%`);
  slider.value = String(volume);
  fill();
  slider.oninput = () => {
    fill();
    store.saveSettings({ ...store.settings(), volume: Number(slider.value) });
    unlockSound();
  };
}
