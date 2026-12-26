// 4x4 sudoku: each row, column and 2x2 block holds 1 to 4 once.
// A grid is 16 numbers, 0 for empty.
(function (BT) {
  const UNITS = [];
  for (let i = 0; i < 4; i++) {
    UNITS.push([0, 1, 2, 3].map((j) => i * 4 + j), [0, 1, 2, 3].map((j) => j * 4 + i));
    const corner = (i >> 1) * 8 + (i % 2) * 2;
    UNITS.push([corner, corner + 1, corner + 4, corner + 5]);
  }

  const fits = (grid, at, n) => UNITS.every((u) => !u.includes(at) || !u.some((i) => i !== at && grid[i] === n));

  // Solutions of a grid, up to a limit.
  function count(grid, limit = 2) {
    const at = grid.indexOf(0);
    if (at < 0) return 1;
    let found = 0;
    for (let n = 1; n <= 4 && found < limit; n++) {
      if (!fits(grid, at, n)) continue;
      const next = [...grid];
      next[at] = n;
      found += count(next, limit - found);
    }
    return found;
  }

  function shuffle(list, random) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // A grid with exactly one solution and at least `clues` numbers.
  function generate(clues = 6, random = Math.random) {
    let grid = Array(16).fill(0);
    const fill = (at) => at === 16 || shuffle([1, 2, 3, 4], random).some((n) => {
      if (!fits(grid, at, n)) return false;
      grid[at] = n;
      if (fill(at + 1)) return true;
      grid[at] = 0;
      return false;
    });
    fill(0);
    for (const at of shuffle(grid.keys(), random)) {
      if (grid.filter(Boolean).length <= clues) break;
      const fewer = [...grid];
      fewer[at] = 0;
      if (count(fewer) === 1) grid = fewer;
    }
    return grid;
  }

  // Cells that repeat a number in their row, column or block.
  const clashes = (grid) => [...grid.keys()].filter((i) => grid[i] && !fits(grid, i, grid[i]));
  const solved = (grid) => grid.every(Boolean) && !clashes(grid).length;

  BT.sudoku = { generate, count, clashes, solved };
})(globalThis.BrainTease = globalThis.BrainTease || {});
