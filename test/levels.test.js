// What the level games promise the card: resume, pause, progress, stats, and
// levels that never come back. The page is jsdom and the worker runs in line.
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');

const { window } = new JSDOM('<main></main>', { pretendToBeVisual: true });
let now = 0;
let made = [];
let store; // of this chat
let shared = {}; // of all chats: { id, data }
let stats = {};
window.Element.prototype.setPointerCapture = () => {};
Object.assign(globalThis, {
  document: window.document,
  matchMedia: () => ({ matches: true }),
  chrome: { storage: { local: { get: async () => stats, set: async (v) => { stats = { ...stats, ...v }; } } } },
  Worker: class {
    postMessage({ game, difficulty, seed }) {
      const level = made.shift() || BT[game].generate(difficulty, seed);
      queueMicrotask(() => this.onmessage?.({ data: { difficulty, level } }));
    }
    terminate() { this.onmessage = null; }
  }
});
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
const BT = require('./helpers/load')('src/card/sounds.js', 'src/shared/active-clock.js', 'src/shared/dom.js', 'src/shared/stats.js', 'src/shared/run.js', 'src/shared/ramp.js', 'src/activities/registry.js', 'src/activities/play.js',
  ...['levels/random', 'levels/frame', 'meander/puzzle', 'meander/draw', 'meander/activity', 'parcels/puzzle', 'parcels/draw', 'parcels/activity']
    .map((file) => `src/activities/${file}.js`));
Date.now = () => now;

const settle = () => new Promise(setImmediate);
const root = document.querySelector('main');
let finished;
let calls;
let open = [];
const ctx = { settings: { baseMeander: 'easy', baseParcels: 'easy', harder: false }, get shared() { return shared.data; }, saveShared: (s) => { shared.data = JSON.parse(JSON.stringify(s)); }, sounds: { play() {} }, save: (s) => { store = JSON.parse(JSON.stringify(s)); }, finished: () => { finished++; calls.push('finished'); }, started: () => calls.push('started'), paused: false };
async function mount(id, saved = null) {
  if (shared.id !== id) shared = { id, data: null };
  root.replaceChildren();
  const activity = BT.activities.find((a) => a.id === id).mount(root, ctx, saved);
  await settle();
  open.push(activity);
  activity.press = (...keys) => keys.forEach((key) => activity.onKey({ key, target: document.body }));
  return activity;
}
const ARROWS = (n) => ({ 1: 'ArrowRight', [-1]: 'ArrowLeft', [n]: 'ArrowDown', [-n]: 'ArrowUp' });
const keysFor = ({ size, path }) => path.slice(1).map((cell, i) => ARROWS(size)[cell - path[i]]);

beforeEach(() => { shared = {}; BT.settings = { save() {} }; ctx.settings.baseMeander = ctx.settings.baseParcels = 'easy'; now = 1e12; made = []; store = null; stats = {}; finished = 0; calls = []; ctx.paused = false; });
// Even after a failure, or its clock would keep the run from ending.
afterEach(() => { for (const activity of open.splice(0)) activity.unmount(); });

test('in progress only between the first stroke and the last', async () => {
  const activity = await mount('meander');
  const keys = keysFor(store.boards.easy.level);
  assert.strictEqual(activity.inProgress(), false); // looking at it is not playing
  activity.press(keys[0]);
  assert.strictEqual(activity.inProgress(), true);
  activity.press('Backspace');
  assert.strictEqual(activity.inProgress(), false);
  activity.press(...keys);
  assert.strictEqual(activity.inProgress(), false);
  assert.strictEqual(finished, 1);
  await settle();
  assert.strictEqual(stats.statsV2.solved, 1);
  activity.unmount();
});

test('the board, its undo steps and its time come back', async () => {
  for (const id of ['meander', 'parcels']) {
    let activity = await mount(id);
    const { level } = store.boards.easy;
    if (id === 'meander') activity.press(...keysFor(level).slice(0, 4)); else activity.press('Enter', 'Enter', 'h');
    now += 7000;
    activity.unmount();
    const before = store.boards.easy;
    assert.strictEqual(before.elapsed, 7000);
    now += 9e6; // hours with the card closed do not count
    activity = await mount(id, store);
    activity.unmount();
    assert.deepStrictEqual(store.boards.easy, before);
  }
});

