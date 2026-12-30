import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Advice } from '../src/coach.ts';
import { puzzleAt } from '../src/drills.ts';
import type { HabitId } from '../src/habits.ts';
import { betterLine } from '../src/coach-card.ts';
import { face } from '../src/faces.ts';
import { WarmupScreen } from '../src/screens/work.ts';
import type { App } from '../src/ui.ts';
import { Game } from '../src/game.ts';
import { LESSONS } from '../src/lessons.ts';
import { amount, checkupDue, finishDue, focus, focusDrill, givenAway, offer, practice, scores, stuckHabits, todayPlan, weakest } from '../src/plan.ts';
import { LEVELS } from '../src/opponent.ts';
import { store, upgrade, worthLearning, type FinishedGame, type Note } from '../src/store.ts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const fens = Array.from({ length: 30 }, (_, i) => START.replace(/0 1$/, `0 ${i + 1}`));
const note = (i: number, loss: number, habit: HabitId | null = 'guard'): Note => ({
  ply: i * 2,
  fen: fens[i],
  move: 'e2e4',
  advice: { grade: loss > 14 ? 'bad' : 'weak', loss, habit, before: 60, after: 60 - loss, why: 'x', better: 'Pawn to d4', betterMove: 'd2d4', reply: null, reason: null, given: 0, pause: true, chance: {} } as Advice
});
const game = (over: Partial<FinishedGame> = {}): FinishedGame => ({
  id: new Date().toISOString(), me: 'w', level: 0, mode: 'think', moves: ['e2e4'], result: 'win', judged: 20, good: 15, chances: [], key: [], free: 20, given: 2, ...over
});
const on = (date: string) => vi.setSystemTime(new Date(`${date}T10:00:00`));

beforeEach(() => {
  const data = new Map<string, string>();
  // The store lists its keys with Object.keys, as it can with the real thing.
  vi.stubGlobal(
    'localStorage',
    new Proxy({} as Record<string, unknown>, {
      get: (_t, key: string) =>
        key === 'getItem' ? (k: string) => data.get(k) ?? null : key === 'setItem' ? (k: string, v: string) => void data.set(k, v) : key === 'removeItem' ? (k: string) => void data.delete(k) : data.get(key),
      set: (_t, key: string, value: string) => !!data.set(key, value),
      ownKeys: () => [...data.keys()],
      getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true })
    })
  );
  vi.useFakeTimers({ toFake: ['Date'] });
  on('2027-01-01');
});

describe('your own mistakes', () => {
  it('keeps the two costliest slips of a game, with different habits', () => {
    expect(worthLearning([note(0, 40), note(1, 35), note(2, 12, 'fork'), note(3, 50, null), note(4, 8, 'pin')]).map(n => n.advice.loss)).toEqual([40, 12]);
  });
  it('comes back after 1, 3 and 7 days, and is then learned', () => {
    store.addMistakes([note(0, 40)]);
    expect(store.dueMistakes()).toHaveLength(0);
    for (const date of ['2027-01-02', '2027-01-05', '2027-01-12']) {
      on(date);
      expect(store.dueMistakes()).toHaveLength(1);
      store.answerMistake(fens[0], true);
      expect(store.dueMistakes()).toHaveLength(0);
    }
    expect(store.mistakes()).toHaveLength(0);
    expect(store.learned()).toBe(1);
  });
  it('goes back one step after a miss, not to the start', () => {
    store.addMistakes([note(0, 40)]);
    on('2027-01-02');
    store.answerMistake(fens[0], true);
    on('2027-01-05');
    store.answerMistake(fens[0], true);
    on('2027-01-12');
    store.answerMistake(fens[0], false);
    expect(store.mistakes()[0]).toMatchObject({ solved: 1, due: '2027-01-13' });
  });
  it('shows three a day, and adds one a game once six are waiting', () => {
    for (let i = 0; i < 6; i += 2) store.addMistakes([note(i, 40), note(i + 1, 30, 'fork')]);
    expect(store.mistakes()).toHaveLength(6);
    store.addMistakes([note(10, 40), note(11, 30, 'fork')]);
    expect(store.mistakes()).toHaveLength(7);
    on('2027-01-02');
    expect(store.dueMistakes()).toHaveLength(3);
    store.answerMistake(store.dueMistakes()[0].fen, true);
    expect(store.dueMistakes()).toHaveLength(2);
  });
  it('holds twelve, and lets go of the oldest one without progress', () => {
    store.addMistakes([note(0, 40)]);
    on('2027-01-02');
    store.answerMistake(fens[0], true);
    for (let i = 1; i < 25; i++) store.addMistakes([note(i, 40)]);
    const kept = store.mistakes().map(m => m.fen);
    expect(kept).toHaveLength(12);
    expect(kept).toContain(fens[0]);
    expect(kept).toContain(fens[24]);
    expect(kept).not.toContain(fens[1]);
  });
});

