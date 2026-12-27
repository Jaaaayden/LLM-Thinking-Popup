const { test } = require('node:test');
const assert = require('node:assert');
const { createClock } = require('./helpers/clock');
const { Guess } = require('./helpers/load')('src/content/guess.js');

function setup() {
  const clock = createClock();
  const page = { size: 1000, stale: 0 };
  const box = { value: 'hello', isConnected: true };
  const guess = new Guess({ now: clock.now, size: () => page.size, onStale: () => { page.stale++; } });
  // Looks every 500 ms, as the detector does, while the page grows.
  const run = async (ms, { grow = 0, busy = false } = {}) => {
    let on;
    for (let t = 0; t < ms; t += 500) { page.size += grow; on = guess.isBusy(busy); await clock.tick(500); }
    return on;
  };
  return { page, box, guess, run };
}

test('a sent prompt with no matching selector: busy while thinking and writing', async () => {
  const { page, box, guess, run } = setup();
  guess.trySend(box);
  box.value = '';
  assert.strictEqual(await run(1500), false); // the selectors get their chance
  page.size += 40; // the user's own message
  assert.strictEqual(await run(10000), true);
  assert.strictEqual(await run(20000, { grow: 30 }), true);
  assert.strictEqual(await run(3000), true); // a pause
  assert.strictEqual(await run(2000), false);
  assert.strictEqual(page.stale, 1);
});

test('stays off once a selector has matched', async () => {
  const { page, box, guess, run } = setup();
  guess.trySend(box);
  box.value = '';
  await run(500, { busy: true });
  assert.strictEqual(await run(20000, { grow: 30 }), false);
  guess.trySend({ value: 'again' });
  assert.strictEqual(await run(20000, { grow: 30 }), false);
  assert.strictEqual(page.stale, 0);
});

test('Enter that sends nothing, an empty box, and an answer that never comes', async () => {
  const { box, guess, run } = setup();
  guess.trySend(box); // the text stays in the box
  assert.strictEqual(await run(20000, { grow: 30 }), false);
  guess.trySend({ value: '  ' });
  assert.strictEqual(await run(5000), false);
  guess.trySend(box);
  box.value = '';
  assert.strictEqual(await run(40000), true);
  assert.strictEqual(await run(10000), false);
});
