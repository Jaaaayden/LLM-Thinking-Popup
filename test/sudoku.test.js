// Hint, Skip and the difficulty menu of Sudoku, and grids saved by older versions.
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');

const { window } = new JSDOM('<main></main>', { pretendToBeVisual: true });
let local = {};
let synced = {};
Object.assign(globalThis, {
  document: window.document,
  matchMedia: () => ({ matches: true }),
  ResizeObserver: class { observe() {} disconnect() {} },
  chrome: { storage: {
    local: { get: async () => local, set: async (v) => { local = { ...local, ...v }; } },
    sync: { get: async () => synced, set: async (v) => { synced = { ...synced, ...v }; } },
    onChanged: { addListener() {} }
  } }
});
const BT = require('./helpers/load')('src/card/sounds.js', 'src/shared/active-clock.js', 'src/shared/dom.js', 'src/shared/stats.js', 'src/shared/run.js', 'src/shared/ramp.js',
  'src/shared/settings.js', 'src/activities/registry.js', 'src/activities/play.js', 'src/activities/levels/random.js', 'src/activities/levels/frame.js',
  'src/activities/sudoku/puzzle.js', 'src/activities/sudoku/activity.js');
const { sudoku } = BT;

const FULL = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
const without = (...cells) => FULL.map((n, i) => (cells.includes(i) ? 0 : n));
const root = document.querySelector('main');
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(setImmediate); };
let store;
let calls;
let activity;
const ctx = {};
beforeEach(() => { local = {}; synced = {}; calls = []; store = undefined; });
afterEach(() => { activity?.unmount(); activity = null; }); // its clock would keep the test running

async function mount(saved, settings = {}) {
  activity?.unmount();
  const before = saved && JSON.parse(JSON.stringify(saved));
  root.replaceChildren();
  Object.assign(ctx, {
    settings: { baseSudoku: 'easy', harder: true, ...settings }, sounds: { play() {} }, paused: false,
    save: (s) => { store = JSON.parse(JSON.stringify(s)); }, started: () => calls.push('started'), finished: () => calls.push('finished')
  });
  activity = BT.activities.find((a) => a.id === 'sudoku').mount(root, ctx, before);
  await settle();
}
const press = (...keys) => keys.map((key) => activity.onKey({ key, target: root }));
const button = (text) => [...root.querySelectorAll('button')].find((b) => b.textContent === text);
const says = () => root.querySelector('.status').textContent;
const cells = () => [...root.querySelectorAll('.sudoku button')];
const numbers = () => cells().map((c) => Number(c.textContent));

test('a hint names the wrong numbers, and only then fills a cell', () => {
  const given = without(0, 5, 10, 15);
  assert.deepStrictEqual(sudoku.hint(given, given, 5), { at: 5, n: 4, only: true }); // the picked cell
  assert.deepStrictEqual(sudoku.hint(given, given, 1).at, 0); // that one is taken: another
  const wrong = [...given];
  wrong[0] = 3; // 3 is in this row already
  wrong[5] = 4; // right
  assert.deepStrictEqual(sudoku.hint(given, wrong, 10), { wrong: [0] });
  assert.strictEqual(sudoku.hint(given, FULL), null);
});

test('a wrong number that clashes with nothing is found too, and the hints solve every level', () => {
  for (const level of Object.keys(sudoku.LEVELS)) {
    for (let i = 0; i < 10; i++) {
      const given = sudoku.make(level);
      const full = sudoku.solve(given);
      assert.ok(sudoku.solved(full));
      assert.ok(given.every((n, at) => !n || n === full[at]));
      const empty = given.indexOf(0);
      for (let n = 1; n <= sudoku.sizeOf(given); n++) {
        if (n === full[empty]) continue;
        const grid = [...given];
        grid[empty] = n;
        assert.deepStrictEqual(sudoku.hint(given, grid), { wrong: [empty] }, level);
      }
      const grid = [...given];
      for (let now = sudoku.hint(given, grid); now; now = sudoku.hint(given, grid)) grid[now.at] = now.n;
      assert.deepStrictEqual(grid, full);
    }
  }
});

