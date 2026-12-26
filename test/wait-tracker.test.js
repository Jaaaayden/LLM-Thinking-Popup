const { test } = require('node:test');
const assert = require('node:assert');
const { createClock } = require('./helpers/clock');
const { WaitTracker } = require('./helpers/load')('src/content/wait-tracker.js');

function track(options = {}) {
  const clock = createClock();
  const events = [];
  const log = (name) => () => events.push(name);
  const tracker = new WaitTracker({
    delayMs: () => 3000, clock, onStart: log('start'), onReady: log('ready'), onStale: log('stale'), ...options
  });
  return { clock, events, tracker };
}

test('starts after the delay and ends after the debounce', async () => {
  const { clock, events, tracker } = track();
  tracker.update(true);
  await clock.tick(2999);
  assert.deepStrictEqual(events, []);
  await clock.tick(1);
  assert.deepStrictEqual(events, ['start']);
  tracker.update(false);
  await clock.tick(799);
  assert.deepStrictEqual(events, ['start']);
  await clock.tick(1);
  assert.deepStrictEqual(events, ['start', 'ready']);
});

test('a short reply shows nothing', async () => {
  const { clock, events, tracker } = track();
  tracker.update(true);
  await clock.tick(2000);
  tracker.update(false);
  await clock.tick(20000);
  assert.deepStrictEqual(events, []);
});

test('a flicker neither ends the wait nor starts a second one', async () => {
  const { clock, events, tracker } = track();
  tracker.update(true);
  await clock.tick(4000);
  for (let i = 0; i < 5; i++) {
    tracker.update(false);
    tracker.update(false); // polled again during the gap
    await clock.tick(700);
    tracker.update(true);
    await clock.tick(1000);
  }
  assert.deepStrictEqual(events, ['start']);
});

test('a gap when the delay runs out: starts when busy returns', async () => {
  const { clock, events, tracker } = track();
  tracker.update(true);
  await clock.tick(2800);
  tracker.update(false);
  await clock.tick(500);
  assert.deepStrictEqual(events, []);
  tracker.update(true);
  assert.deepStrictEqual(events, ['start']);
});

test('the next reply starts again', async () => {
  const { clock, events, tracker } = track();
  for (let i = 0; i < 2; i++) {
    tracker.update(true);
    await clock.tick(3000);
    tracker.update(false);
    await clock.tick(800);
  }
  assert.deepStrictEqual(events, ['start', 'ready', 'start', 'ready']);
});

test('a sent prompt that never turns busy is reported once', async () => {
  const { clock, events, tracker } = track();
  tracker.sent();
  await clock.tick(10000);
  tracker.sent();
  await clock.tick(20000);
  assert.deepStrictEqual(events, ['stale']);
});

test('a sent prompt that turns busy is not reported', async () => {
  const { clock, events, tracker } = track();
  tracker.sent();
  await clock.tick(1000);
  tracker.update(true);
  await clock.tick(1000);
  tracker.update(false);
  await clock.tick(20000);
  tracker.sent();
  await clock.tick(20000);
  assert.deepStrictEqual(events, []);
});
