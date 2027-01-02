const { test } = require('node:test');
const assert = require('node:assert');
require('./helpers/storage')();
const BT = require('./helpers/load')('src/shared/stats.js', 'src/shared/run.js', 'src/shared/ramp.js', 'src/activities/sudoku/puzzle.js', 'src/content/pill.js', 'src/content/visits.js');
const { run, ramp, sudoku, pill } = BT;

const after = (hows, start = run.empty()) => hows.reduce((r, how) => run.add(r, { how, ms: 1000 }, 'monday'), start);

test('run: solved grows it, a mistake or a hint ends it, the best stays', () => {
  assert.strictEqual(after(['clean', 'clean', 'clean']).streak, 3);
  assert.strictEqual(after(['clean', 'clean', 'helped']).streak, 0);
  const lost = after(['clean', 'clean', 'helped', 'miss', 'clean']);
  assert.deepStrictEqual([lost.streak, lost.best], [1, 2]);
  assert.deepStrictEqual(lost.marks.map((m) => m.how), ['clean', 'clean', 'helped', 'miss', 'clean']);
});

test('run: a puzzle keeps one mark, however much goes wrong in it', () => {
  let now = after(['clean', 'clean']);
  now = run.add(now, { how: 'helped', key: 'a', mistakes: 1 }, 'monday');
  now = run.add(now, { how: 'clean', ms: 5 }, 'monday'); // another chat's puzzle in between
  now = run.add(now, { how: 'miss', key: 'a', mistakes: 1, hints: 2, ms: 9000 }, 'monday');
  assert.deepStrictEqual([now.streak, now.best, now.marks.length], [1, 2, 4]);
  const { how, mistakes, hints, ms } = now.marks[2];
  assert.deepStrictEqual([how, mistakes, hints, ms], ['miss', 1, 2, 9000]);
});

test('run: one saved until 1.7, when a mistake kept the streak, is counted again', async () => {
  const day = BT.stats.dayKey(new Date());
  const marks = ['clean', 'clean', 'clean', 'helped', 'clean', 'clean'].map((how) => ({ how, game: 'chess' }));
  const at = async (saved) => {
    await chrome.storage.local.set({ run: { day, marks, ...saved } });
    const { streak, best } = await run.load();
    return [streak, best];
  };
  assert.deepStrictEqual(await at({ streak: 5, best: 5 }), [2, 3]);
  assert.deepStrictEqual(await at({ streak: 5, best: 12 }), [2, 12]); // from another day
  assert.deepStrictEqual(await at({ streak: 45, best: 45, marks: Array(40).fill(marks[0]) }), [45, 45]); // more than there are marks
  assert.deepStrictEqual(await at({ streak: 5, best: 5, day: 'long ago' }), [0, 3]);
  assert.deepStrictEqual(await at({ streak: 2, best: 5, strict: true }), [2, 5]); // once
  await chrome.storage.local.remove(['run']);
});

test('run: a new day starts at none, the best stays', () => {
  const next = run.add(after(['clean', 'clean']), { how: 'clean' }, 'tuesday');
  assert.deepStrictEqual([next.streak, next.best, next.marks.length, next.day], [1, 2, 1, 'tuesday']);
  assert.strictEqual(after(Array(99).fill('clean')).marks.length, 40);
});

test('run: milestones at 3, 5, 10 and then every ten, once each', () => {
  const at = [];
  let now = run.empty();
  for (let i = 0; i < 31; i++) {
    const then = run.add(now, { how: 'clean' }, 'monday');
    if (run.reached(now, then)) at.push(then.streak);
    now = then;
  }
  assert.deepStrictEqual(at, [3, 5, 10, 20, 30]);
  assert.strictEqual(run.reached({ streak: 3 }, { streak: 3 }), 0);
  assert.deepStrictEqual([0, 2, 3, 9, 10, 25].map(run.around), [[0, 3], [0, 3], [3, 5], [5, 10], [10, 20], [20, 30]]);
});

test('run: two quick results are both kept', async () => {
  await Promise.all([run.record({ how: 'clean' }), run.record({ how: 'clean' })]);
  assert.strictEqual((await run.load()).streak, 2);
});

const HOUR = 36e5;
const play = (results, form = ramp.empty()) => results.reduce((f, [how, ms], i) => ramp.after(f, { how, ms, step: 'easy' }, 1e12 + i * 60000), form);

