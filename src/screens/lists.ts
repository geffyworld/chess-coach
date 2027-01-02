/* The Lessons, Rules and Drills lists. */
import { DRILLS, DRILL_GROUPS, ROUND } from '../drills.ts';
import { FINISHES } from '../finish.ts';
import { habitIcon, icon } from '../icons.ts';
import { pieceSrc } from '../look.ts';
import { LESSONS, LESSON_GROUPS, RULES } from '../lessons.ts';
import { nextLesson } from '../plan.ts';
import { store } from '../store.ts';
import { link, plural, type Screen } from '../ui.ts';

export class LessonsScreen implements Screen {
  readonly tab = 'lessons';
  readonly title = 'Lessons';

  draw(root: HTMLElement): void {
    const done = store.lessons();
    const missed = store.lessonMisses().map(m => m.id);
    const next = nextLesson()?.id;
    root.innerHTML = `<div class="page"><header><h1 tabindex="-1">Lessons</h1><p>${done.length} of ${LESSONS.length}</p>${link('rules', 'Rules', 'plain', 'book')}</header>
      <div class="columns">${LESSON_GROUPS.map(
        g => `<section><h2>${g.name}</h2><div class="group">${g.lessons
          .map(l => {
            const ok = done.includes(l.id);
            // Questions you missed come back tomorrow. Until then the lesson is half done.
            const half = ok && missed.includes(l.id);
            return `<a class="tile-link ${half ? 'half' : ok ? 'done' : l.id === next ? 'now' : ''}" href="#/lesson/${l.id}"><span class="dot">${icon(ok ? 'check' : 'book')}</span><b>${l.name}</b>${icon('next')}</a>`;
          })
          .join('')}</div></section>`
      ).join('')}</div></div>`;
  }
}

export class RulesScreen implements Screen {
  readonly tab = 'lessons';
  readonly title = 'Rules';

  draw(root: HTMLElement): void {
    root.innerHTML = `<div class="page narrow"><header>${link('lessons', 'Lessons', 'plain', 'back')}<h1 tabindex="-1">Rules</h1></header>
      ${RULES.map(r => `<section class="card"><h2>${r.name}</h2><p>${r.text}</p></section>`).join('')}</div>`;
  }
}

export class DrillsScreen implements Screen {
  readonly tab = 'drills';
  readonly title = 'Drills';

  draw(root: HTMLElement): void {
    const scores = store.drills();
    const finishes = store.finishes();
    const due = store.dueMistakes().length;
    const waiting = store.mistakes().length;
    root.innerHTML = `<div class="page"><header><h1 tabindex="-1">Drills</h1></header><div class="columns">${DRILL_GROUPS.map(
      g => `<section><h2>${g.name}</h2><div class="group">${g.drills
        .map(id => {
          const { name, habit } = DRILLS[id];
          const face = `<span class="dot">${id === 'mixed' ? icon('swap') : id === 'mistakes' ? icon('again') : habitIcon(habit)}</span><b>${name}</b>`;
          if (id === 'mistakes' && !due) return `<div class="tile-link off">${face.replace('</b>', `<small>${waiting ? 'Back tomorrow or later' : 'Play a game first'}</small></b>`)}</div>`;
          const best = id === 'mistakes' ? `${due} due` : scores[id] ? `${scores[id].best} of ${ROUND}` : '';
          return `<a class="tile-link" href="#/drill/${id}">${face}<em>${best}</em>${icon('next')}</a>`;
        })
        .join('')}</div></section>`
    ).join('')}</div>
      <section class="wins"><h2>Finish the win</h2><div class="tiles">${FINISHES.map(
        f => `<a class="tile-link ${finishes[f.id] ? 'done' : ''}" href="#/finish/${f.id}"><span class="dot">${finishes[f.id] ? icon('check') : `<img src="${pieceSrc(`w${PIECE[f.id] ?? 'k'}`)}" alt="">`}</span><b>${f.name}</b><em>${finishes[f.id] ? plural(finishes[f.id], 'move') : ''}</em>${icon('next')}</a>`
      ).join('')}</div></section></div>`;
  }
}

const PIECE: Record<string, string> = { 'two-rooks': 'r', queen: 'q', rook: 'r', pawn: 'p', 'extra-rook': 'r', 'queen-up': 'q', 'rook-up': 'r', 'knight-up': 'n' };