it('brings a missed puzzle back after 1 and 4 days', () => {
  const { fen } = puzzleAt('fork', 3);
  store.answerPuzzle(['fork', 3], false);
  expect(store.misses()).toEqual([{ kind: 'fork', i: 3, fen, solved: 0, due: '2027-01-02' }]);
  store.answerPuzzle(['fork', 3], true);
  expect(store.misses()[0].due).toBe('2027-01-05');
  store.answerPuzzle(['fork', 3], true);
  expect(store.misses()).toHaveLength(0);
});

it('asks a question from an old lesson after a week and after a month', () => {
  store.finishLesson(LESSONS[0].id);
  on('2027-01-07');
  expect(store.recall()).toBeNull();
  on('2027-01-08');
  const due = store.recall()!;
  expect(due.id).toBe(LESSONS[0].id);
  store.answerRecall(due, false);
  expect(store.recall()).toBeNull();
  expect(store.lessonMisses()).toMatchObject([{ id: LESSONS[0].id, step: due.step, due: '2027-01-09' }]);
  on('2027-01-31');
  store.answerRecall(store.recall()!, true);
  on('2027-06-01');
  expect(store.recall()).toBeNull();
});

/** Does everything a step asks for. */
const doStep = (id: string, path: string) => {
  if (id === 'lesson') store.finishLesson(path.split('/')[1]);
  if (id === 'warmup') store.finishWarmup();
  if (id === 'checkup') store.addCheckup(5, 16);
  if (id === 'drill') store.finishDrill(path.split('/')[1] as 'safe', 6);
  if (id === 'finish') store.didFinish(path.split('/')[1]);
  if (id === 'play') for (let i = 0; i < 12; i++) store.didMove();
};
const later = (from: number) => on(new Date(Date.UTC(2027, 0, 1 + from)).toISOString().slice(0, 10));