test('the clock stands still while the AI asks something', async () => {
  const activity = await mount('parcels');
  now += 3000;
  ctx.paused = true;
  activity.onPause();
  assert.strictEqual(root.querySelector('.time').textContent, '3s'); // at once
  now += 60000;
  ctx.paused = false;
  activity.onResume();
  now += 2000;
  activity.unmount();
  assert.strictEqual(store.boards.easy.elapsed, 5000);
});

test('a level that was played before is skipped', async () => {
  const [a, b, c] = ['a', 'b', 'c'].map((seed) => BT.meander.generate('easy', seed));
  const ahead = { easy2: a, medium: a, hard: a }; // so that only easy ones are made
  made = [a, b, a, b, c];
  shared = { id: 'meander', data: { format: 2, player: 'x', made: 0, ahead, seen: [] } };
  const activity = await mount('meander');
  assert.deepStrictEqual(store.boards.easy.level.stones, a.stones);
  activity.press(...keysFor(a), 'Enter');
  await settle();
  await settle();
  assert.deepStrictEqual(store.boards.easy.level.stones, b.stones);
  assert.deepStrictEqual(shared.data.ahead.easy.stones, c.stones);
  activity.unmount();
});

test('the card hears of an end, and of another level begun on purpose', async () => {
  const activity = await mount('meander');
  assert.strictEqual(BT.activities.find((a) => a.id === 'meander').unit, 'level');
  activity.press(...keysFor(store.boards.easy.level));
  await settle();
  assert.deepStrictEqual(calls, ['finished']); // it does not go on by itself
  assert.strictEqual(root.querySelector('.controls').textContent, 'Next level');
  activity.press('Enter');
  assert.deepStrictEqual(calls, ['finished', 'started']);
  await settle();
  const base = root.querySelector('select');
  base.value = 'hard';
  base.onchange();
  assert.deepStrictEqual(calls, ['finished', 'started', 'started']);
  await settle();
  assert.strictEqual(store.step, 'hard');
});

test('a level that was not begun follows a new base, a begun one stays', async () => {
  let activity = await mount('meander');
  activity.unmount();
  ctx.settings.baseMeander = 'medium';
  activity = await mount('meander', store);
  assert.strictEqual(store.step, 'medium');
  activity.press(...keysFor(store.boards.medium.level).slice(0, 3));
  activity.unmount();
  ctx.settings.baseMeander = 'hard';
  activity = await mount('meander', store);
  assert.strictEqual(store.step, 'medium');
  activity.unmount();
});

test('quick clean solves raise the step, a hint lets it down, and the base stays', async () => {
  ctx.settings.harder = true;
  const activity = await mount('meander');
  const steps = [store.step];
  const said = [];
  for (let i = 0; i < 5; i++) {
    now += 5000;
    if (i === 4) activity.press('h');
    activity.press(...keysFor(store.boards[store.step].level).slice(store.boards[store.step].drawn.length - 1));
    await settle();
    said.push(root.querySelector('.status').textContent);
    activity.press('Enter');
    await settle(); await settle();
    steps.push(store.step);
  }
  // Three in a row for the first step up; the hint only starts the count again.
  assert.deepStrictEqual(steps, ['easy', 'easy', 'easy', 'easy2', 'easy2', 'easy2']);
  assert.match(said[0], /^Solved! 2 more in a row for Easy \+$/);
  assert.match(said[2], /^Solved! Next: Easy \+$/);
  assert.match(said[4], /^Solved with 1 hint! 3 more in a row for Medium$/);
  assert.strictEqual(root.querySelector('select').value, 'easy');
  assert.strictEqual(root.querySelector('.raised').textContent, 'now Easy +');
  assert.strictEqual(root.querySelectorAll('.pips .on').length, 0);
  assert.strictEqual(stats.run, undefined); // the streak is for chess
  const { best, usual, today } = stats.form.meander;
  assert.deepStrictEqual([best.easy, best.easy2 > 0, today], [5000, true, 5]); // with a hint is no best
  assert.ok(usual.easy2);
  ctx.settings.harder = false;
});

