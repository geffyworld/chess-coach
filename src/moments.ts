/* Picks the moments worth going over when a game ends: usually three to five, never more than eight. */
import { isSlip } from './coach.ts';
import type { HabitId } from './habits.ts';
import type { Note } from './store.ts';

const MOST = 8;
const USUAL = 5;
const FEWEST = 3;
/** A checkmate you could have given comes first: nothing else in the game was worth more. */
const mateFirst = (a: Note, b: Note) => Number(!!b.advice.missedMate) - Number(!!a.advice.missedMate);
/** Past the usual number, only a slip that cost this much winning chance is worth adding. */
const BIG = 25;
/** Habits that mean you spotted something, not only that you followed a routine. */
const FINDS: HabitId[] = ['forcing', 'fork', 'pin', 'behind', 'guard', 'threat', 'air', 'count'];
/** The same piece left in the same danger this many plies apart is one story. */
const SAME_STORY = 12;

const isFind = ({ advice }: Note) => (advice.grade === 'best' || advice.grade === 'good') && ((!!advice.habit && FINDS.includes(advice.habit)) || !!advice.won);

/** A slip without a lesson in it is worth less of your time, unless it cost a lot. */
const weight = ({ advice }: Note) => (advice.habit || advice.loss >= BIG ? advice.loss : advice.loss / 2);

/** What was lost where, so that one forgotten piece makes one moment. */
const story = ({ advice }: Note) => (advice.habit && advice.reply ? `${advice.habit} ${advice.reply.slice(2, 4)}` : null);

export function keyMoments(notes: Note[]): Note[] {
  // Trying one move twice is one moment: keep the costliest try, and drop the good move that followed it.
  const slips = new Map<number, Note>();
  for (const note of notes) {
    if (!isSlip(note.advice.grade) && !note.advice.missedMate) continue;
    const known = slips.get(note.ply);
    if (!known || mateFirst(known, note) > 0 || (mateFirst(known, note) === 0 && known.advice.loss < note.advice.loss)) slips.set(note.ply, note);
  }
  const worst = [...slips.values()].sort((a, b) => mateFirst(a, b) || weight(b) - weight(a));
  // One better move is one lesson, however often you passed it by.
  const told = (note: Note, other: Note) =>
    (!!note.advice.betterMove && note.advice.betterMove === other.advice.betterMove) ||
    (!!story(note) && story(other) === story(note) && Math.abs(other.ply - note.ply) <= SAME_STORY);
  const separate = worst.filter((note, i) => note.advice.missedMate || !worst.slice(0, i).some(other => told(note, other)));
  // The most valuable thing you won comes first.
  const finds = notes.filter(n => isFind(n) && !slips.has(n.ply) && !n.undone).sort((a, b) => (b.advice.won ?? 0) - (a.advice.won ?? 0));
  const room = finds.length ? USUAL - 1 : USUAL;
  const picked = separate.filter((note, i) => i < room || note.advice.missedMate || weight(note) >= BIG).slice(0, finds.length ? MOST - 1 : MOST);

  // One good find is always worth seeing, and more of them fill up a short list.
  const variety = finds.filter((n, i) => finds.findIndex(other => other.advice.habit === n.advice.habit) === i);
  for (const find of [...variety, ...finds]) {
    if (picked.includes(find)) continue;
    if (picked.length >= FEWEST && picked.some(isFind)) break;
    picked.push(find);
  }
  return picked.sort((a, b) => a.ply - b.ply);
}
