/* The coach's words, the winning chance and the list of moves. Shared by the game and its review. */
import { Chess, type Move } from 'chess.js';
import { NAME, playUci, say } from './board-facts.ts';
import { GRADE_NAME, type Advice, type Grade } from './coach.ts';
import { HABITS } from './habits.ts';
import { habitIcon, icon, type IconName } from './icons.ts';
import { pieceSrc } from './look.ts';
import { button, cap, put } from './ui.ts';

/** "They played knight to f3", "You castled" */
export const played = (who: 'You' | 'They', move: Move) => (move.isKingsideCastle() || move.isQueensideCastle() ? `${who} castled` : `${who} played ${say(move)}`);

/** "knight to f3", "castled" */
export const short = (move: Move) => (move.isKingsideCastle() || move.isQueensideCastle() ? 'castled' : say(move));

export const headline = (title: string, tile: string, tone: 'bad' | 'weak' | 'good' | 'plain' | 'won' = 'plain', under = '') =>
  `<header class="say ${tone}"><span class="tile">${tile}</span><div><h2>${title}</h2>${under ? `<p class="under">${under}</p>` : ''}</div></header>`;

export const tone = (grade: Grade) => (grade === 'bad' ? 'bad' : grade === 'weak' ? 'weak' : 'good');

/** A number that counts up or down to its value. */
export const percent = ({ before, after }: Pick<Advice, 'before' | 'after'>) =>
  `<b class="count-to" style="--was:${Math.round(before)};--now:${Math.round(after)}"><span>${Math.round(after)}%</span></b>`;

/** The winning chance as a bar, with what the move gave up in a paler colour. */
export function track(advice: Pick<Advice, 'before' | 'after'>): string {
  const before = Math.round(advice.before);
  const after = Math.round(advice.after);
  return `<span class="gauge" aria-hidden="true" style="--was:${before};--now:${after}">${before - after >= 3 ? '<u></u>' : ''}<i></i></span>`;
}

export function chance(advice: Advice): string {
  const before = Math.round(advice.before);
  const fell = before - Math.round(advice.after) >= 3;
  return `<div class="chance ${fell ? tone(advice.grade) : ''}">
    <p><em>Winning chance</em> ${fell ? `<span>${before}%</span>${icon('forward')}` : ''}${percent(advice)}</p>
    ${track(advice)}</div>`;
}

/** The explanation already names the better move. Their answer may have the same name, such as a pawn to e4 for either side. */
export const told = ({ why, better }: Pick<Advice, 'why' | 'better'>) => !/^(Their best answer is|This allows) /.test(why) && why.toLowerCase().includes(better!.toLowerCase().replace(/, check(mate)?$/, ''));

/** The better move and why it is good. Never the same thing twice. */
export function betterLine(advice: Advice): string {
  const reason = advice.reason ? ` ${advice.reason}` : '';
  if (!advice.better) return '';
  if (told(advice)) return reason && advice.reply ? `<p class="better">${reason.trim()}</p>` : '';
  return `<p class="better"><b>${advice.grade === 'good' ? 'Even stronger' : 'Better'}:</b> ${advice.better}.${reason}</p>`;
}

export function adviceCard(advice: Advice, showBetter: boolean, under = GRADE_NAME[advice.grade], after = ''): string {
  const { habit, grade } = advice;
  const title = habit ? HABITS[habit].line : grade === 'best' || grade === 'good' ? (advice.motto ?? 'Good move') : 'There was something stronger';
  return `${headline(title, habitIcon(habit), tone(grade), under)}<p>${advice.why}${after}</p>${showBetter ? betterLine(advice) : ''}${chance(advice)}`;
}

const MARK: Record<Grade, [IconName, string]> = { best: ['star', 'Best move'], good: ['check', 'Good'], weak: ['alert', 'Could be better'], bad: ['cross', 'Mistake'] };
export const mark = (grade: Grade) => `<span class="mark ${grade}" role="img" aria-label="${MARK[grade][1]}">${icon(MARK[grade][0])}</span>`;

