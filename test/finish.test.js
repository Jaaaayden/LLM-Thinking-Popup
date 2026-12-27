const { test } = require('node:test');
const assert = require('node:assert');
const { createClock } = require('./helpers/clock');
const { Finish, cardMessage } = require('./helpers/load')('src/content/finish.js');

function setup({ closes = true } = {}) {
  const clock = createClock();
  const state = { closed: 0, hidden: false, closes };
  const finish = new Finish({ clock, closes: () => state.closes, isHidden: () => state.hidden, onClose: () => { state.closed++; } });
  return { clock, state, finish };
}

test('nothing begun: closes after a moment', async () => {
  const { clock, state, finish } = setup();
  await clock.tick(60000);
  finish.ready();
  await clock.tick(2499);
  assert.strictEqual(state.closed, 0);
  await clock.tick(1);
  assert.strictEqual(state.closed, 1);
});

test('mid-puzzle: waits for the end of it, however long', async () => {
  const { clock, state, finish } = setup();
  finish.touched();
  finish.ready();
  await clock.tick(3600000);
  assert.strictEqual(state.closed, 0);
  finish.finished();
  finish.touched(); // a stray click on the solved board
  await clock.tick(1500);
  assert.strictEqual(state.closed, 1);
});

test('asking for one more keeps it open for that one', async () => {
  const { clock, state, finish } = setup();
  finish.touched();
  finish.ready();
  finish.finished();
  await clock.tick(1000);
  finish.started();
  await clock.tick(60000);
  assert.strictEqual(state.closed, 0);
  finish.finished();
  await clock.tick(1500);
  assert.strictEqual(state.closed, 1);
});

test('a touch or the pointer in the last moment holds it', async () => {
  const { clock, state, finish } = setup();
  finish.ready();
  for (let i = 0; i < 5; i++) { await clock.tick(2000); finish.noticed(); }
  assert.strictEqual(state.closed, 0);
  finish.touched();
  await clock.tick(60000);
  assert.strictEqual(state.closed, 0);
});

test('one that ended before the answer came does not count as begun', async () => {
  const { clock, state, finish } = setup();
  finish.touched();
  finish.finished();
  finish.ready();
  await clock.tick(2500);
  assert.strictEqual(state.closed, 1);
});

test('a new wait or a question stops the closing', async () => {
  const { clock, state, finish } = setup();
  finish.touched();
  finish.ready();
  finish.finished();
  finish.waiting();
  await clock.tick(60000);
  assert.strictEqual(state.closed, 0);
  assert.strictEqual(finish.progress, 'fresh');
});

test('the moment only runs out while the tab is seen', async () => {
  const { clock, state, finish } = setup();
  state.hidden = true;
  finish.ready();
  await clock.tick(60000);
  assert.strictEqual(state.closed, 0);
  state.hidden = false;
  await clock.tick(500);
  assert.strictEqual(state.closed, 1);
});

test('"stay open" never closes', async () => {
  const { clock, state, finish } = setup({ closes: false });
  finish.ready();
  finish.finished();
  await clock.tick(60000);
  assert.strictEqual(state.closed, 0);
});

test('the header names the stage and the activity\'s own unit', () => {
  const say = (o) => { const m = cardMessage({ site: 'Claude', closes: true, unit: 'puzzle', ...o }); return `${m.tone}|${m.title}|${m.note}`; };
  assert.strictEqual(say({ stage: 'answering' }), '|BrainTease|Claude is answering');
  assert.strictEqual(say({ stage: 'ready' }), 'ready|Answer ready|Closes after this puzzle');
  assert.strictEqual(say({ stage: 'ready', unit: 'video' }), 'ready|Answer ready|Closes after this video');
  assert.strictEqual(say({ stage: 'ready', unit: '' }), 'ready|Answer ready|Closes after this one');
  assert.strictEqual(say({ stage: 'ready', closing: true }), 'ready|Answer ready|Closing');
  assert.strictEqual(say({ stage: 'ready', closes: false }), 'ready|Answer ready|Stays open');
  assert.strictEqual(say({ stage: 'question' }), 'ask|Question for you|Your puzzle is paused');
  assert.strictEqual(say({ stage: 'idle', left: true }), 'left|You left that chat|Closes after this puzzle');
  assert.strictEqual(say({ stage: 'idle' }), '|BrainTease|');
});
