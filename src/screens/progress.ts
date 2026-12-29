import { HABITS } from '../habits.ts';
import { habitIcon } from '../icons.ts';
import { pieceSrc } from '../look.ts';
import { LESSONS } from '../lessons.ts';
import { LEVELS } from '../opponent.ts';
import { amount, checkupDue, focus, givenAway, practice, scores, stuckHabits, windowOf } from '../plan.ts';
import { START_GAMES, givenRate, store, type Result } from '../store.ts';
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
    // Only the same test can be compared.
    const same = last ? checkups.filter(c => c.series === last.series && c.of === last.of) : [];
    const before = same.at(-2);
    const wins = store.wins();
    const stuck = stuckHabits();
    const alone = games.filter(g => givenRate(g) !== null).length;
    const drill = work && practice(work.habit);
    const date = (id: string) => new Date(id).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    const row = (s: (typeof seen)[number]) =>
      `<li class="habit${stuck.includes(s.id) ? ' stuck' : ''}"><span>${habitIcon(s.id)}</span><div><b>${HABITS[s.id].name}${stuck.includes(s.id) ? '<small>Now a habit</small>' : ''}</b>${blocks(s.tries, windowOf(s.id))}</div>${s.total ? `<strong aria-label="Kept ${s.kept} of ${s.total}">${s.kept} of ${s.total}</strong>` : ''}</li>`;

    const measures = [
      given
        ? `<section class="card measure"><h2>Pieces given away</h2><p><span><strong>${amount(given.now)}</strong> a game</span>${given.was === null ? '' : ` <span>${amount(given.was)} when you started</span>`}</p>${trend(given.list)}</section>`
        : games.length &&
          `<section class="card measure"><h2>Pieces given away</h2><p>${alone ? `${START_GAMES - alone} more without the guide to see this` : `Play ${START_GAMES} games without the guide to see this`}</p></section>`,
      last &&
        `<section class="card measure"><h2>Check-up</h2><p><strong>${last.right}</strong> of ${last.of}${before ? `, was ${before.right}` : ''}</p>${trend(same.map(c => c.right))}${checkupDue() ? link('checkup', 'Check again', 'plain', 'chart') : ''}</section>`
    ].filter(Boolean);

    root.innerHTML = `<div class="page progress"><header><h1 tabindex="-1">Progress</h1></header>
      ${
        work
          ? `<section class="card focus"><div class="habit"><span>${habitIcon(work.habit)}</span><div><p>Work on this</p><b>${HABITS[work.habit].line}</b></div>${work.score.total ? `<strong>${work.score.kept} of ${work.score.total}</strong>` : ''}</div>${link(drill!.path, `Practise: ${drill!.name}`, 'main', 'target')}</section>`
          : games.length
            ? ''
            : `<section class="card focus"><h2>Play a game to see your habits</h2>${link('play', store.game() ? 'Continue' : 'New game', 'main', 'play')}</section>`
      }
      ${measures.length ? `<div class="measures">${measures.join('')}</div>` : ''}
      ${seen.length ? `<section><h2>Your habits</h2><ul class="habits">${seen.map(row).join('')}</ul></section>` : games.length ? '' : `<section><h2>Your habits</h2><ul class="habits">${scores().map(row).join('')}</ul></section>`}
      ${
        games.length || store.lessons().length
          ? `<section class="totals"><div><strong>${wins}</strong><span>${wins === 1 ? 'win' : 'wins'} in ${plural(store.played(), 'game')}</span></div><div><strong>${store.lessons().length}</strong><span>of ${LESSONS.length} lessons</span></div><div><strong>${store.learned()}</strong><span>mistakes fixed for good</span></div></section>`
          : ''
      }
      ${
        games.length
          ? `<section><h2>Recent games</h2><ul class="games">${games
              .slice(0, 12)
              .map(
                g => `<li><img src="${pieceSrc(`${g.me}k`)}" alt="You played ${g.me === 'w' ? 'White' : 'Black'}"><b class="${g.result}">${SHORT[g.result]}</b><span>${LEVELS[g.level].who}</span><span>${date(g.id)}</span><span>${g.dropped === undefined ? '' : g.dropped ? `${g.dropped} given away` : 'None given away'}</span>${link(`review/${encodeURIComponent(g.id)}`, 'Review', 'plain', 'eye')}</li>`
              )
              .join('')}</ul></section>`
          : ''
      }</div>`;
  }
}