describe('today', () => {
  it('starts with a lesson, its drill and a game', () => {
    expect(todayPlan().steps.map(s => s.id)).toEqual(['lesson', 'drill', 'play']);
    store.finishLesson(LESSONS[0].id);
    expect(todayPlan().steps[0]).toMatchObject({ name: LESSONS[0].name, done: true });
  });
  it('checks your level on day two, then every two weeks', () => {
    store.finishLesson(LESSONS[0].id);
    expect(checkupDue()).toBe(false);
    // What you left out last time would come first.
    store.didToday({ game: true });
    on('2027-01-02');
    expect(todayPlan().steps.map(s => s.id)).toEqual(['checkup', 'lesson', 'play']);
    store.addCheckup(7, 14);
    expect(todayPlan().steps[0]).toMatchObject({ id: 'checkup', done: true });
    on('2027-01-03');
    expect(todayPlan().steps.map(s => s.id)).toEqual(['lesson', 'play', 'warmup']);
    store.didToday({});
    on('2027-01-16');
    expect(checkupDue()).toBe(true);
  });
  it('counts twelve of your own moves as playing', () => {
    for (let i = 0; i < 11; i++) store.didMove();
    expect(todayPlan().steps.at(-1)).toMatchObject({ done: false, part: '11 of 12 moves' });
    store.didMove();
    expect(todayPlan().steps.at(-1)!.done).toBe(true);
  });
  it("doesn't use up today's lesson when you go over an old one", () => {
    store.finishLesson(LESSONS[0].id);
    on('2027-01-02');
    store.finishLesson(LESSONS[0].id);
    expect(todayPlan().steps.find(s => s.id === 'lesson')).toMatchObject({ name: LESSONS[1].name, done: false });
  });
  it.each([
    ['every third day', (d: number) => d % 3 === 0],
    ['on Mondays and Thursdays', (d: number) => d % 7 === 0 || d % 7 === 3],
    ['at weekends', (d: number) => d % 7 < 2]
  ])('gets someone who practises %s through a lesson, or its checkmate, each time', (_, practises) => {
    for (let d = 0, times = 1, mates = 0; times <= 12; d++) {
      if (!practises(d)) continue;
      later(d);
      const { steps } = todayPlan();
      if (!steps.some(s => s.id === 'lesson')) mates++;
      for (const s of steps) doStep(s.id, s.path);
      expect(store.lessons()).toHaveLength(times++ - mates);
      expect(mates).toBeLessThanOrEqual(2);
    }
  });
  it('gives someone who does one step a day a bit of everything', () => {
    const did: string[] = [];
    for (let d = 0; d < 24; d++) {
      later(d);
      const [step] = todayPlan().steps;
      did.push(step.id);
      doStep(step.id, step.path);
    }
    const count = (...ids: string[]) => did.filter(id => ids.includes(id)).length;
    expect(count('lesson')).toBeGreaterThanOrEqual(7);
    expect(count('play')).toBeGreaterThanOrEqual(7);
    expect(count('warmup', 'checkup')).toBeGreaterThanOrEqual(3);
  });
  it('offers a won position every third day once the lessons are done', () => {
    for (const l of LESSONS) store.finishLesson(l.id);
    on('2027-01-02');
    const won = finishDue()!;
    store.didFinish(won.id);
    for (const date of ['2027-01-03', '2027-01-04']) {
      on(date);
      expect(finishDue()).toBeNull();
      store.didToday({ warmup: true });
    }
    on('2027-01-05');
    expect(finishDue()).not.toBeNull();
    expect(finishDue()!.id).not.toBe(won.id);
  });
  it('is gentle after a week away', () => {
    store.didToday({});
    on('2027-01-08');
    expect(todayPlan()).toMatchObject({ back: true });
    expect(todayPlan().steps.map(s => s.id)).not.toContain('checkup');
    store.didToday({});
    on('2027-01-15');
    expect(todayPlan().back).toBe(false);
  });
  it('never runs out, and changes the drill after two days', () => {
    for (const l of LESSONS) store.finishLesson(l.id);
    on('2027-01-02');
    store.addCheckup(7, 14);
    store.didFinish('two-rooks');
    store.didToday({ game: true });
    on('2027-01-03');
    const first = focusDrill();
    expect(todayPlan().steps.map(s => s.id)).toEqual(['warmup', 'drill', 'play']);
    store.saveFocusRun(first);
    on('2027-01-04');
    expect(focusDrill()).toBe(first);
    store.saveFocusRun(first);
    on('2027-01-05');
    expect(focusDrill()).not.toBe(first);
  });
});

describe('practice that follows what happened', () => {
  it('has you play out a checkmate the day after its lesson', () => {
    const id = LESSONS.find(l => l.finish === 'two-rooks')!.id;
    store.finishLesson(id, []);
    on('2027-01-02');
    const step = todayPlan().steps.find(s => s.id === 'finish');
    expect(step).toMatchObject({ path: 'finish/two-rooks', done: false });
    expect(todayPlan().steps.some(s => s.id === 'lesson' || s.id === 'drill')).toBe(false);
    store.didFinish('two-rooks');
    expect(todayPlan().steps.find(s => s.id === 'finish')?.done).toBe(true);
    on('2027-01-03');
    expect(todayPlan().steps.some(s => s.id === 'lesson')).toBe(true);
    expect(todayPlan().steps.some(s => s.id === 'finish')).toBe(false);
  });
  it('fills the warm-up with missed questions when many are waiting', () => {
    for (let i = 0; i < 7; i++) store.answerPuzzle(['safe', i], false);
    on('2027-01-02');
    const missed = store.misses().map(m => m.fen);
    const warmup = new WarmupScreen({ engine: {}, redraw() {} } as unknown as App) as unknown as { items: { open(): { fen: string } }[] };
    expect(warmup.items.length).toBe(5);
    expect(warmup.items.every(item => missed.includes(item.open().fen))).toBe(true);
  });
  it("doesn't say the same thing twice", () => {
    const { advice } = note(0, 40);
    const same = { ...advice, why: 'Pawn to d4 takes the middle.', reason: 'It takes the middle.' };
    expect(betterLine(same)).toBe('');
    expect(betterLine({ ...same, why: 'It loses a knight.' })).toContain('Pawn to d4. It takes the middle.');
  });
  it('has a face for every opponent', () => {
    expect(new Set(LEVELS.map((_, i) => face(i))).size).toBe(LEVELS.length);
  });
});

