const { test } = require('node:test');
const assert = require('node:assert');
const { BT, checkLevels } = require('./helpers/check-levels');
const { countCuts } = require('./helpers/count-solutions');
const { between, check, place, remove, solved, hint, solve, measure, generate, at } = BT.parcels;

// Cells:  0 1 2
//         3 4 5
//         6 7 8
const clue = (cell, area = 0, shape = '') => ({ cell, area, shape });
const board = (...clues) => ({ size: 3, clues });

test('hand-checked boards: how many solutions', () => {
  const both = (level) => [solve(level).length, countCuts(level)];
  // Three rows of 3: from clues in one column, or three columns otherwise.
  assert.deepStrictEqual(both(board(clue(0, 3), clue(3, 3), clue(6, 3))), [1, 1]);
  // Clues on the diagonal: rows or columns.
  assert.deepStrictEqual(both(board(clue(0, 3), clue(4, 3), clue(8, 3))), [2, 2]);
  assert.deepStrictEqual(both(board(clue(0, 3, 'wide'), clue(4, 3), clue(8, 3))), [1, 1]);
  // One clue that says nothing takes the whole board.
  assert.deepStrictEqual(both(board(clue(4))), [1, 1]);
  assert.deepStrictEqual(both(board(clue(4, 0, 'wide'))), [0, 0]);
  // 4 + 4 leaves a cell over.
  assert.deepStrictEqual(both(board(clue(0, 4), clue(8, 4))), [0, 0]);
  // A square of 4 in the corner, the L around it cut one way or the other.
  assert.deepStrictEqual(both(board(clue(0, 4, 'square'), clue(2), clue(6))), [2, 2]);
  assert.deepStrictEqual(both(board(clue(0, 4, 'square'), clue(2, 3), clue(6))), [1, 1]);
});

test('measuring settles a board only when it has one solution', () => {
  assert.strictEqual(measure(board(clue(0, 3), clue(4, 3), clue(8, 3))), null);
  assert.ok(measure(board(clue(0, 3, 'wide'), clue(4, 3), clue(8, 3))).effort > 0);
});

test('drawing: a rectangle from any two corners', () => {
  for (const [a, b] of [[1, 5], [5, 1], [2, 4], [4, 2]]) assert.deepStrictEqual(between(3, a, b), [1, 0, 2, 2]);
  assert.deepStrictEqual(between(3, 4, 4), [1, 1, 1, 1]);
});

test('drawing: what is wrong with a rectangle', () => {
  const level = board(clue(0, 4), clue(2, 3, 'tall'), clue(6, 0, 'wide'));
  assert.strictEqual(check(level, [0, 0, 2, 2]), 'fits');
  assert.strictEqual(check(level, [0, 0, 2, 1]), 'size');
  assert.strictEqual(check(level, [1, 1, 1, 1]), 'none');
  assert.strictEqual(check(level, [0, 0, 3, 1]), 'many');
  assert.strictEqual(check(level, [2, 0, 1, 3]), 'fits');
  assert.strictEqual(check(level, [0, 2, 1, 1]), 'shape');
});

test('drawing: a parcel replaces what it covers, and a wrong one is not kept', () => {
  const level = board(clue(0), clue(2), clue(6));
  const drawn = [[0, 0, 2, 2], [2, 0, 1, 3]];
  assert.deepStrictEqual(place(level, drawn, [0, 1, 3, 2]), [[0, 1, 3, 2]]);
  assert.strictEqual(place(level, drawn, [0, 0, 3, 3]), drawn);
  assert.deepStrictEqual(remove(drawn, at(level, drawn, 4)), [[2, 0, 1, 3]]);
  assert.strictEqual(solved(level, drawn), false);
  assert.strictEqual(solved(level, [...drawn, [0, 2, 2, 1]]), true);
});

test('hint: crosses out wrong parcels and names one that can be settled', () => {
  const level = { ...board(clue(0, 4), clue(2, 3), clue(6)), parcels: [[0, 0, 2, 2], [2, 0, 1, 3], [0, 2, 2, 1]] };
  const right = [[0, 0, 2, 2]];
  const first = hint(level, right);
  assert.deepStrictEqual([first.drawn, first.removed, first.sure], [right, [], true]);
  const wrong = [[0, 1, 1, 2]];
  assert.deepStrictEqual(hint(level, wrong).removed, wrong);
  assert.deepStrictEqual(hint(level, wrong).drawn, []);
});