test('a hint counts as help: in the line, in the saved grid and for the difficulty', async () => {
  const given = without(14, 15);
  await mount({ given, grid: given, step: 'easy', base: 'easy', slips: 0, elapsed: 5000 });
  press('h');
  assert.strictEqual(says(), 'Only 2 fits here');
  assert.deepStrictEqual(numbers(), without(15));
  assert.deepStrictEqual([store.hints, store.grid], [1, without(15)]);
  press('ArrowRight', '1');
  await settle();
  assert.strictEqual(says(), 'Solved with 1 hint! 3 more in a row for Easy +');
  assert.deepStrictEqual([local.form.sudoku.helps, local.form.sudoku.points, local.form.sudoku.up], [1, 0, 0]);
  assert.strictEqual(store, null);
  // A second one with help in a row goes a step down.
  await mount({ given, grid: given, step: 'medium', base: 'medium', slips: 0, elapsed: 0 }, { baseSudoku: 'medium' });
  button('Hint').click();
  button('Hint').click(); // fills the last one: solved
  await settle();
  assert.match(says(), /^Solved with 2 hints!/);
  assert.strictEqual(local.form.sudoku.up, -1);
  assert.deepStrictEqual(calls, ['finished', 'finished']);
});

test('wrong numbers are crossed out; the same ones again are no second hint', async () => {
  const given = without(0, 5, 10, 15);
  await mount({ given, grid: given, step: 'easy', base: 'easy', slips: 0, elapsed: 0 });
  const at = (i) => cells()[i].click();
  at(0); press('3'); at(5); press('2'); at(10);
  press('H');
  assert.strictEqual(says(), 'The 2 crossed out are wrong');
  assert.deepStrictEqual(cells().flatMap((c, i) => (c.classList.contains('wrong') ? [i] : [])), [0, 5]);
  press('h');
  assert.strictEqual(store.hints, 1);
  press('Backspace'); // it picked the first of them
  assert.strictEqual(says(), 'The crossed out 2 is wrong');
  at(5); press('4');
  assert.strictEqual(says(), '1 to 4, once each in row, column and block');
  assert.strictEqual(root.querySelectorAll('.wrong').length, 0);
  press('h');
  assert.deepStrictEqual([store.hints, says()], [2, 'Only 1 fits here']);
});

test('skip costs nothing and brings another grid', async () => {
  const given = without(0, 5, 10, 15);
  local.form = { sudoku: { up: 0, points: 2, helps: 1, at: Date.now(), usual: { easy: 9000 }, best: {}, day: null, today: 0 } };
  await mount({ given, grid: given, step: 'easy', base: 'easy', slips: 2, hints: 1, elapsed: 5000 });
  button('Skip').click();
  await settle();
  assert.deepStrictEqual(calls, ['started']);
  assert.notDeepStrictEqual(store.given, given);
  assert.deepStrictEqual([store.step, store.slips, store.hints], ['easy', 0, 0]);
  assert.deepStrictEqual([local.form.sudoku.points, local.form.sudoku.helps, local.form.sudoku.today], [2, 1, 0]);
  assert.strictEqual(local.statsV2, undefined);
});