test('Esc drops a marked corner, and otherwise is left to the card', async () => {
  const activity = await mount('parcels');
  const escape = () => activity.onKey({ key: 'Escape', target: document.body });
  assert.strictEqual(escape(), false);
  activity.press('Enter');
  assert.strictEqual(root.querySelectorAll('.plan').length, 1);
  assert.strictEqual(escape(), true);
  assert.strictEqual(root.querySelectorAll('.plan').length, 0);
});

// A pointer over the board, in cells: [2.5, 0.5] is the middle of the third.
function pointer(size) {
  const board = root.querySelector('.level-board');
  board.getBoundingClientRect = () => ({ left: 0, top: 0, width: size * 100, height: size * 100 });
  const at = ([x, y]) => ({ button: 0, pointerId: 1, clientX: x * 100, clientY: y * 100 });
  return {
    down: (p) => board.onpointerdown(at(p)),
    move: (...points) => points.forEach((p) => board.onpointermove(at(p))),
    up: () => board.onpointerup({ pointerId: 1 })
  };
}
// 0 1 2 / 3 4 5 / 6 7 8, solved by a zigzag from the top left.
const ZIGZAG = { size: 3, stones: [0, 2, 6, 8], walls: [], path: [0, 1, 2, 5, 4, 3, 6, 7, 8] };
const drawn = () => store.boards.easy.drawn;

test('a stroke: fast, back, over old water, and off the board', async () => {
  made = [ZIGZAG];
  const activity = await mount('meander');
  const p = pointer(3);
  p.down([0.5, 0.5]);
  p.move([2.5, 0.5]); // two cells in one event
  assert.deepStrictEqual(drawn(), [0, 1, 2]);
  p.move([2.5, 1.5], [0.5, 1.5]);
  assert.deepStrictEqual(drawn(), [0, 1, 2, 5, 4, 3]);
  p.move([0.5, 0.95]); // brushes the edge of an old cell: kept
  assert.deepStrictEqual(drawn(), [0, 1, 2, 5, 4, 3]);
  p.move([-2, 1.2]); // off the board
  p.move([0.5, 1.5], [1.5, 1.5]); // back in, and one cell back along the path
  assert.deepStrictEqual(drawn(), [0, 1, 2, 5, 4]);
  p.move([1.5, 0.5]); // through the middle of an old cell: erased to there
  assert.deepStrictEqual(drawn(), [0, 1]);
  p.up();
  p.move([2.5, 0.5]); // the button is up: nothing is drawn
  assert.deepStrictEqual(drawn(), [0, 1]);
  activity.press('u'); // the whole stroke was one step
  assert.deepStrictEqual(drawn(), [0]);
  activity.unmount();
});

test('a pause in the middle of a stroke ends the stroke', async () => {
  made = [ZIGZAG];
  const activity = await mount('meander');
  const p = pointer(3);
  p.down([0.5, 0.5]);
  p.move([1.5, 0.5]);
  activity.onPause();
  p.move([2.5, 0.5]);
  assert.deepStrictEqual(drawn(), [0, 1]);
  activity.unmount();
});

test('parcels: with the keys, a new one right beside one of any size is a new one', async () => {
  made = [{ size: 2, clues: [{ cell: 0, area: 0, shape: '' }, { cell: 3, area: 2, shape: '' }, { cell: 2, area: 1, shape: '' }],
    parcels: [[0, 0, 1, 1], [1, 0, 1, 2], [0, 1, 1, 1]] }];
  const activity = await mount('parcels');
  activity.press('ArrowLeft', 'ArrowUp', 'Enter', 'Enter');
  assert.deepStrictEqual(drawn(), [[0, 0, 1, 1]]);
  activity.press('ArrowRight', 'Enter', 'ArrowDown', 'Enter');
  assert.deepStrictEqual(drawn(), [[0, 0, 1, 1], [1, 0, 1, 2]]);
  activity.press('ArrowLeft', 'Enter', 'Enter');
  assert.match(root.querySelector('.status').textContent, /^Solved/);
  activity.unmount();
});