describe('measures', () => {
  it('needs eight chances before it names a weak habit', () => {
    for (let i = 0; i < 7; i++) store.record('fork', false);
    expect(weakest()).toBeUndefined();
    store.record('fork', true);
    expect(weakest()).toMatchObject({ id: 'fork', kept: 1, total: 8 });
    expect(scores().find(s => s.id === 'fork')!.tries.at(-1)).toBe(true);
  });
  it('says that a habit has stuck after twenty chances on three days, and moves on', () => {
    for (let i = 0; i < 20; i++) {
      on(i < 7 ? '2027-01-01' : i < 14 ? '2027-01-02' : '2027-01-03');
      expect(stuckHabits()).toEqual([]);
      store.record('fork', i > 1);
    }
    expect(stuckHabits()).toEqual(['fork']);
    store.saveFocus('fork');
    for (let i = 0; i < 10; i++) store.record('pin', i > 5);
    expect(focus()).toMatchObject({ habit: 'pin' });
  });
  it('compares the last three games with where you began, and leaves out guided games', () => {
    for (const given of [4, 4, 4]) store.addGame(game({ given, free: 30 }));
    expect(givenAway()).toMatchObject({ now: 4, was: null });
    for (const given of [1, 1, 1]) store.addGame(game({ given, free: 30 }));
    store.addGame(game({ given: 0, free: 30, mode: 'guide' }));
    expect(givenAway()).toMatchObject({ now: 1, was: 4 });
    for (let i = 0; i < 50; i++) store.addGame(game({ given: 1, free: 30 }));
    expect(givenAway()!.was).toBe(4);
    expect(givenAway([game(), game()])).toBeNull();
    expect([1.42, 0, 4.7].map(amount)).toEqual(['1.4', '0', '5']);
  });
  it('sends you somewhere useful for every habit', () => {
    expect(practice('fork').path).toBe('drill/fork');
    expect(practice('king').path).toBe('lesson/opening');
    expect(practice('finish').path).toBe('finish/two-rooks');
  });
});

describe('offers', () => {
  const set = (mode: 'guide' | 'think' | 'own', level = 0) => store.saveSettings({ ...store.settings(), name: '', color: 'w', level, mode, sound: true });
  it('suggests less help after two guided games, and waits three games after a no', () => {
    set('guide');
    store.addGame(game({ mode: 'guide' }));
    expect(offer()).toBeNull();
    store.addGame(game({ mode: 'guide' }));
    expect(offer()).toMatchObject({ kind: 'mode', mode: 'think' });
    store.saveOffer('mode');
    expect(offer()).toBeNull();
    for (let i = 0; i < 3; i++) store.addGame(game({ mode: 'guide' }));
    expect(offer()).toMatchObject({ mode: 'think' });
  });
  it('suggests another opponent, up or down', () => {
    set('think');
    store.addGame(game());
    store.addGame(game({ result: 'loss' }));
    store.addGame(game());
    expect(offer()).toBeNull();
    store.addGame(game());
    expect(offer()).toMatchObject({ kind: 'level', level: 1, mode: 'think' });
    set('think', 1);
    for (let i = 0; i < 3; i++) store.addGame(game({ level: 1, result: 'loss' }));
    expect(offer()).toMatchObject({ kind: 'level', level: 0 });
  });
});

describe('offers after the game', () => {
  it('brings the coach back when it goes badly alone', () => {
    store.saveSettings({ ...store.settings(), name: '', color: 'w', level: 0, mode: 'own', sound: true });
    store.addGame(game({ mode: 'own', given: 5, result: 'loss' }));
    expect(offer()).toMatchObject({ kind: 'mode', mode: 'think' });
  });
  it('suggests finishing practice after a slow win', () => {
    store.saveSettings({ ...store.settings(), name: '', color: 'w', level: 0, mode: 'think', sound: true });
    store.addGame(game({ extra: 22 }));
    expect(offer()).toMatchObject({ kind: 'finish', path: 'finish/two-rooks' });
    store.saveOffer('finish');
    expect(offer()).toBeNull();
  });
});