test('hints alone lead to the solution', () => {
  for (const difficulty of ['easy', 'medium', 'hard']) {
    const level = generate(difficulty, 'hints');
    let drawn = [];
    while (!solved(level, drawn)) drawn = place(level, drawn, level.parcels[hint(level, drawn).next]);
    assert.strictEqual(drawn.length, level.parcels.length);
  }
});

test('the same seed gives the same level', () => {
  assert.deepStrictEqual(generate('hard', 'x 1'), generate('hard', 'x 1'));
});

for (const [difficulty, limit] of [['easy', 100], ['medium', 100], ['hard', 1000]]) {
  test(`1,000 ${difficulty} levels: one solution each, in the effort band, none twice`, (t) => {
    const { bad, repeats, ms } = checkLevels('parcels', difficulty, 1000);
    assert.deepStrictEqual(bad, { notUnique: [], notSolution: [], effort: [] });
    assert.strictEqual(repeats, 0);
    t.diagnostic(`ms: median ${ms.median.toFixed(1)}, p99 ${ms.p99.toFixed(1)}, max ${ms.most.toFixed(1)}`);
    assert.ok(ms.p99 < limit, `p99 ${ms.p99} ms`);
  });
}

// Cells of a 5 x 5 board, row by row: 10 to 14 is the middle row.
const five = (...clues) => ({ size: 5, clues });
const made = (level, path, base) => BT.parcels.stroke(level, base || null, path).rect;

test('a stroke grows over all it passes, first one way and then the other', () => {
  const level = five(clue(12, 5), clue(0, 1));
  assert.deepStrictEqual(made(level, [12, 11, 10]), [0, 2, 3, 1]);
  assert.deepStrictEqual(made(level, [12, 11, 10, 11, 12, 13, 14]), [0, 2, 5, 1]);
  assert.deepStrictEqual(made(level, [12, 13, 14, 13, 12, 11, 10]), [0, 2, 5, 1]);
  // Up and down as well, and both at once.
  assert.deepStrictEqual(made(five(clue(12)), [12, 7, 2, 7, 12, 17, 22]), [2, 0, 1, 5]);
  assert.deepStrictEqual(made(five(clue(12, 9)), [12, 6, 12, 18]), [1, 1, 3, 3]);
  // A fast mouse skips cells.
  assert.deepStrictEqual(made(level, [12, 10, 14]), [0, 2, 5, 1]);
});

test('coming back in shrinks it, and shows how far it has been', () => {
  const { stroke } = BT.parcels;
  const level = five(clue(10, 2));
  assert.deepStrictEqual(stroke(level, null, [10, 11, 12, 11]), { rect: [0, 2, 2, 1], all: [0, 2, 3, 1] });
  // One cell too far on the first side does not spoil the other corner.
  assert.deepStrictEqual(made(five(clue(12, 4)), [12, 7, 12, 17, 18]), [2, 2, 2, 2]);
});

test('a stroke that begins in a parcel moves its nearest side', () => {
  const level = five(clue(11));
  const base = [0, 2, 3, 1]; // cells 10, 11, 12
  assert.deepStrictEqual(made(level, [12, 13], base), [0, 2, 4, 1]);
  assert.deepStrictEqual(made(level, [12, 11], base), [0, 2, 2, 1]);
  assert.deepStrictEqual(made(level, [10, 11], base), [1, 2, 2, 1]);
  assert.deepStrictEqual(made(level, [11, 16], base), [0, 2, 3, 2]); // the middle: only out
  assert.deepStrictEqual(made(level, [10, 11, 12, 13], base), [0, 2, 4, 1]); // right across: it was meant to grow
  assert.deepStrictEqual(made(level, [13, 14], base), [0, 2, 5, 1]); // from right beside it
});

test('any rectangle can be made from any of its cells in one stroke', () => {
  const random = BT.random.seeded('strokes');
  const pick = (n) => Math.floor(random() * n);
  for (let i = 0; i < 2000; i++) {
    const [left, top] = [pick(5), pick(5)];
    const [w, h] = [1 + pick(5 - left), 1 + pick(5 - top)];
    const at = (x, y) => (top + y) * 5 + left + x;
    // Start anywhere inside, go to one corner and then to the opposite one.
    const [x, y] = [pick(w), pick(h)];
    const [cx, cy] = [pick(2) * (w - 1), pick(2) * (h - 1)];
    const path = [at(x, y), at(cx, cy), at(w - 1 - cx, h - 1 - cy)];
    const level = five({ cell: at(pick(w), pick(h)), area: w * h, shape: '' });
    assert.deepStrictEqual(made(level, path), [left, top, w, h], path.join());
  }
});
