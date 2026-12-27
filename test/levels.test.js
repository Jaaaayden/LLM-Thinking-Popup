// What the level games promise the card: resume, pause, progress, stats, and
// levels that never come back. The page is jsdom and the worker runs in line.
const { test, beforeEach } = require('node:test');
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
const ctx = { sounds: { play() {} }, save: (s) => { store = JSON.parse(JSON.stringify(s)); }, finished: () => finished++, started() {}, paused: false };
async function mount(id, saved = null) {
  root.replaceChildren();
  const activity = BT.activities.find((a) => a.id === id).mount(root, ctx, saved);
  await settle();
  activity.press = (...keys) => keys.forEach((key) => activity.onKey({ key, target: document.body }));
  return activity;
}
const ARROWS = (n) => ({ 1: 'ArrowRight', [-1]: 'ArrowLeft', [n]: 'ArrowDown', [-n]: 'ArrowUp' });
const keysFor = ({ size, path }) => path.slice(1).map((cell, i) => ARROWS(size)[cell - path[i]]);

beforeEach(() => { now = 1e12; made = []; store = null; stats = {}; finished = 0; ctx.paused = false; });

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
  now += 60000;
  ctx.paused = false;
  activity.onResume();
  now += 2000;
  activity.unmount();
  assert.strictEqual(store.boards.easy.elapsed, 5000);
});

test('a level that was played before is skipped', async () => {
  const [a, b, c] = ['a', 'b', 'c'].map((seed) => BT.meander.generate('easy', seed));
  made = [a, b, a, b, c];
  const activity = await mount('meander');
  assert.deepStrictEqual(store.boards.easy.level.stones, a.stones);
  activity.press(...keysFor(a), 'Enter');
  await settle();
  await settle();
  assert.deepStrictEqual(store.boards.easy.level.stones, b.stones);
  assert.deepStrictEqual(store.ahead.easy.stones, c.stones);
  activity.unmount();
});