test('parcels: drag either way, tap twice to take away, tap two corners', async () => {
  made = [{ size: 3, clues: [{ cell: 0, area: 4, shape: '' }, { cell: 2, area: 3, shape: 'tall' }, { cell: 6, area: 0, shape: '' }],
    parcels: [[0, 0, 2, 2], [2, 0, 1, 3], [0, 2, 2, 1]] }];
  const activity = await mount('parcels');
  const p = pointer(3);
  const drag = (from, to) => { p.down(from); p.move(to); p.up(); };
  const says = () => root.querySelector('.status').textContent;
  drag([1.5, 1.5], [0.5, 0.5]);
  assert.deepStrictEqual(drawn(), [[0, 0, 2, 2]]);
  drag([0.5, 0.5], [1.5, 1.5]); // the same once more
  assert.deepStrictEqual(drawn(), [[0, 0, 2, 2]]);
  drag([1.5, 1.5], [1.5, 1.5]); // a tap picks it, also the one just drawn
  assert.deepStrictEqual(drawn(), [[0, 0, 2, 2]]);
  drag([1.5, 1.5], [1.5, 1.5]);
  assert.deepStrictEqual(drawn(), []);
  drag([0.5, 0.5], [1.5, 0.5]);
  assert.strictEqual(says(), 'The clue says 4. Drag on, or tap it to clear');
  drag([2.5, 0.5], [9, 9]); // off the board: as far as the last cell
  assert.deepStrictEqual(drawn(), [[2, 0, 1, 3]]);
  for (const corner of [[0.5, 0.5], [1.5, 1.5]]) { p.down(corner); p.up(); }
  assert.deepStrictEqual(drawn(), [[2, 0, 1, 3], [0, 0, 2, 2]]);
  drag([0.5, 2.5], [1.5, 2.5]);
  assert.match(says(), /^Solved/);
  p.down([0.5, 0.5]); // and then the board is at rest
  p.up();
  assert.match(says(), /^Solved/);
  activity.unmount();
});

test('parcels: from the middle to both sides, in one stroke or in two', async () => {
  // The middle row is one parcel of 3, and so are the other two.
  const rows = () => ({ size: 3, clues: [{ cell: 1, area: 3, shape: 'wide' }, { cell: 4, area: 3, shape: 'wide' }, { cell: 6, area: 0, shape: '' }],
    parcels: [[0, 0, 3, 1], [0, 1, 3, 1], [0, 2, 3, 1]] });
  made = [rows(), rows()];
  const activity = await mount('parcels');
  const p = pointer(3);
  const stroke = (...cells) => { p.down(cells[0]); p.move(...cells.slice(1)); p.up(); };
  const says = () => root.querySelector('.status').textContent;
  const plan = () => root.querySelector('.plan');
  const [undo, clear] = ['Undo', 'Clear'].map((name) => [...root.querySelectorAll('button')].find((b) => b.textContent === name));
  stroke([1.5, 1.5], [0.5, 1.5], [1.5, 1.5], [2.5, 1.5]);
  assert.deepStrictEqual(drawn(), [[0, 1, 3, 1]]);

  stroke([1.5, 0.5], [0.5, 0.5]); // let go halfway: it stays, dashed
  assert.deepStrictEqual(drawn(), [[0, 1, 3, 1]]);
  assert.ok(plan() && !plan().classList.contains('fits'));
  assert.match(says(), /^The clue says 3\. Drag on/);
  stroke([1.5, 0.5], [2.5, 0.5]); // and goes on from there
  assert.deepStrictEqual(drawn(), [[0, 1, 3, 1], [0, 0, 3, 1]]);
  assert.strictEqual(plan(), null);

  // A parcel taken by its side gets smaller, and one Undo brings it back.
  stroke([2.5, 0.5], [1.5, 0.5]);
  assert.deepStrictEqual([drawn(), !!plan()], [[[0, 1, 3, 1]], true]);
  undo.click();
  assert.deepStrictEqual([drawn(), !!plan()], [[[0, 1, 3, 1], [0, 0, 3, 1]], false]);

  // A tap clears a draft, and so do Undo, Clear and Esc, without touching the rest.
  for (const drop of [() => stroke([1.5, 2.5]), () => undo.click(), () => activity.press('Escape')]) {
    stroke([1.5, 2.5], [2.5, 2.5]);
    assert.match(says(), /^No clue in it\. Drag on/);
    assert.strictEqual(undo.disabled, false);
    drop();
    assert.deepStrictEqual([drawn(), plan()], [[[0, 1, 3, 1], [0, 0, 3, 1]], null]);
  }
  stroke([1.5, 2.5], [2.5, 2.5]);
  clear.click();
  assert.deepStrictEqual([drawn(), plan()], [[], null]);
  activity.unmount();
});