test('the difficulty menu saves the start, begins again from there, and loses no grid', async () => {
  const given = without(0, 5, 10, 15);
  const begun = [1, ...given.slice(1)];
  local.form = { sudoku: { up: 1, points: 2, helps: 0, at: Date.now(), usual: {}, best: {}, day: null, today: 0 } };
  await mount({ given, grid: begun, step: 'easy', base: 'easy', slips: 1, hints: 2, elapsed: 7000 });
  const menu = root.querySelector('select.base');
  const choose = async (to) => { menu.value = to; menu.onchange(); await settle(); };
  assert.strictEqual(menu.value, 'easy');
  await choose('hard');
  assert.strictEqual(synced.baseSudoku, 'hard');
  assert.deepStrictEqual([local.form.sudoku.up, local.form.sudoku.points], [0, 0]);
  assert.deepStrictEqual([store.step, store.base, store.given.length, root.querySelector('.raised').textContent], ['hard', 'hard', 36, '']);
  // Closed and opened again in between.
  await mount(store, { baseSudoku: 'hard' });
  root.querySelector('select.base').value = 'easy';
  root.querySelector('select.base').onchange();
  await settle();
  assert.deepStrictEqual([store.grid, store.slips, store.hints], [begun, 1, 2]);
  assert.ok(store.elapsed >= 7000);
  assert.strictEqual(store.kept, undefined); // the hard one was not begun
  // Keys in the menu are its own.
  assert.strictEqual(activity.onKey({ key: 'ArrowDown', target: root.querySelector('select.base') }), false);
});

test('grids saved by 1.8.1 and before load, with and without what later versions added', async () => {
  const given = without(14, 15);
  for (const saved of [
    { given, grid: given, step: 'easy', base: 'easy', slips: 1, elapsed: 4000 }, // 1.8.1
    { given, grid: given, step: 'easy', elapsed: 4000 }, // before `base` and `slips`
    { given, grid: given }
  ]) {
    await mount(saved);
    assert.deepStrictEqual(numbers(), given);
    button('Hint').click();
    assert.strictEqual(store.hints, 1);
    press('ArrowRight', '1');
    await settle();
    assert.match(says(), saved.slips ? /^Solved with 1 mistake and 1 hint!/ : /^Solved with 1 hint!/);
  }
});

const menu = () => root.querySelector('select.base');
const choose = async (to) => { menu().value = to; menu().onchange(); await settle(); };
const EASY = without(0, 5, 10, 15);

test('the menu names the start that was set elsewhere, and the line beside it what this grid is', async () => {
  await mount({ given: EASY, grid: [1, ...EASY.slice(1)], step: 'easy', base: 'easy', slips: 0, elapsed: 0 }, { baseSudoku: 'hard' });
  assert.deepStrictEqual([menu().value, root.querySelector('.raised').textContent, store], ['hard', 'now Easy', undefined]);
  button('Hint').click();
  assert.deepStrictEqual([store.base, store.step], ['hard', 'easy']);
});

test('a grid that was put aside outlives one that is solved, and is never saved twice', async () => {
  const begun = [1, ...EASY.slice(1)];
  await mount({ given: EASY, grid: begun, step: 'easy', base: 'easy', slips: 1, hints: 0, elapsed: 7000 });
  menu().value = 'medium';
  menu().onchange(); // and closed before the new one is there
  activity.unmount();
  assert.deepStrictEqual([store.grid, store.kept], [begun, undefined]);
  await settle();

  await mount({ given: EASY, grid: begun, step: 'easy', base: 'easy', slips: 1, hints: 0, elapsed: 7000 });
  await choose('medium');
  for (let i = 0; i < 16 && store.grid; i++) press('h'); // solves it
  assert.deepStrictEqual(Object.keys(store), ['kept']);
  assert.deepStrictEqual(store.kept.easy.grid, begun);
  await mount(store, { baseSudoku: 'medium' });
  await choose('easy');
  assert.deepStrictEqual([store.grid, store.kept], [begun, undefined]);

  // Saved twice, as an early build did: the copy does not come back after a skip.
  await mount({ given: EASY, grid: begun, step: 'easy', base: 'easy', elapsed: 0, kept: { easy: { given: EASY, grid: begun, elapsed: 0 } } });
  button('Skip').click();
  await settle();
  assert.notDeepStrictEqual(store.given, EASY);
});

