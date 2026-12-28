const { test } = require('node:test');
const assert = require('node:assert');
const { cardRect } = require('./helpers/load')('src/content/card-rect.js');

const VIEW = { width: 1280, height: 800 };
const RECT = { left: 100, top: 100, width: 360, height: 500 };

test('a place is kept relative to the nearest edges', () => {
  const rect = { left: 900, top: 280, width: 360, height: 500 };
  const place = cardRect.toPlace(rect, VIEW);
  assert.deepStrictEqual(cardRect.fromPlace(place, VIEW), rect);
  const bigger = cardRect.fromPlace(place, { width: 1920, height: 1080 });
  assert.strictEqual(1920 - bigger.left - bigger.width, 20);
  assert.strictEqual(1080 - bigger.top - bigger.height, 20);
});

test('the card stays inside a small window', () => {
  const rect = cardRect.fromPlace(cardRect.DEFAULT_PLACE, { width: 320, height: 400 });
  assert.ok(rect.left >= 0 && rect.top >= 0 && rect.left + rect.width <= 320 && rect.top + rect.height <= 400);
});

test('each corner resizes and leaves the opposite one alone', () => {
  assert.deepStrictEqual(cardRect.resize(RECT, 'br', 40, 20, VIEW), { left: 100, top: 100, width: 400, height: 520 });
  assert.deepStrictEqual(cardRect.resize(RECT, 'tl', -40, -20, VIEW), { left: 60, top: 80, width: 400, height: 520 });
  assert.deepStrictEqual(cardRect.resize(RECT, 'tr', 40, -20, VIEW), { left: 100, top: 80, width: 400, height: 520 });
  assert.deepStrictEqual(cardRect.resize(RECT, 'bl', -40, 20, VIEW), { left: 60, top: 100, width: 400, height: 520 });
});

test('resizing stops at the minimum and at the window edge', () => {
  const small = cardRect.resize(RECT, 'tl', 900, 900, VIEW);
  assert.deepStrictEqual([small.width, small.height, small.left + small.width], [280, 360, 460]);
  const large = cardRect.resize(RECT, 'br', 5000, 5000, VIEW);
  assert.deepStrictEqual([large.left + large.width, large.top + large.height], [1280, 800]);
});