test('parcels: a draft and two taps, and a new one on another clue', async () => {
  made = [{ size: 3, clues: [{ cell: 0, area: 4, shape: '' }, { cell: 2, area: 3, shape: 'tall' }, { cell: 6, area: 0, shape: '' }],
    parcels: [[0, 0, 2, 2], [2, 0, 1, 3], [0, 2, 2, 1]] }];
  const activity = await mount('parcels');
  const p = pointer(3);
  const tap = (at) => { p.down(at); p.up(); };
  p.down([0.5, 0.5]); p.move([1.5, 0.5]); p.up();
  tap([1.5, 1.5]); // right beside the draft: it takes that cell in
  assert.deepStrictEqual(drawn(), [[0, 0, 2, 2]]);
  activity.unmount();
});

// Three rows of three, with a real pointer.
async function rows(level = { size: 3, clues: [{ cell: 1, area: 3, shape: 'wide' }, { cell: 4, area: 3, shape: 'wide' }, { cell: 6, area: 0, shape: '' }],
  parcels: [[0, 0, 3, 1], [0, 1, 3, 1], [0, 2, 3, 1]] }) {
  made = [level, level];
  const activity = await mount('parcels');
  const p = pointer(3);
  return {
    activity, p, stroke: (...cells) => { p.down(cells[0]); p.move(...cells.slice(1)); p.up(); },
    cancel: () => root.querySelector('.level-board').onpointercancel({ pointerId: 1 }),
    undo: () => [...root.querySelectorAll('button')].find((b) => b.textContent === 'Undo').click(),
    says: () => root.querySelector('.status').textContent, plan: () => root.querySelector('.plan')
  };
}
const TOP = [0, 0, 3, 1];
const MIDDLE = [0, 1, 3, 1];

test('parcels: Undo takes back one thing at a time, also around a parcel made smaller', async () => {
  const { activity, stroke, undo, plan } = await rows();
  stroke([0.5, 0.5], [2.5, 0.5]);
  stroke([0.5, 1.5], [2.5, 1.5]);
  stroke([2.5, 1.5], [1.5, 1.5]); // smaller: a draft
  stroke([1.5, 1.5], [2.5, 1.5]); // and back
  assert.deepStrictEqual(drawn(), [TOP, MIDDLE]);
  stroke([1.5, 2.5]); // only a corner
  undo();
  assert.deepStrictEqual(drawn(), [TOP, MIDDLE]);
  stroke([2.5, 1.5], [1.5, 1.5]);
  stroke([1.5, 1.5], [1.5, 2.5]); // still none that fits
  assert.ok(plan());
  activity.press('Backspace');
  assert.deepStrictEqual([drawn(), plan()], [[TOP, MIDDLE], null]);
});

test('parcels: a cancelled pointer, a pause and another visit keep the draft', async () => {
  const { activity, p, stroke, cancel, undo, plan, says } = await rows();
  stroke([0.5, 0.5], [2.5, 0.5]);
  stroke([2.5, 0.5], [1.5, 0.5]); // it was a parcel
  p.down([1.5, 0.5]); p.move([2.5, 0.5]);
  root.querySelector('.level-board').onpointerdown({ button: 0, pointerId: 2, clientX: 150, clientY: 250 }); // another finger
  root.querySelector('.level-board').onpointerup({ pointerId: 2 });
  assert.ok(plan().classList.contains('fits'));
  cancel();
  assert.ok(plan() && !plan().classList.contains('fits'));
  assert.strictEqual(says(), '');
  ctx.paused = true; activity.onPause(); ctx.paused = false; activity.onResume();
  assert.ok(plan());
  const kept = store;
  activity.unmount();
  open = [];
  await mount('parcels', kept);
  assert.ok(root.querySelector('.plan'));
  [...root.querySelectorAll('button')].find((b) => b.textContent === 'Undo').click();
  assert.deepStrictEqual([drawn(), root.querySelector('.plan')], [[TOP], null]);
});

