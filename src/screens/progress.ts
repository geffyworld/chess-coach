import { DRILLS } from '../drills.ts';
import { HABITS } from '../habits.ts';
import { habitIcon } from '../icons.ts';
import { LESSONS } from '../lessons.ts';
import { LEVELS } from '../opponent.ts';
import { lesson, scores, weakest } from '../plan.ts';
import { store, type Result } from '../store.ts';
import { link, meter, type Screen } from '../ui.ts';

const SHORT: Record<Result, string> = { win: 'Won', loss: 'Lost', draw: 'Draw', stopped: 'Ended early' };

export class ProgressScreen implements Screen {
  readonly tab = 'progress';
  readonly title = 'Progress';

  draw(root: HTMLElement): void {
    const games = store.games();
    const all = scores();
    const seen = all.filter(s => s.total);
    const weak = weakest();
    const lessons = store.lessons().length;
    const next = weak
      ? { name: HABITS[weak.id].name, icon: habitIcon(weak.id), lesson: HABITS[weak.id].lesson, drill: HABITS[weak.id].drill }
      : null;
    const wins = games.filter(g => g.result === 'win').length;
    const date = (id: string) => new Date(id).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

    root.innerHTML = `<div class="page progress"><header><h1>Progress</h1></header>
      <div class="split"><section><h2>Your habits</h2>${
        seen.length
          ? `<ul class="habits">${seen
              .sort((a, b) => b.kept / b.total - a.kept / a.total || b.total - a.total)
              .map(s => `<li class="habit"><span>${habitIcon(s.id)}</span><div><b>${HABITS[s.id].name}</b>${meter(s.kept, s.total)}</div><strong>${s.kept} of ${s.total}</strong></li>`)
              .join('')}</ul>`
          : `<p class="empty">Play a game and the coach will track which habits you keep.</p>${link('new', 'New game', 'main', 'play')}`
      }</section>
      <div class="side">${
        next
          ? `<section class="card"><h2>Practise next</h2><div class="habit"><span>${next.icon}</span><div><b>${next.name}</b></div></div><div class="row">${link(`lesson/${next.lesson}`, `Lesson: ${lesson(next.lesson).name}`, 'main', 'book')}${link(`drill/${next.drill}`, `Drill: ${DRILLS[next.drill].name}`, 'plain', 'target')}</div></section>`
          : ''
      }
      <section class="totals"><div><strong>${wins}</strong><span>${wins === 1 ? 'win' : 'wins'} in ${games.length} ${games.length === 1 ? 'game' : 'games'}</span></div><div><strong>${lessons}</strong><span>of ${LESSONS.length} lessons</span></div></section></div></div>
      ${
        games.length
          ? `<section><h2>Recent games</h2><ul class="games">${games
              .slice(0, 12)
              .map(
                g => `<li><img src="pieces/${g.me}k.svg" alt="You played ${g.me === 'w' ? 'White' : 'Black'}"><b class="${g.result}">${SHORT[g.result]}</b><span>${LEVELS[g.level].name}</span><span>${date(g.id)}</span><span>${g.good} of ${g.judged} good</span>${link(`review/${encodeURIComponent(g.id)}`, 'Review', 'plain', 'eye')}</li>`
              )
              .join('')}</ul></section>`
          : ''
      }</div>`;
  }
}
