/* Picks the moments worth going over when a game ends: usually three to five, never more than eight. */
import { isSlip } from './coach.ts';
import type { HabitId } from './habits.ts';
import type { Note } from './store.ts';

const MOST = 8;
const USUAL = 5;
const FEWEST = 3;
/** Past the usual number, only a slip that cost this much winning chance is worth adding. */
const BIG = 25;
/** Habits that mean you spotted something, not only that you followed a routine. */
const FINDS: HabitId[] = ['forcing', 'fork', 'pin', 'guard', 'threat', 'air', 'count'];

const isFind = ({ advice }: Note) => advice.grade === 'best' && !!advice.habit && FINDS.includes(advice.habit);

export function keyMoments(notes: Note[]): Note[] {
  // Trying one move twice is one moment: keep the costliest try, and drop the good move that followed it.
  const slips = new Map<number, Note>();
  for (const note of notes) {
    if (!isSlip(note.advice.grade)) continue;
    const known = slips.get(note.ply);
    if (!known || known.advice.loss < note.advice.loss) slips.set(note.ply, note);
  }
  const worst = [...slips.values()].sort((a, b) => b.advice.loss - a.advice.loss);
  const picked = worst.filter((note, i) => i < USUAL || note.advice.loss >= BIG).slice(0, MOST);

  const finds = notes.filter(n => isFind(n) && !slips.has(n.ply));
  // One good find is always worth seeing, and more of them fill up a short list.
  const variety = finds.filter((n, i) => finds.findIndex(other => other.advice.habit === n.advice.habit) === i);
  for (const find of [...variety, ...finds]) {
    if (picked.includes(find)) continue;
    if (picked.length >= FEWEST && (picked.length >= USUAL || picked.some(isFind))) break;
    picked.push(find);
  }
  return picked.sort((a, b) => a.ply - b.ply);
}
