// What the level games promise the card: resume, pause, progress, stats, and
// levels that never come back. The page is jsdom and the worker runs in line.
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');

const { window } = new JSDOM('<main></main>', { pretendToBeVisual: true });
let now = 0;
let made = [];
let store;
let stats = {};
window.Element.prototype.setPointerCapture = () => {};
Object.assign(globalThis, {
  document: window.document,
  matchMedia: () => ({ matches: true }),
  chrome: { storage: { local: { get: async () => stats, set: async (v) => { stats = v; } } } },
  Worker: class {
    postMessage({ game, difficulty, seed }) {
      const level = made.shift() || BT[game].generate(difficulty, seed);
      queueMicrotask(() => this.onmessage?.({ data: { difficulty, level } }));
    }
    terminate() { this.onmessage = null; }
  }
});
const BT = require('./helpers/load')('src/shared/active-clock.js', 'src/shared/dom.js', 'src/shared/stats.js', 'src/activities/registry.js',
  ...['levels/random', 'levels/frame', 'meander/puzzle', 'meander/draw', 'meander/activity', 'parcels/puzzle', 'parcels/draw', 'parcels/activity']
    .map((file) => `src/activities/${file}.js`));
Date.now = () => now;

const settle = () => new Promise(setImmediate);
const root = document.querySelector('main');
let finished;
let calls;
let open = [];
const ctx = { sounds: { play() {} }, save: (s) => { store = JSON.parse(JSON.stringify(s)); }, finished: () => { finished++; calls.push('finished'); }, started: () => calls.push('started'), paused: false };
async function mount(id, saved = null) {
  root.replaceChildren();
  const activity = BT.activities.find((a) => a.id === id).mount(root, ctx, saved);
  await settle();
  open.push(activity);
  activity.press = (...keys) => keys.forEach((key) => activity.onKey({ key, target: document.body }));
  return activity;
}
const ARROWS = (n) => ({ 1: 'ArrowRight', [-1]: 'ArrowLeft', [n]: 'ArrowDown', [-n]: 'ArrowUp' });
const keysFor = ({ size, path }) => path.slice(1).map((cell, i) => ARROWS(size)[cell - path[i]]);

beforeEach(() => { now = 1e12; made = []; store = null; stats = {}; finished = 0; calls = []; ctx.paused = false; });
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
  assert.strictEqual(root.querySelector('[title="Time on this level"]').textContent, '3s'); // at once
  now += 60000;
  ctx.paused = false;
  activity.onResume();
  now += 2000;
  activity.unmount();
  assert.strictEqual(store.boards.easy.elapsed, 5000);
});

test('a level that was played before is skipped', async () => {
  const [a, b, c] = ['a', 'b', 'c'].map((seed) => BT.meander.generate('easy', seed));
  const ahead = { medium: a, hard: a }; // so that only easy ones are made
  made = [a, b, a, b, c];
  const activity = await mount('meander', { format: 1, player: 'x', made: 0, difficulty: 'easy', boards: {}, ahead, seen: [] });
  assert.deepStrictEqual(store.boards.easy.level.stones, a.stones);
  activity.press(...keysFor(a), 'Enter');
  await settle();
  await settle();
  assert.deepStrictEqual(store.boards.easy.level.stones, b.stones);
  assert.deepStrictEqual(store.ahead.easy.stones, c.stones);
  activity.unmount();
});

test('the card hears of an end, and of another level begun on purpose', async () => {
  const activity = await mount('meander');
  assert.strictEqual(BT.activities.find((a) => a.id === 'meander').unit, 'level');
  activity.press(...keysFor(store.boards.easy.level));
  await settle();
  assert.deepStrictEqual(calls, ['finished']); // it does not go on by itself
  assert.strictEqual(root.querySelector('.pad').textContent, 'Next level');
  activity.press('Enter');
  assert.deepStrictEqual(calls, ['finished', 'started']);
  await settle();
  root.querySelector('[data-level=hard]').click();
  assert.deepStrictEqual(calls, ['finished', 'started', 'started']);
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
    up: () => board.onpointerup({})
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

test('parcels: drag either way, tap to take away, tap two corners', async () => {
  made = [{ size: 3, clues: [{ cell: 0, area: 4, shape: '' }, { cell: 2, area: 3, shape: 'tall' }, { cell: 6, area: 0, shape: '' }],
    parcels: [[0, 0, 2, 2], [2, 0, 1, 3], [0, 2, 2, 1]] }];
  const activity = await mount('parcels');
  const p = pointer(3);
  const drag = (from, to) => { p.down(from); p.move(to); p.up(); };
  const says = () => root.querySelector('.status').textContent;
  drag([1.5, 1.5], [0.5, 0.5]);
  assert.deepStrictEqual(drawn(), [[0, 0, 2, 2]]);
  drag([1.5, 1.5], [1.5, 1.5]); // a tap
  assert.deepStrictEqual(drawn(), []);
  drag([0.5, 0.5], [1.5, 0.5]);
  assert.strictEqual(says(), 'The clue says 4');
  drag([2.5, 0.5], [9, 9]); // off the board: as far as the last cell
  assert.deepStrictEqual(drawn(), [[2, 0, 1, 3]]);
  for (const corner of [[0.5, 0.5], [1.5, 1.5]]) { p.down(corner); p.up(); }
  assert.deepStrictEqual(drawn(), [[2, 0, 1, 3], [0, 0, 2, 2]]);
  drag([0.5, 2.5], [1.5, 2.5]);
  assert.match(says(), /^Solved in/);
  p.down([0.5, 0.5]); // and then the board is at rest
  p.up();
  assert.match(says(), /^Solved in/);
  activity.unmount();
});
