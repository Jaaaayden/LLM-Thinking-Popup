const { test } = require('node:test');
const assert = require('node:assert');
const { BT, checkLevels } = require('./helpers/check-levels');
const { countPaths } = require('./helpers/count-solutions');
const { reach, blocked, explore, solved, hint, nextNumber, generate } = BT.meander;

// Boards worked out by hand. Cells:  0 1 2
//                                    3 4 5
//                                    6 7 8
const snake = [0, 1, 2, 5, 4, 3, 6, 7, 8];
const board = (stones, walls = []) => ({ size: 3, stones, walls });

test('hand-checked boards: how many solutions', () => {
  // Corner to opposite corner, 3 by 3: only the two zigzags.
  assert.strictEqual(countPaths(board([0, 8])), 2);
  assert.deepStrictEqual(explore(board([0, 8]), snake).other, [0, 3, 6, 7, 4, 1, 2, 5, 8]);
  // A stone in the middle of the board is 5th in both, so it settles nothing.
  assert.strictEqual(countPaths(board([0, 4, 8])), 2);
  assert.ok(explore(board([0, 4, 8]), snake).other);
  // The top right corner before the bottom left one: only the first zigzag.
  assert.strictEqual(countPaths(board([0, 2, 6, 8])), 1);
  assert.strictEqual(explore(board([0, 2, 6, 8]), snake).other, null);
  // So does a wall that the second zigzag would cross.
  assert.strictEqual(countPaths(board([0, 8], [[0, 3]])), 1);
  assert.strictEqual(explore(board([0, 8], [[0, 3]]), snake).other, null);
  // From an edge cell nothing works: the corners outnumber the other cells.
  assert.strictEqual(countPaths(board([1, 8])), 0);
});

test('a search that gives up proves nothing', () => {
  const level = generate('medium', 'budget');
  assert.strictEqual(explore(level, level.path, 10).complete, false);
  assert.strictEqual(explore(level, level.path, 100000).complete, true);
});

test('drawing: forward, back, and round a corner', () => {
  const level = board([0, 2, 6, 8]);
  assert.deepStrictEqual(reach(level, [0], 1).path, [0, 1]);
  assert.deepStrictEqual(reach(level, [0], 2).path, [0, 1, 2]); // a straight line in one go
  assert.deepStrictEqual(reach(level, [0], 4).path, [0, 1, 4]); // the finger cut a corner
  assert.deepStrictEqual(reach(level, [0, 1, 2, 5, 4], 1).path, [0, 1]); // back to where it was
  assert.deepStrictEqual(reach(level, [0, 1, 2], 0).path, [0]);
  const path = [0, 1, 2];
  assert.strictEqual(reach(level, path, 2).path, path); // the head itself: nothing changes
  assert.deepStrictEqual(reach(level, [0], 8), { path: [0], why: 'far' });
});

test('drawing: walls and numbers out of turn stop the path', () => {
  const level = board([0, 2, 6, 8], [[1, 4]]);
  assert.strictEqual(blocked(level, [0, 1], 4), 'wall');
  assert.strictEqual(blocked(level, [0, 3, 4], 1), 'wall'); // from the other side too
  assert.deepStrictEqual(reach(level, [0], 4).path, [0, 3, 4]); // round the corner that is open
  assert.deepStrictEqual(reach(level, [0], 6), { path: [0], why: 'far' }); // 3 is on the way, 2 comes first
  assert.strictEqual(blocked(level, [0, 3], 6), 'order');
  assert.strictEqual(nextNumber(level, [0, 1, 2]), 3);
  assert.strictEqual(blocked(level, [0, 1], 0), 'used');
  // No step from the end of one row to the start of the next.
  assert.strictEqual(blocked(level, [0, 1, 2], 3), 'far');
});

test('drawing: the last number can be reached early, but that is no solution', () => {
  const level = board([0, 8]);
  const early = [0, 1, 2, 5, 8];
  assert.strictEqual(blocked(level, [0, 1, 2, 5], 8), null);
  assert.strictEqual(solved(level, early), false);
  assert.strictEqual(blocked(level, early, 7), 'end');
  assert.strictEqual(solved(level, snake), true);
});

test('hint: the next step, or back to where it went wrong', () => {
  const level = { ...board([0, 2, 6, 8]), path: snake };
  assert.deepStrictEqual(hint(level, [0, 1]), { path: [0, 1], removed: [], next: 2 });
  assert.deepStrictEqual(hint(level, [0, 1, 4, 3]), { path: [0, 1], removed: [1, 4, 3], next: 2 });
  assert.deepStrictEqual(hint(level, [0, 3]), { path: [0], removed: [0, 3], next: 1 });
});

test('the same seed gives the same level', () => {
  assert.deepStrictEqual(generate('hard', 'x 1'), generate('hard', 'x 1'));
  assert.notDeepStrictEqual(generate('hard', 'x 1').path, generate('hard', 'x 2').path);
});

for (const [difficulty, limit] of [['easy', 100], ['easy2', 150], ['medium', 100], ['medium2', 300], ['hard', 1000]]) {
  test(`1,000 ${difficulty} levels: one solution each, in the effort band, none twice`, (t) => {
    const { bad, repeats, ms } = checkLevels('meander', difficulty, 1000);
    assert.deepStrictEqual(bad, { notUnique: [], notSolution: [], effort: [] });
    assert.strictEqual(repeats, 0);
    t.diagnostic(`ms: median ${ms.median.toFixed(1)}, p99 ${ms.p99.toFixed(1)}, max ${ms.most.toFixed(1)}`);
    // Hard ones are made ahead in a worker, so only a runaway matters.
    assert.ok(ms.p99 < limit, `p99 ${ms.p99} ms`);
  });
}
