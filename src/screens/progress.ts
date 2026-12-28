import { DRILLS } from '../drills.ts';
import { HABITS } from '../habits.ts';
import { habitIcon } from '../icons.ts';
import { LESSONS } from '../lessons.ts';
import { LEVELS } from '../opponent.ts';
import { checkupDue, focus, givenAway, scores } from '../plan.ts';
import { store, type Result } from '../store.ts';
import { blocks, link, plural, type Screen } from '../ui.ts';

const SHORT: Record<Result, string> = { win: 'Won', loss: 'Lost', draw: 'Draw', stopped: 'Ended early' };
const FEW = 3;

/** A small line through the newest results. */
function trend(list: number[]): string {
  if (list.length < 3) return '';
  const top = Math.max(...list, 1);
  const points = list.map((n, i) => `${((i / (list.length - 1)) * 100).toFixed(1)},${(4 + (1 - n / top) * 32).toFixed(1)}`);
  return `<svg class="trend" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points.join(' ')}"/></svg>`;
}

export class ProgressScreen implements Screen {
  readonly tab = 'progress';
  readonly title = 'Progress';

  draw(root: HTMLElement): void {
    const games = store.games();
    const rate = (s: { kept: number; total: number }) => (s.total < FEW ? 2 : s.kept / s.total);
    const seen = scores()
      .filter(s => s.total)
      .sort((a, b) => rate(a) - rate(b) || b.total - a.total);
    const work = focus();
    const given = givenAway();
    const checkups = store.checkups();
    const last = checkups.at(-1);
    const before = checkups.at(-2);
    const wins = games.filter(g => g.result === 'win').length;
    const date = (id: string) => new Date(id).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    const row = (s: (typeof seen)[number]) =>
      `<li class="habit"><span>${habitIcon(s.id)}</span><div><b>${HABITS[s.id].name}</b>${blocks(s.tries)}</div><strong aria-label="Kept ${s.kept} of ${s.total}">${s.kept} of ${s.total}</strong></li>`;

    const measures = [
      given &&
        `<section class="card measure"><h2>Pieces given away</h2><p><strong>${given.now}</strong> a game${given.was === null ? '' : `, was ${given.was}`}</p>${trend(given.list)}</section>`,
      last &&
        `<section class="card measure"><h2>Check-up</h2><p><strong>${last.right}</strong> of ${last.of}${before ? `, was ${before.right}` : ''}</p>${trend(checkups.map(c => c.right))}${checkupDue() ? link('checkup', 'Check again', 'plain', 'chart') : ''}</section>`
    ].filter(Boolean);

    root.innerHTML = `<div class="page progress"><header><h1 tabindex="-1">Progress</h1></header>
      ${
        work
          ? `<section class="card focus"><div class="habit"><span>${habitIcon(work.habit)}</span><div><p>${work.stuck ? 'Now a habit' : 'Work on this'}</p><b>${HABITS[work.habit].line}</b></div>${work.score.total ? `<strong>${work.score.kept} of ${work.score.total}</strong>` : ''}</div>${link(`drill/${HABITS[work.habit].drill}`, `Practise: ${DRILLS[HABITS[work.habit].drill].name}`, 'main', 'target')}</section>`
          : games.length
            ? ''
            : `<section class="card focus"><h2>Your first game sets your starting point</h2>${link('play', store.game() ? 'Continue' : 'New game', 'main', 'play')}</section>`
      }
      ${measures.length ? `<div class="measures">${measures.join('')}</div>` : ''}
      ${seen.length ? `<section><h2>Your habits</h2><ul class="habits">${seen.map(row).join('')}</ul></section>` : ''}
      ${
        games.length || store.lessons().length
          ? `<section class="totals"><div><strong>${wins}</strong><span>${wins === 1 ? 'win' : 'wins'} in ${plural(games.length, 'game')}</span></div><div><strong>${store.lessons().length}</strong><span>of ${LESSONS.length} lessons</span></div><div><strong>${store.learned()}</strong><span>mistakes fixed for good</span></div></section>`
          : ''
      }
      ${
        games.length
          ? `<section><h2>Recent games</h2><ul class="games">${games
              .slice(0, 12)
              .map(
                g => `<li><img src="pieces/${g.me}k.svg" alt="You played ${g.me === 'w' ? 'White' : 'Black'}"><b class="${g.result}">${SHORT[g.result]}</b><span>${LEVELS[g.level].who}</span><span>${date(g.id)}</span><span>${g.good} of ${g.judged} good</span>${link(`review/${encodeURIComponent(g.id)}`, 'Review', 'plain', 'eye')}</li>`
              )
              .join('')}</ul></section>`
          : ''
      }</div>`;
  }
}