test('left before the first grid is there: no error, and nothing is saved over', async () => {
  // Not begun, and the start was changed elsewhere, so a new grid is on its way.
  const mounting = mount({ given: EASY, grid: [...EASY], step: 'easy', base: 'easy', slips: 0, elapsed: 0 }, { baseSudoku: 'hard' });
  activity.unmount();
  await mounting;
  assert.strictEqual(store, undefined);
});

test('several quick choices: the last one counts, and nothing that was begun is lost', async () => {
  const begun = [1, ...EASY.slice(1)];
  const other = without(1, 6, 11, 12);
  const half = other.map((n, i) => (i === 1 ? 2 : n));
  await mount({ given: EASY, grid: begun, step: 'easy', base: 'easy', elapsed: 0, kept: { medium: { given: other, grid: half, slips: 0, hints: 0, elapsed: 3000 } } });
  for (const to of ['medium', 'hard']) { menu().value = to; menu().onchange(); }
  ctx.settings.baseSudoku = 'medium'; // storage tells of the first one only now: card.js takes that over
  await settle();
  assert.deepStrictEqual([menu().value, store.base], ['hard', 'hard']);
  assert.deepStrictEqual([store.step, store.kept.easy.grid, store.kept.medium.grid], ['hard', begun, half]);
});

test('the solved look goes with the solved grid, and Enter brings the next, also from a cell', async () => {
  const given = without(15);
  const frame = () => root.querySelector('.play').classList.contains('solved');
  for (const from of [() => root, () => cells()[3]]) {
    await mount({ given, grid: given, step: 'easy', base: 'easy', slips: 0, elapsed: 0 });
    press('1');
    await settle();
    assert.ok(frame());
    assert.strictEqual(activity.onKey({ key: 'Enter', target: button('Next sudoku') }), false); // its own click does it
    assert.strictEqual(activity.onKey({ key: 'Enter', target: from() }), true);
    await settle();
    assert.ok(!frame());
    assert.ok(store.given.includes(0) && button('Skip'));
  }
});

test('pressed at once, the next one already counts the one just solved', async () => {
  const given = without(15);
  local.form = { sudoku: { up: 0, points: 2, helps: 0, at: Date.now(), usual: {}, best: {}, day: null, today: 0 } };
  await mount({ given, grid: given, step: 'easy', base: 'easy', elapsed: 0 });
  press('1', 'Enter');
  await settle();
  await settle();
  assert.strictEqual(store.step, 'easy2');
});

test('"only" is said when no other number would fit there', async () => {
  const given = without(0, 1, 4, 5, 10, 15); // 1 and 2 over 3 and 4 in the first block
  const two = given.map((n, i) => (i === 2 || i === 3 ? 0 : n));
  const fits = [1, 2, 3, 4].filter((n) => !sudoku.clashes([n, ...two.slice(1)]).includes(0));
  assert.ok(fits.length > 1, String(fits));
  const now = sudoku.hint(two, two, 0);
  assert.deepStrictEqual([now.at, now.only], [0, false]);
  await mount({ given: two, grid: two, step: 'easy', base: 'easy', elapsed: 0 });
  press('h');
  assert.strictEqual(says(), `This one is ${now.n}`);
});

test('the clock stands still while the AI asks something, also for a grid that comes then', async () => {
  const real = Date.now;
  let now = real();
  Date.now = () => now;
  try {
    await mount({ given: EASY, grid: EASY, step: 'easy', base: 'easy', elapsed: 5000 });
    const shown = () => { cells()[0].click(); return root.querySelector('.time').textContent; };
    now += 3000;
    assert.strictEqual(shown(), '8s');
    ctx.paused = true;
    activity.onPause();
    now += 60000;
    button('Skip').click(); // begun just before the question came
    await settle();
    now += 60000;
    ctx.paused = false;
    activity.onResume();
    now += 2000;
    assert.strictEqual(shown(), '2s');
  } finally { Date.now = real; }
});
