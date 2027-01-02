// Small sudokus: 4 by 4 in blocks of 2 by 2, and 6 by 6 in blocks of 3 by 2.
// A grid is a list of 16 or 36 numbers, 0 for empty.
(function (BT) {
  // From easy to hard: the size, and how many numbers are given.
  const LEVELS = {
    easy: { size: 4, clues: 8 },
    easy2: { size: 4, clues: 6 },
    medium: { size: 4, clues: 4 },
    medium2: { size: 6, clues: 20 },
    hard: { size: 6, clues: 14 },
    hard2: { size: 6, clues: 10 }
  };
  const sizeOf = (grid) => Math.sqrt(grid.length);
  const blockOf = (size) => (size === 6 ? [3, 2] : [2, 2]); // wide, high

  const boards = {};
  // For each cell, the others in its row, column and block.
  function peers(size) {
    if (boards[size]) return boards[size];
    const [wide, high] = blockOf(size);
    const at = (i) => { const r = Math.floor(i / size); const c = i % size; return [r, c, Math.floor(r / high) * high + Math.floor(c / wide)]; };
    const all = Array.from({ length: size * size }, (_, i) => at(i));
    return boards[size] = all.map((a, i) => all.flatMap((b, j) => (i !== j && a.some((x, k) => x === b[k]) ? [j] : [])));
  }

  const fits = (grid, at, n) => peers(sizeOf(grid))[at].every((i) => grid[i] !== n);
  function choices(grid, at) {
    const out = [];
    for (let n = 1; n <= sizeOf(grid); n++) if (fits(grid, at, n)) out.push(n);
    return out;
  }

  // The empty cell with the fewest choices: { i, can }, or null when it is full.
  function tightest(grid) {
    let best = null;
    grid.forEach((n, i) => {
      if (n || best?.can.length === 0) return;
      const can = choices(grid, i);
      if (!best || can.length < best.can.length) best = { i, can };
    });
    return best;
  }

  // Solutions of a grid, up to a limit.
  function count(grid, limit = 2) {
    const best = tightest(grid);
    if (!best) return 1;
    let found = 0;
    for (const n of best.can) {
      const next = [...grid];
      next[best.i] = n;
      found += count(next, limit - found);
      if (found >= limit) break;
    }
    return found;
  }

  // The grid filled in, or null when it cannot be: clashes count as well.
  function solve(grid) {
    if (clashes(grid).length) return null;
    const best = tightest(grid);
    if (!best) return grid;
    for (const n of best.can) {
      const full = solve(grid.map((old, i) => (i === best.i ? n : old)));
      if (full) return full;
    }
    return null;
  }

  // What helps next: { wrong: [cells] } while there are wrong numbers, otherwise
  // { at, n, only }: the number of one empty cell, `at` if that is one. only: no other number fits there.
  function hint(given, grid, at = -1) {
    const full = solve(grid);
    if (!full) {
      const right = solve(given);
      return right && { wrong: [...grid.keys()].filter((i) => grid[i] && grid[i] !== right[i]) };
    }
    const cell = grid[at] === 0 ? at : tightest(grid)?.i;
    return cell === undefined ? null : { at: cell, n: full[cell], only: choices(grid, cell).length === 1 };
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
  function generate(clues = 6, random = Math.random, size = 4) {
    let grid = Array(size * size).fill(0);
    const numbers = Array.from({ length: size }, (_, i) => i + 1);
    const fill = (at) => at === grid.length || shuffle(numbers, random).some((n) => {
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
  const make = (level, random = Math.random) => generate(LEVELS[level].clues, random, LEVELS[level].size);

  // Cells that repeat a number in their row, column or block.
  const clashes = (grid) => [...grid.keys()].filter((i) => grid[i] && !fits(grid, i, grid[i]));
  const solved = (grid) => grid.every(Boolean) && !clashes(grid).length;

  BT.sudoku = { LEVELS, sizeOf, blockOf, generate, make, count, clashes, solved, solve, hint };
})(globalThis.BrainTease = globalThis.BrainTease || {});