test('ramp: three in a row go a step up, quick ones count twice, and help lowers it', () => {
  const at = (...results) => { const { up, points } = play(results); return [up, points]; };
  const [clean, quick, slow, helped] = [['clean', 20000], ['clean', 9000], ['clean', 90000], ['helped', 20000]];
  assert.deepStrictEqual(at(clean, clean), [0, 2]);
  assert.deepStrictEqual(at(clean, clean, slow), [1, 0]); // three in a row
  assert.deepStrictEqual(at(clean, quick), [1, 0]); // a quick one counts twice
  assert.deepStrictEqual(at(clean, clean, helped), [0, 0]); // the count starts again
  assert.deepStrictEqual(at(clean, clean, clean, helped), [1, 0]); // one with help does not cost the step
  assert.deepStrictEqual(at(clean, clean, clean, clean, helped, helped), [0, 0]); // two in a row do
  assert.deepStrictEqual(at(clean, clean, clean, helped, clean, helped), [1, 0]);
  assert.deepStrictEqual(at(helped), [0, 0]); // not at the start either
  assert.deepStrictEqual(at(helped, helped), [-1, 0]);
});

test('ramp: never beyond the last step, or more than one below the start', () => {
  const high = { ...ramp.empty(), up: 3 };
  const low = play(Array(30).fill(['miss', 90000]));
  assert.strictEqual(low.up, -1);
  // At the ends there is nothing to save up.
  const top = ramp.after({ up: 2, points: 2, at: 1e12 }, { how: 'clean', ms: 1000, step: 'hard', last: true }, 1e12);
  const foot = ramp.after({ up: 0, points: 0, at: 1e12 }, { how: 'helped', ms: 1000, step: 'easy', first: true }, 1e12);
  assert.deepStrictEqual([top.up, top.points, foot.up], [2, 2, 0]);
  const on = (...args) => { const { step, raised } = ramp.step(...args); return { step, raised }; };
  assert.deepStrictEqual(on('sudoku', 'easy', high), { step: 'medium2', raised: 3 });
  assert.deepStrictEqual(on('sudoku', 'hard', high), { step: 'hard2', raised: 1 });
  assert.deepStrictEqual(on('sudoku', 'easy', low), { step: 'easy', raised: 0 });
  assert.deepStrictEqual(on('sudoku', 'medium', low), { step: 'easy2', raised: -1 });
  assert.deepStrictEqual(on('parcels', 'medium', high, false), { step: 'medium', raised: 0 });
  assert.deepStrictEqual(ramp.step('sudoku', 'easy', { up: 1, points: 2 }), { step: 'easy2', raised: 1, next: 'medium', left: 1 });
  assert.strictEqual(ramp.step('parcels', 'hard', high).next, null);
});

test('ramp: the next day starts near the base again', () => {
  const evening = { lift: 2.5, at: 1e12, usual: { easy: 10000 } }; // as saved until 1.7
  const soon = ramp.after(evening, { how: 'helped', ms: 10000, step: 'easy' }, 1e12 + HOUR).up;
  const later = ramp.after(evening, { how: 'helped', ms: 10000, step: 'easy' }, 1e12 + 20 * HOUR).up;
  assert.deepStrictEqual([soon, later], [2, 1]);
});

test('ramp: what is shown after a rest is what the next one counts from', async () => {
  const at = Date.now() - 13 * HOUR;
  await chrome.storage.local.set({ form: { sudoku: { ...ramp.empty(), up: 1, points: 2, at } } });
  const shown = await ramp.load('sudoku');
  assert.deepStrictEqual([shown.up, shown.points], [0, 0]);
  const next = await ramp.record('sudoku', { how: 'clean', ms: 20000, step: 'easy' });
  assert.deepStrictEqual([next.up, next.points], [0, 1]);
});

test('ramp: in chess a streak is worth points from the third on', () => {
  assert.deepStrictEqual([0, 2, 3, 5, 12, 90].map((n) => ramp.chess(n).all), [0, 0, 20, 60, 200, 200]);
});

test('ramp: in chess quick ones make the next harder and slow ones easier', () => {
  const go = (...list) => list.reduce((form, [clean, ms]) => ramp.chessAfter(form, clean, ms), {});
  const first = [true, 10000];
  assert.strictEqual(go(first).pace, 0); // nothing to compare with yet
  assert.deepStrictEqual([go(first, [true, 4000]).pace, go(first, [true, 4000]).last], [1, 'quick']);
  assert.deepStrictEqual([go(first, [true, 30000]).pace, go(first, [true, 30000]).last], [-1, 'slow']);
  assert.strictEqual(go(first, [true, 4000], [false, 1000]).pace, 0); // a mistake takes it away
  // After several of one kind, the other kind counts at once.
  assert.strictEqual(ramp.chessAfter({ pace: -3, usual: 10000 }, true, 2000).pace, 1);
  assert.strictEqual(ramp.chessAfter({ pace: 3, usual: 10000 }, true, 90000).pace, -1);
  assert.strictEqual(go(first, ...Array(9).fill(0).map((_, i) => [true, 4000 * 0.6 ** i])).pace, 3);
  assert.deepStrictEqual(ramp.chess(5, { pace: 2 }), { row: 60, pace: 80, all: 140 });
  assert.strictEqual(ramp.chess(0, { pace: -3 }).all, -120);
});

