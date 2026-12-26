const { test } = require('node:test');
const assert = require('node:assert');
const { stats, ActiveClock } = require('./helpers/load')('src/shared/stats.js', 'src/shared/active-clock.js');

const day = (n, hour = 12) => new Date(2026, 5, n, hour);
const active = (...days) => days.reduce((s, d) => stats.touchDay(s, d), stats.empty());

test('the average is time per solve', () => {
  let s = stats.addSolve(stats.empty(), 10000, 1);
  s = stats.addSolve(s, 20000, 2);
  assert.strictEqual(stats.average(s), 15000);
  assert.strictEqual(s.best, 2);
  assert.strictEqual(stats.average(stats.empty()), 0);
});

test('streak: days in a row count once each', () => {
  assert.strictEqual(active(day(14), day(15), day(15), day(16)).streak, 3);
});

test('streak: a missed day starts again', () => {
  const s = active(day(14), day(15));
  assert.strictEqual(stats.currentStreak(s, day(16)), 2);
  assert.strictEqual(stats.currentStreak(s, day(17)), 0);
  assert.strictEqual(stats.touchDay(s, day(17)).streak, 1);
});

test('streak: days are local, also across midnight, months and DST', () => {
  const zone = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  try {
    assert.strictEqual(active(day(14, 10), day(14, 22)).streak, 1); // 22:00 is the 15th in UTC
    assert.strictEqual(active(new Date(2026, 5, 30, 23, 59), new Date(2026, 6, 1, 0, 1)).streak, 2);
    assert.strictEqual(active(new Date(2026, 2, 7, 12), new Date(2026, 2, 8, 12), new Date(2026, 2, 9, 0, 30)).streak, 3);
    assert.strictEqual(active(new Date(2026, 9, 31, 12), new Date(2026, 10, 1, 12), new Date(2026, 10, 2, 23, 30)).streak, 3);
  } finally {
    if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
  }
});

test('two quick updates both count', async () => {
  const store = {};
  globalThis.chrome = { storage: { local: {
    get: async () => structuredClone(store),
    set: async (values) => { await null; Object.assign(store, values); }
  } } };
  const add = (s) => stats.addSolve(s, 1000, 1);
  await Promise.all([stats.update(add), stats.update(add), stats.update(add)]);
  assert.strictEqual(store[stats.KEY].solved, 3);
});

test('the clock caps a long gap and stops while paused', () => {
  let now = 0;
  const clock = new ActiveClock({ now: () => now, elapsed: 5000 });
  now += 10000;
  clock.touch();
  assert.strictEqual(clock.read(), 15000);
  now += 3600000;
  assert.strictEqual(clock.read(), 15000 + 120000);
  clock.pause();
  now += 60000;
  clock.resume();
  now += 1000;
  assert.strictEqual(clock.read(), 136000);
});
