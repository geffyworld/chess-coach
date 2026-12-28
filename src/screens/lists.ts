/* The Lessons, Rules and Drills lists. */
import { DRILLS, DRILL_GROUPS, ROUND } from '../drills.ts';
import { habitIcon, icon } from '../icons.ts';
import { LESSONS, LESSON_GROUPS, RULES } from '../lessons.ts';
import { store } from '../store.ts';
import { link, type Screen } from '../ui.ts';

export class LessonsScreen implements Screen {
  readonly tab = 'lessons';
  readonly title = 'Lessons';

  draw(root: HTMLElement): void {
    const done = store.lessons();
    const next = LESSONS.find(l => !done.includes(l.id))?.id;
    root.innerHTML = `<div class="page"><header><h1>Lessons</h1><p>${done.length} of ${LESSONS.length} done</p>${link('rules', 'Rules', 'plain', 'book')}</header>
      <div class="columns">${LESSON_GROUPS.map(
        g => `<section><h2>${g.name}</h2>${g.lessons
          .map(l => {
            const ok = done.includes(l.id);
            return `<a class="tile-link ${ok ? 'done' : l.id === next ? 'now' : ''}" href="#/lesson/${l.id}"><span class="dot">${icon(ok ? 'check' : 'book')}</span><b>${l.name}</b>${icon('next')}</a>`;
          })
          .join('')}</section>`
      ).join('')}</div></div>`;
  }
}

export class RulesScreen implements Screen {
  readonly tab = 'lessons';
  readonly title = 'Rules';

  draw(root: HTMLElement): void {
    root.innerHTML = `<div class="page narrow"><header>${link('lessons', 'Lessons', 'plain', 'back')}<h1>Rules</h1></header>
      ${RULES.map(r => `<section class="card"><h2>${r.name}</h2><p>${r.text}</p></section>`).join('')}</div>`;
  }
}

export class DrillsScreen implements Screen {
  readonly tab = 'drills';
  readonly title = 'Drills';

  draw(root: HTMLElement): void {
    const scores = store.drills();
    const due = store.dueMistakes().length;
    const waiting = store.mistakes().length;
    root.innerHTML = `<div class="page"><header><h1>Drills</h1></header><div class="columns">${DRILL_GROUPS.map(
      g => `<section><h2>${g.name}</h2>${g.drills
        .map(id => {
          const { name, habit } = DRILLS[id];
          const face = `<span class="dot">${id === 'mixed' ? icon('swap') : id === 'mistakes' ? icon('again') : habitIcon(habit)}</span><b>${name}</b>`;
          if (id === 'mistakes' && !due) return `<div class="tile-link off">${face.replace('</b>', `<small>${waiting ? 'Back tomorrow or later' : 'Play a game first'}</small></b>`)}</div>`;
          const best = id === 'mistakes' ? `${due} due` : scores[id] ? `${scores[id].best} of ${ROUND}` : '';
          return `<a class="tile-link" href="#/drill/${id}">${face}<em>${best}</em>${icon('next')}</a>`;
        })
        .join('')}</section>`
    ).join('')}</div></div>`;
  }
}