test('parcels: a parcel beside a draft is still a parcel: a tap takes it away, a drag moves its side', async () => {
  const level = { size: 3, clues: [{ cell: 0, area: 3, shape: '' }, { cell: 2, area: 0, shape: '' }, { cell: 6, area: 0, shape: '' }], parcels: [[0, 0, 1, 2], [1, 0, 2, 3], [0, 2, 1, 1]] };
  const { stroke, plan } = await rows(level);
  const both = () => { stroke([2.5, 0.5], [1.5, 0.5]); stroke([0.5, 0.5], [0.5, 1.5]); assert.ok(plan()); };
  both();
  stroke([1.5, 0.5]); // the first tap picks it
  assert.deepStrictEqual(drawn(), [[1, 0, 2, 1]]);
  stroke([1.5, 0.5]);
  assert.deepStrictEqual(drawn(), []);
  both();
  stroke([1.5, 0.5], [1.5, 1.5]);
  assert.deepStrictEqual(drawn(), [[1, 0, 2, 2]]);
});

test('parcels: a tap goes on with the parcel tapped before, as a drag from it does', async () => {
  // A column with "?" at its foot, a row of 3 next to it, and the rest.
  const level = { size: 3, clues: [{ cell: 3, area: 0, shape: '' }, { cell: 1, area: 2, shape: '' }, { cell: 8, area: 0, shape: '' }], parcels: [[0, 0, 1, 3], [1, 0, 2, 1], [1, 1, 2, 2]] };
  const { activity, stroke, undo, says } = await rows(level);
  stroke([0.5, 0.5]);
  stroke([0.5, 1.5]); // two taps, and it fits already
  assert.deepStrictEqual(drawn(), [[0, 0, 1, 2]]);
  stroke([0.5, 2.5]); // the tap right under it
  assert.deepStrictEqual(drawn(), [[0, 0, 1, 3]]);
  undo();
  assert.deepStrictEqual(drawn(), [[0, 0, 1, 2]]);
  stroke([1.5, 0.5], [2.5, 0.5]); // another one in between
  assert.strictEqual(root.querySelector('.picked'), null);
  stroke([0.5, 0.5]);
  assert.match(says(), /^Tap a cell to stretch it/);
  assert.ok(root.querySelector('.picked'));
  activity.press('Escape'); // lets go of it
  assert.strictEqual(root.querySelector('.picked'), null);
  stroke([0.5, 0.5]);
  stroke([0.5, 2.5]);
  assert.deepStrictEqual(drawn(), [[1, 0, 2, 1], [0, 0, 1, 3]]);
  stroke([2.5, 2.5]); // it cannot go there: a new one begins
  assert.deepStrictEqual(drawn().length, 2);
  stroke([1.5, 1.5]);
  assert.match(says(), /^Solved/);
});

test('parcels: a stroke over parcels that are there keeps to what is free, if that fits', async () => {
  // The left column is free, with one clue; the other two are filled.
  const level = { size: 3, clues: [{ cell: 3, area: 0, shape: '' }, { cell: 1, area: 0, shape: '' }, { cell: 5, area: 0, shape: '' }], parcels: [[0, 0, 1, 3], [1, 0, 1, 3], [2, 0, 1, 3]] };
  const { p, stroke, plan } = await rows(level);
  stroke([1.5, 0.5], [1.5, 2.5]);
  p.down([0.5, 0.5]); p.move([1.5, 2.5]);
  assert.ok(plan().classList.contains('fits')); // seen before letting go
  p.up();
  assert.deepStrictEqual(drawn(), [[1, 0, 1, 3], [0, 0, 1, 3]]);
});

test('parcels: a draft that was cleared does not come back with the next visit', async () => {
  const { activity, stroke, undo, plan } = await rows();
  for (const clear of [undo, () => activity.press('Escape'), () => [...root.querySelectorAll('button')].find((b) => b.textContent === 'Clear').click()]) {
    stroke([1.5, 0.5], [0.5, 0.5]);
    assert.ok(plan() && store.boards.easy.kept);
    clear();
    assert.deepStrictEqual([plan(), store.boards.easy.kept], [null, null]);
  }
});