describe('a won game that ends in a draw', () => {
  const won = [{ ply: 0, after: 97 }] as FinishedGame['chances'];
  // The shortest stalemate there is, by Sam Loyd.
  const stalemate = 'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6'.split(' ');
  it('offers the finish straight away, even just after a no', () => {
    store.saveOffer('finish');
    store.addGame(game({ result: 'draw', chances: won }));
    expect(offer()).toMatchObject({ kind: 'finish', path: 'finish/two-rooks' });
    store.addGame(game({ result: 'draw', chances: won, moves: stalemate }));
    expect(offer()).toMatchObject({ path: 'finish/queen' });
  });
  it('says nothing about an even draw', () => {
    store.addGame(game({ result: 'draw', chances: [{ ply: 0, after: 60 }] as FinishedGame['chances'] }));
    expect(offer()).toBeNull();
  });
});

describe('saved data', () => {
  const put = (key: string, value: unknown) => localStorage.setItem(`chess-coach.${key}`, JSON.stringify(value));
  it('brings the first version up to date', () => {
    const id = (s: number) => new Date(2026, 11, 28, 10, 0, s).toISOString();
    put('games', [game({ id: id(9) }), game({ id: id(3) }), game({ id: id(1), moves: ['d2d4'] })]);
    put('mistakes', fens.map((fen, i) => ({ ...note(i, i), fen, solved: 0, due: '2026-12-29' })));
    upgrade();
    expect(store.games()).toHaveLength(2);
    expect(store.mistakes()).toHaveLength(12);
    expect(store.mistakes()[0].advice.loss).toBe(29);
  });
  it('keeps your opponent when a new one is added in the middle', () => {
    put('settings', { level: 2, mode: 'think' });
    put('game', { me: 'w', level: 3, mode: 'think', moves: ['e2e4'], notes: [] });
    put('games', [0, 1, 2, 3].map(level => game({ level, moves: [['a2a3', 'b2b3', 'c2c3', 'd2d3'][level]] })));
    for (let i = 0; i < 2; i++) upgrade();
    expect(LEVELS[store.settings().level].id).toBe('omar');
    expect(LEVELS[store.game()!.level].id).toBe('vera');
    expect(store.games().map(g => LEVELS[g.level].id)).toEqual(['pip', 'nell', 'omar', 'vera']);
  });
  it('does the same for an old backup, and leaves a new one alone', () => {
    expect(store.restore(JSON.stringify({ app: 'chess-coach', version: 2, data: { settings: { level: 3 } } }))).toBe('done');
    expect(store.settings().level).toBe(4);
    const backup = store.backup();
    expect(store.restore(backup)).toBe('done');
    expect(store.settings().level).toBe(4);
  });
  it('keeps the opponent you choose after erasing everything', () => {
    upgrade();
    store.startOver();
    store.saveSettings({ ...store.settings(), level: 3 });
    upgrade();
    expect(store.settings().level).toBe(3);
  });
  it('ignores what makes no sense', () => {
    put('today', { day: '2027-01-01', lesson: 'nothing' });
    put('skills', { guard: 7, unknown: [] });
    put('games', [{ id: 1 }, 'x', null]);
    put('settings', { level: 99, mode: 'x' });
    put('game', { me: 'w', level: 0, moves: ['e2e5'] });
    put('lessons', 'all');
    expect(todayPlan().steps).toHaveLength(3);
    expect(scores().every(s => !s.total)).toBe(true);
    expect(store.games()).toEqual([]);
    expect(store.settings()).toMatchObject({ level: 0, mode: 'guide' });
    expect(store.game()).toBeNull();
    expect(store.lessons()).toEqual([]);
  });
  it('loads its own backup, and refuses anything else without losing progress', () => {
    store.finishLesson(LESSONS[0].id);
    const backup = store.backup();
    expect(store.restore('{"app":"chess-coach","data":{"lessons":5}}')).toBe('wrong file');
    expect(store.restore('hello')).toBe('wrong file');
    expect(store.lessons()).toHaveLength(1);
    store.erase();
    expect(store.restore(backup)).toBe('done');
    expect(store.lessons()).toEqual([LESSONS[0].id]);
  });
});

describe('your side', () => {
  it('draws a side for each game when you choose Random, and remembers the choice', () => {
    store.saveSettings({ ...store.settings(), color: 'random' });
    expect(store.settings().color).toBe('random');
    const roll = vi.spyOn(Math, 'random');
    expect(roll.mockReturnValue(0.49) && Game.fresh(store.settings()).me).toBe('w');
    expect(roll.mockReturnValue(0.5) && Game.fresh(store.settings()).me).toBe('b');
    roll.mockRestore();
    expect(store.settings().color).toBe('random');
  });
});