/** Every move so far, two to a row. `grade` gives the mark for a move, and `on` is the number of moves shown on the board. */
export function tracker(moves: string[], grade: (ply: number) => Grade | undefined, on: number, start?: string): string {
  const chess = new Chess(start);
  const first = chess.moveNumber();
  // Playing on may start with Black's move, which belongs on the right.
  const gap = chess.turn() === 'b' ? ['<span></span>'] : [];
  const cells = moves.map((uci, ply) => {
    const move = playUci(chess, uci);
    const castles = move.isKingsideCastle() || move.isQueensideCastle();
    const text = castles ? 'castles' : `${move.captured ? '<span aria-label="takes">×</span>' : ''}${move.to}`;
    const g = grade(ply);
    const sign = move.san.endsWith('#') ? '<em role="img" aria-label=", checkmate">#</em>' : move.san.endsWith('+') ? '<em role="img" aria-label=", check">+</em>' : '';
    return `<button data-act="look" data-value="${ply + 1}" class="${g === 'bad' ? 'slip' : ''}${castles ? ' castles' : ''}" ${on === ply + 1 ? 'aria-current="true"' : ''}><img src="${pieceSrc(move.color + move.piece)}" alt="${cap(NAME[move.piece])}"><span>${text}${sign}</span>${move.promotion ? `<em><img src="${pieceSrc(move.color + move.promotion)}" alt="becomes a ${NAME[move.promotion]}"></em>` : ''}${g ? mark(g) : ''}</button>`;
  });
  const rows: string[] = [];
  if (cells.length) cells.unshift(...gap);
  for (let i = 0; i < cells.length; i += 2) rows.push(`<li><span>${i / 2 + first}</span>${cells[i]}${cells[i + 1] ?? ''}</li>`);
  return rows.length ? `<ol class="moves">${rows.join('')}</ol>` : '';
}

/** Keeps the newest or chosen move in the middle of the list without moving the page. */
const height = new WeakMap<Element, number>();
export function followMoves(list: Element, changed: boolean): void {
  // The list also moves when the coach needs more room.
  if (!changed && height.get(list) === list.clientHeight) return;
  height.set(list, list.clientHeight);
  const row = (list.querySelector('[aria-current]') ?? list.querySelector('li:last-child button:last-child'))?.closest('li');
  if (!row) return;
  const box = list.getBoundingClientRect();
  const at = row.getBoundingClientRect();
  list.scrollTop += (at.top + at.bottom - box.top - box.bottom) / 2;
  list.scrollLeft += (at.left + at.right - box.left - box.right) / 2;
}

/** The list of moves with a step back, a step forward and the whole list, which only a phone shows. `on` of `count` moves are on the board. */
export function strip(list: string, on: number, count: number): string {
  const step = (action: string, label: string, name: IconName, off: boolean) =>
    `<button class="step" data-act="${action}" aria-label="${label}"${off ? ' disabled' : ''}>${icon(name)}</button>`;
  return list && `${step('earlier', 'One move back', 'back', on <= 1)}<div class="strip">${list}</div>${step('later', 'One move forward', 'next', on >= count)}${step('list', 'All moves', 'list', false)}`;
}

export const SHEET = '<dialog class="sheet" aria-label="All moves"></dialog>';

/** Gets the sheet with every move ready. */
export function setUpSheet(root: HTMLElement, closed: () => void): void {
  const sheet = root.querySelector<HTMLDialogElement>('.sheet')!;
  sheet.addEventListener('close', closed);
  // A tap beside the list closes it.
  sheet.addEventListener('click', event => event.target === sheet && sheet.close());
}

/** Every move, in a sheet over the lower part of a phone. */
export function showSheet(root: HTMLElement, open: boolean, list: string): void {
  const sheet = root.querySelector<HTMLDialogElement>('.sheet')!;
  if (!open) return sheet.open ? sheet.close() : undefined;
  const changed = put(root, '.sheet', `<header><h2>Moves</h2>${button('close-list', 'Close')}</header><div class="list">${list}</div>`);
  if (!sheet.open) sheet.showModal();
  followMoves(sheet.querySelector('.list')!, changed);
}

export const QUESTIONS = `<ol class="questions"><li>${icon('eye')}What do they want?</li><li>${icon('bolt')}Any check or capture?</li><li>${icon('shield')}Will it be safe?</li></ol>`;
