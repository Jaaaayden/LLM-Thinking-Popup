const { test } = require('node:test');
const assert = require('node:assert');
const { settings } = require('./helpers/load')('src/shared/settings.js');

test('a delay from the old slider becomes the nearest choice', () => {
  const delays = [0, 1, 2, 3, 4, 7, 8, 15].map((startDelay) => settings.fromStored({ startDelay }).startDelay);
  assert.deepStrictEqual(delays, [0, 0, 3, 3, 3, 5, 10, 10]);
  assert.strictEqual(settings.fromStored({}).startDelay, 3);
});

test('a stored choice wins over the new defaults', () => {
  assert.deepStrictEqual([settings.fromStored({}).onReady, settings.fromStored({ onReady: 'stay' }).onReady], ['close', 'stay']);
  assert.strictEqual(settings.fromStored({}).view, 'small');
});
