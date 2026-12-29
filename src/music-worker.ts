/* Draws a track away from the page, so that nothing stutters while it works. */
import { compose, type TrackId } from './music.ts';

addEventListener('message', ({ data }: MessageEvent<TrackId>) => {
  const sides = compose(data);
  (postMessage as (message: unknown, transfer: Transferable[]) => void)(sides, sides.map(s => s.buffer));
});
