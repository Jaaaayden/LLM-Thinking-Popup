// Meander: one path from 1 to the last number that fills every cell, passes the
// numbers in order and crosses no wall. Rules and links: docs/level-games.md
//   level = { size, stones: [cell of 1, cell of 2, ...], walls: [[a, b], ...], path }
// Cells count from the top left, row by row. `path` is the only solution.
(function (BT) {
  const { seeded, below, pick, shuffle } = BT.random;

  const beside = (size, a, b) => (Math.abs(a - b) === size) || (Math.abs(a - b) === 1 && Math.floor(a / size) === Math.floor(b / size));
  const wallKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

  // For each cell, the cells one step away with no wall between.
  function neighbours({ size, walls }) {
    const closed = new Set(walls.map(([a, b]) => wallKey(a, b)));
    return Array.from({ length: size * size }, (_, at) => [at - size, at + 1, at + size, at - 1]
      .filter((to) => to >= 0 && to < size * size && beside(size, at, to) && !closed.has(wallKey(at, to))));
  }

  // Walks the board one cell at a time and knows when a position is lost.
  class Walker {
    constructor(level) {
      this.next = neighbours(level);
      this.cells = level.size * level.size;
      this.number = new Int8Array(this.cells); // 0: no stone
      level.stones.forEach((cell, i) => { this.number[cell] = i + 1; });
      this.last = level.stones.length;
      this.end = level.stones[this.last - 1];
      this.used = new Uint8Array(this.cells);
      this.free = Int8Array.from(this.next, (n) => n.length); // unused cells beside each cell
      this.path = [];
      this.reached = 0; // the highest number so far
      this.stack = new Int16Array(this.cells);
      this.seen = new Int32Array(this.cells);
      this.look = 0;
      this.push(level.stones[0]);
    }
    push(cell) {
      this.used[cell] = 1;
      this.path.push(cell);
      if (this.number[cell]) this.reached++;
      for (const n of this.next[cell]) this.free[n]--;
    }
    pop() {
      const cell = this.path.pop();
      this.used[cell] = 0;
      if (this.number[cell]) this.reached--;
      for (const n of this.next[cell]) this.free[n]++;
    }
    get head() { return this.path[this.path.length - 1]; }
    get done() { return this.path.length === this.cells; }
    // Moves the rules allow. The last number is only worth entering last.
    moves() {
      return this.next[this.head].filter((to) => !this.used[to] &&
        (!this.number[to] || (this.number[to] === this.reached + 1 && (to !== this.end || this.path.length === this.cells - 1))));
    }
    // Lost at a glance: a cell has no way in or no way out, or is cut off.
    lost() {
      const { head, used, free, next, end } = this;
      if (this.done) return false;
      let tight = 0; // cells that must be the very next one
      for (let i = 0; i < this.cells; i++) {
        if (used[i]) continue;
        const beside = next[head].includes(i);
        const ways = free[i] + (beside ? 1 : 0);
        if (ways < (i === end ? 1 : 2)) return true;
        if (beside && i !== end && free[i] === 1 && ++tight > 1) return true;
      }
      const mark = ++this.look;
      let top = 0;
      let found = 0;
      this.stack[top++] = head;
      while (top) {
        for (const n of next[this.stack[--top]]) {
          if (used[n] || this.seen[n] === mark) continue;
          this.seen[n] = mark;
          found++;
          this.stack[top++] = n;
        }
      }
      return found !== this.cells - this.path.length;
    }
  }

  // Looks through every wrong turn off `path` that is not lost at a glance.
  // Finding nothing proves that `path` is the only solution, and the number of
  // positions it took is the level's effort: how much there is to rule out.
  //   other     a second solution, or null
  //   complete  false if it gave up after `budget` positions: nothing is proved
  //   traps     steps of the path with a wrong turn that needs looking into
  function explore(level, path, budget = 5000) {
    const walker = new Walker(level);
    let effort = 0;
    let traps = 0;
    let other = null;
    const search = () => {
      if (walker.done) other = [...walker.path];
      if (other || ++effort > budget) return;
      for (const to of walker.moves()) {
        walker.push(to);
        if (!walker.lost()) search();
        walker.pop();
        if (other || effort > budget) return;
      }
    };
    // From the end back: turns near the end are the quickest to look through, and
    // a second solution mostly shows up there.
    for (const cell of path.slice(1)) walker.push(cell);
    for (let i = path.length - 1; i > 0; i--) {
      walker.pop();
      const before = effort;
      for (const to of walker.moves()) {
        if (to === path[i]) continue;
        walker.push(to);
        if (!walker.lost()) search();
        walker.pop();
        if (other || effort > budget) return { effort, traps, other, complete: !!other };
      }
      if (effort > before) traps++;
    }
    return { effort, traps, other, complete: true };
  }

  // The bands do not meet, and 6 by 6 is in all of them, so a level is hard
  // because of what it hides and not because it is big.
  const LEVELS = {
    easy: { sizes: [5, 5, 6], effort: [5, 30] },
    easy2: { sizes: [6], effort: [33, 64] },
    medium: { sizes: [6], effort: [70, 250] },
    medium2: { sizes: [6, 7], effort: [270, 560] },
    hard: { sizes: [6, 7, 7], effort: [600, 2400] }
  };

  const FEWEST = 6; // stones; with fewer, small boards start to repeat

  // A random path through every cell: start with a plain zigzag, then keep
  // joining an end to a cell beside it and cutting the loop that makes.
  function randomPath(size, random) {
    const cells = size * size;
    const next = neighbours({ size, walls: [] });
    let path = Array.from({ length: cells }, (_, i) => {
      const row = Math.floor(i / size);
      return row * size + (row % 2 ? size - 1 - (i % size) : i % size);
    });
    for (let i = 0; i < cells * 24; i++) {
      if (random() < 0.5) path.reverse();
      const cut = path.indexOf(pick(random, next[path[cells - 1]])) + 1;
      path = [...path.slice(0, cut), ...path.slice(cut).reverse()];
    }
    return path;
  }

  function generate(difficulty, seed) {
    const { sizes, effort: [low, high] } = LEVELS[difficulty];
    const random = seeded(`meander ${difficulty} ${seed}`);
    for (;;) {
      const size = pick(random, sizes);
      const path = randomPath(size, random);
      const last = path.length - 1;
      const order = [];
      path.forEach((cell, i) => { order[cell] = i; });
      const wallShare = pick(random, [0, 0.4, 0.7]);
      const target = low * (high / low) ** (random() * 0.8); // stop thinning here
      const stones = new Set([0, last]); // as steps of the path
      while (stones.size < FEWEST) stones.add(below(random, last));
      let walls = [];
      const level = () => ({ size, stones: [...stones].sort((a, b) => a - b).map((i) => path[i]), walls });

      // Rule out other solutions one at a time.
      let result;
      while ((result = explore(level(), path, high)).other || !result.complete || result.effort > high) {
        const { other } = result;
        const strayed = other ? other.filter((cell, i) => order[cell] !== i && !stones.has(order[cell])) : [];
        const steps = other ? other.slice(1).map((cell, i) => [other[i], cell]).filter(([a, b]) => Math.abs(order[a] - order[b]) > 1) : [];
        if (steps.length && (random() < wallShare || !strayed.length)) walls = [...walls, pick(random, steps)];
        else stones.add(strayed.length ? order[pick(random, strayed)] : below(random, last));
      }
      // Then take clues away while the path stays the only one.
      for (const clue of shuffle(random, [...[...stones].filter((i) => i > 0 && i < last), ...walls])) {
        if (result.effort >= target && stones.size <= size + 3) break;
        if (!Array.isArray(clue) && stones.size === FEWEST) continue;
        const before = walls;
        if (Array.isArray(clue)) walls = walls.filter((w) => w !== clue); else stones.delete(clue);
        const fewer = explore(level(), path, high);
        if (fewer.complete && !fewer.other && fewer.effort <= high) result = fewer;
        else if (Array.isArray(clue)) walls = before; else stones.add(clue);
      }
      if (result.effort < low || stones.size > size + 3) continue;
      return { ...level(), path, difficulty, effort: result.effort, traps: result.traps };
    }
  }

  // The first step where a path leaves the solution, or -1.
  const wrongFrom = (level, path) => path.findIndex((cell, i) => cell !== level.path[i]);

  BT.meander = { LEVELS, beside, wallKey, neighbours, explore, generate, wrongFrom };
})(globalThis.BrainTease);
