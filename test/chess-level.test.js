const { test } = require('node:test');
const assert = require('node:assert');
const load = require('./helpers/load');
const { simulate, rows, randomFrom } = require('./helpers/simulate');

const { level, choose } = load('src/activities/chess/level.js', 'src/activities/chess/choose.js');
const DAY = choose.DAY;

test('level: the Glicko-1 formula, worked out by hand', () => {
  // 1500 with a deviation of 200 solves a 1400: 63 = q * g * (1 - E) / (1/RD^2 + 1/d^2).
  const after = level.rate({ ...level.START, rating: 1500, rd: 200 }, 1400, true, 0);
  assert.ok(Math.abs(after.rating - 1563) < 4, String(after.rating));
  assert.ok(after.rd < 200);
});

test('level: a win raises, a loss lowers, a surprise moves more, and doubt returns with time', () => {
  const start = { ...level.START, rating: 1500, rd: 100, at: 1 };
  assert.ok(level.rate(start, 1300, true, 1).rating > 1500);
  assert.ok(level.rate(start, 1300, false, 1).rating < 1500);
  const gain = (puzzle) => level.rate(start, puzzle, true, 1).rating - 1500;
  assert.ok(gain(1700) > gain(1300) * 2);
  assert.ok(level.rate(start, 1300, true, 1 + 365 * DAY).rd > level.rate(start, 1300, true, 1).rd);
});

test('level: the target is won about 3 times in 4', () => {
  for (const rating of [800, 1500, 2400]) {
    const p = level.chance(rating, level.target({ ...level.START, rating }));
    assert.ok(p > 0.7 && p < 0.8, String(p));
  }
});

// Whole players, on the real puzzles. The table is printed by
// tools/simulate-level.mjs.
const PLAYERS = 30;
const players = (options) => Array.from({ length: PLAYERS }, (_, i) => simulate({ ...options, seed: i + 1 }));
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const most = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length * 0.9)];

test('simulation: linked players settle within 35 puzzles, unknown ones within 80', () => {
  for (const strength of [800, 1400, 2000, 2600]) {
    const linked = players({ strength, linked: true });
    const unknown = players({ strength });
    assert.ok(most(linked.map((p) => p.settledAfter)) <= 35, `linked ${strength}`);
    assert.ok(most(unknown.map((p) => p.settledAfter)) <= 80, `unknown ${strength}`);
    const error = mean(unknown.map((p) => Math.abs(p.levels.at(-1) - strength)));
    assert.ok(error < 75, `${strength} is off by ${error}`);
  }
});

test('simulation: once settled, 70 to 80% are solved, with every theme in turn', () => {
  for (const strength of [1000, 1500, 2200]) {
    const all = players({ strength, linked: true, puzzles: 150 });
    const solved = mean(all.map((p) => p.solved(50, 150)));
    assert.ok(solved > 0.69 && solved < 0.81, `${strength}: ${solved}`);
    assert.ok(all.every((p) => p.themes >= 15));
    // Any 16 in a row hold at least 9 different themes.
    const { log } = all[0];
    for (let i = 0; i + 16 < log.length; i++) {
      const themes = new Set(log.slice(i, i + 16).map((l) => l.theme));
      assert.ok(themes.size >= 9, `only ${themes.size} themes from puzzle ${i}`);
    }
  }
});

test('simulation: no puzzle comes back in 600, except failed ones', () => {
  const { log } = simulate({ strength: 1500, linked: true, puzzles: 600 });
  assert.strictEqual(new Set(log.map((l) => l.id)).size, 600);
});

test('a chosen difficulty stays in its band whatever the level', () => {
  const [low, high] = choose.BANDS.easier;
  const { log } = simulate({ strength: 2400, puzzles: 200, band: 'easier' });
  assert.ok(log.every((l) => l.rating >= low && l.rating < high));
});

test('a failed puzzle comes back after a day, between new ones, until it is solved', () => {
  const random = randomFrom(5);
  let now = 1e12;
  let history = choose.empty();
  const next = () => {
    const picked = choose.choose(rows, history, { target: 1300 }, now, random);
    history = choose.shown(history, picked.row, picked.again);
    return { id: picked.row[0], again: picked.again };
  };
  const failed = next().id;
  history = choose.result(history, failed, false, now);
  for (let i = 0; i < 20; i++) assert.notStrictEqual(next().id, failed);
  now += DAY + 1;
  assert.deepStrictEqual(next(), { id: failed, again: true });
  history = choose.result(history, failed, false, now); // fails again: three days
  now += DAY + 1;
  for (let i = 0; i < 5; i++) assert.notStrictEqual(next().id, failed);
  now += 2 * DAY;
  assert.strictEqual(next().id, failed);
  history = choose.result(history, failed, true, now);
  now += 100 * DAY;
  for (let i = 0; i < 20; i++) assert.notStrictEqual(next().id, failed);
  // Several failed ones do not come all at once.
  const some = [next().id, next().id, next().id];
  for (const id of some) history = choose.result(history, id, false, now);
  now += DAY + 1;
  const order = Array.from({ length: 9 }, () => next().again);
  assert.deepStrictEqual(order, [true, false, false, false, true, false, false, false, true]);
});

test('when everything near has been seen, the oldest come round first', () => {
  const few = rows.filter((r) => r[3] < 480);
  const history = { ...choose.empty(), seen: few.map((r) => r[0]) };
  const { row } = choose.choose(few, history, { target: 450 }, 0, () => 0.999);
  assert.ok(few.indexOf(row) < Math.ceil(few.length / 3));
});

test('themes have a name, and the levels 700 to 2600 have enough of them near', () => {
  for (const row of rows) assert.ok(choose.THEMES[row[4]], row[4]);
  for (let at = 700; at <= 2600; at += 50) {
    const near = rows.filter((r) => Math.abs(r[3] - level.target({ ...level.START, rating: at })) <= 50);
    assert.ok(near.length >= 150, `${near.length} at ${at}`);
    assert.ok(new Set(near.map((r) => r[4])).size >= (at < 900 ? 5 : 12), `themes at ${at}`);
  }
});