test('sudoku: every step has one solution, and the harder ones give less', () => {
  const given = {};
  for (const [step, { size, clues }] of Object.entries(sudoku.LEVELS)) {
    const grids = Array.from({ length: 60 }, () => sudoku.make(step));
    for (const grid of grids) {
      assert.strictEqual(grid.length, size * size);
      assert.strictEqual(sudoku.count(grid), 1);
      assert.ok(grid.filter(Boolean).length >= clues);
      assert.deepStrictEqual(sudoku.clashes(grid), []);
    }
    given[step] = grids.reduce((n, g) => n + g.filter(Boolean).length, 0) / 60 / (size * size);
  }
  assert.ok(given.easy > given.easy2 && given.easy2 > given.medium && given.medium2 > given.hard && given.hard > given.hard2, JSON.stringify(given));
});

test('sudoku: blocks of 6 by 6 are three wide and two high', () => {
  const grid = Array(36).fill(0);
  grid[0] = 5;
  for (const [cell, clash] of [[8, true], [2, true], [3, true], [9, false], [12, true], [13, false], [24, true]]) {
    const next = [...grid];
    next[cell] = 5;
    assert.strictEqual(sudoku.clashes(next).length > 0, clash, `cell ${cell}`);
  }
});

test('pill: left of the buttons at the top right, or under them', () => {
  const view = { width: 1280, height: 800 };
  const size = { width: 150, height: 32 };
  const at = (left, top, width = 36, height = 32) => ({ left, top, width, height, right: left + width, bottom: top + height });
  assert.deepStrictEqual(pill.spot([at(1100, 10, 80), at(1190, 10), at(1232, 10), at(20, 10), at(700, 600)], size, view), { top: 10, right: 190 });
  assert.deepStrictEqual(pill.spot([at(300, 12), at(290, 12)], size, { width: 420, height: 700 }), { top: 54, right: 84 });
  // A panel takes the right half: next to the chat's own buttons, not on the panel.
  assert.deepStrictEqual(pill.spot([at(780, 10, 80), at(870, 10), at(20, 10)], size, { width: 1838, height: 900 }), { top: 10, right: 1068 });
  assert.deepStrictEqual(pill.spot([at(20, 10), at(180, 10)], size, view), { top: 12, right: 16 }); // only a sidebar
  assert.deepStrictEqual(pill.spot([], size, view), { top: 12, right: 16 });
});

test('ramp: the best time without help, and how many today', () => {
  const form = [['clean', 9000], ['helped', 4000], ['clean', 7000], ['clean', 8000], ['miss', 0]].reduce(
    (f, [how, ms]) => ramp.after(f, { how, ms, step: 'easy' }, 1e12, 'monday'), ramp.empty());
  assert.deepStrictEqual([form.best.easy, form.today, form.day], [7000, 4, 'monday']);
  assert.strictEqual(ramp.after(form, { how: 'clean', ms: 9000, step: 'easy' }, 1e12, 'tuesday').today, 1);
  // What 1.5 saved has no best yet.
  assert.strictEqual(ramp.after({ lift: 1, at: 1e12, usual: { easy: 8000 } }, { how: 'clean', ms: 9000, step: 'easy' }, 1e12, 'monday').best.easy, 9000);
});

test('run: marks of the other puzzles, saved until 1.5, are left out', async () => {
  const day = BT.stats.dayKey(new Date());
  await chrome.storage.local.set({ run: { streak: 2, best: 4, day, marks: [{ how: 'miss', game: 'parcels' }, { how: 'clean', game: 'chess' }] } });
  const loaded = await run.load();
  assert.deepStrictEqual([loaded.streak, loaded.marks.map((m) => m.game)], [2, ['chess']]);
});

test('visits: saved in one step, forgotten after half an hour, and quiet when the extension is gone', async () => {
  const { save, load, OLD_MS } = BT.visits;
  const local = chrome.storage.local;
  const { get } = local;
  local.get = () => { throw new Error('read first'); }; // the page may be gone by then
  await Promise.all([save('claude/a', { open: true }), save('claude/b', { closed: true, begun: true }), save('claude/a', null), save('claude/a', { closed: true })]);
  local.get = get;
  assert.deepStrictEqual([(await load('claude/a')).closed, (await load('claude/b')).begun, await load('claude/c')], [true, true, null]);
  const { now } = Date;
  Date.now = () => now() + OLD_MS + 1;
  assert.strictEqual(await load('claude/a'), null);
  Date.now = now;
  const { storage } = chrome;
  for (const gone of [undefined, { local: { set() { throw new Error('Extension context invalidated.'); } } }, { local: { set: async () => { throw new Error('no'); } } }]) {
    chrome.storage = gone;
    await save('claude/a', { open: true });
  }
  chrome.storage = storage;
});
