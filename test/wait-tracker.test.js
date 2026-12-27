const { test } = require('node:test');
const assert = require('node:assert');
const { createClock } = require('./helpers/clock');
const { WaitTracker } = require('./helpers/load')('src/content/wait-tracker.js');

// events holds stages, and 'start' when the card may open.
function track({ question = false, ...options } = {}) {
  const clock = createClock();
  const events = [];
  const state = { question };
  const tracker = new WaitTracker({
    delayMs: () => 3000, clock, isQuestion: () => state.question,
    onStart: ({ reply }) => events.push(`start ${reply}`),
    onStage: (stage, { left }) => events.push(left ? `${stage}, left` : stage),
    ...options
  });
  // play('busy', 4000, 'quiet', 1000): each signal, held that long
  const play = async (...steps) => {
    for (let i = 0; i < steps.length; i += 2) {
      tracker.update(steps[i]);
      tracker.update(steps[i]); // polled again
      await clock.tick(steps[i + 1]);
    }
  };
  return { clock, events, tracker, play, state };
}

test('starts after the delay, and is ready after a quiet moment', async () => {
  const { events, play } = track();
  await play('busy', 2999);
  assert.deepStrictEqual(events, ['answering']);
  await play('busy', 1);
  assert.deepStrictEqual(events, ['answering', 'start 1']);
  await play('quiet', 799);
  assert.strictEqual(events.length, 2);
  await play('quiet', 1);
  assert.deepStrictEqual(events, ['answering', 'start 1', 'ready']);
});

test('a short reply starts nothing', async () => {
  const { events, play } = track();
  await play('busy', 2000, 'quiet', 20000);
  assert.deepStrictEqual(events, ['answering', 'ready']);
});

test('a flicker neither ends the wait nor starts a second one', async () => {
  const { events, play } = track();
  await play('busy', 4000);
  for (let i = 0; i < 5; i++) await play('quiet', 700, 'busy', 1000);
  assert.deepStrictEqual(events, ['answering', 'start 1']);
});

test('a gap when the delay runs out: starts when busy returns', async () => {
  const { events, play } = track();
  await play('busy', 2800, 'quiet', 500);
  assert.deepStrictEqual(events, ['answering']);
  await play('busy', 0);
  assert.deepStrictEqual(events, ['answering', 'start 1']);
});

test('the next reply starts again', async () => {
  const { events, play } = track();
  await play('busy', 3000, 'quiet', 800, 'busy', 3000, 'quiet', 800);
  assert.deepStrictEqual(events, ['answering', 'start 1', 'ready', 'answering', 'start 2', 'ready']);
});

test('a question card, then the same reply goes on', async () => {
  const { events, play, tracker } = track();
  // The stop button may stay up under the card: the card wins.
  await play('busy', 4000, 'asking', 299);
  assert.strictEqual(tracker.stage, 'answering');
  await play('asking', 60000);
  assert.strictEqual(tracker.stage, 'question');
  await play('busy', 3300);
  assert.deepStrictEqual(events, ['answering', 'start 1', 'question', 'answering', 'start 1']);
  await play('quiet', 800);
  assert.strictEqual(events.at(-1), 'ready');
});

test('a card that is redrawn does not end the question', async () => {
  const { events, play } = track();
  await play('busy', 4000, 'asking', 1000, 'busy', 200, 'asking', 1000, 'quiet', 2000, 'asking', 9000);
  assert.deepStrictEqual(events, ['answering', 'start 1', 'question']);
});

test('a dismissed card with nothing after it is a finished answer', async () => {
  const { events, play } = track();
  await play('busy', 4000, 'asking', 1000, 'quiet', 2999);
  assert.strictEqual(events.at(-1), 'question');
  await play('quiet', 1);
  assert.strictEqual(events.at(-1), 'ready');
});

test('a card before the delay is over starts nothing; the delay runs again after it', async () => {
  const { events, play } = track();
  await play('busy', 1000, 'asking', 20000, 'busy', 3299);
  assert.deepStrictEqual(events, ['answering', 'question', 'answering']);
  await play('busy', 1);
  assert.strictEqual(events.at(-1), 'start 1');
});

test('a question in plain text stays until a new prompt, which is a new reply', async () => {
  const { events, play, state } = track({ question: true });
  await play('busy', 4000, 'quiet', 600000);
  assert.deepStrictEqual(events, ['answering', 'start 1', 'question']);
  state.question = false;
  await play('busy', 3300, 'quiet', 800);
  assert.deepStrictEqual(events.slice(3), ['answering', 'start 2', 'ready']);
});

test('the text is read once, when a reply is done', async () => {
  let reads = 0;
  const { play } = track({ isQuestion: () => { reads++; return false; } });
  await play('busy', 4000, 'quiet', 500, 'busy', 500);
  assert.strictEqual(reads, 0);
  await play('quiet', 60000);
  assert.strictEqual(reads, 1);
});

test('going to another chat in the middle of an answer is not "ready"', async () => {
  for (const addressFirst of [true, false]) {
    const { events, tracker, play } = track();
    await play('busy', 4000);
    if (addressFirst) tracker.moved();
    await play('quiet', 100);
    if (!addressFirst) tracker.moved();
    await play('quiet', 5000);
    assert.deepStrictEqual(events, ['answering', 'start 1', 'idle, left']);
    await play('busy', 3000);
    assert.strictEqual(events.at(-1), 'start 2');
  }
});

test('an address that changes while the answer goes on is the same chat', async () => {
  const { events, tracker, play } = track();
  await play('busy', 1000);
  tracker.moved();
  await play('busy', 4000, 'quiet', 800);
  assert.deepStrictEqual(events, ['answering', 'start 1', 'ready']);
});

test('leaving a question or a finished answer', async () => {
  const text = track({ question: true });
  await text.play('busy', 4000, 'quiet', 1000);
  text.tracker.moved();
  assert.strictEqual(text.events.at(-1), 'idle, left');

  const card = track();
  await card.play('busy', 4000, 'asking', 1000);
  card.tracker.moved();
  await card.play('quiet', 800);
  assert.strictEqual(card.events.at(-1), 'idle, left');

  const ready = track();
  await ready.play('busy', 4000, 'quiet', 1000);
  ready.tracker.moved();
  assert.strictEqual(ready.tracker.stage, 'idle');
});

test('a hidden tab: late timers still give the right order', async () => {
  const { clock, events, tracker, play } = track();
  await play('busy', 1000);
  // The answer ended while the timers slept; the page is read on waking.
  tracker.update('quiet');
  clock.setNow(clock.now() + 60000);
  await clock.tick(0);
  assert.deepStrictEqual(events, ['answering', 'ready']); // no card for an answer that is there
  await play('busy', 3000, 'quiet', 800);
  assert.deepStrictEqual(events.slice(2), ['answering', 'start 2', 'ready']);
});
