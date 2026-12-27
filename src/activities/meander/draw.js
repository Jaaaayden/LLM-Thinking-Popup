// What a stroke does to the path. Pure: a level and a path in, a new path out.
// A path always starts on stone 1.
(function (BT) {
  const { beside, wallKey } = BT.meander;

  // The number to reach next, or 0 when all are passed.
  function nextNumber(level, path) {
    const n = level.stones.filter((cell) => path.includes(cell)).length + 1;
    return n > level.stones.length ? 0 : n;
  }

  // Why the path cannot go from its head to a cell beside it, or null.
  function blocked(level, path, to) {
    const head = path[path.length - 1];
    if (path.includes(to)) return 'used';
    if (!beside(level.size, head, to)) return 'far';
    if (level.walls.some(([a, b]) => wallKey(a, b) === wallKey(head, to))) return 'wall';
    if (!nextNumber(level, path)) return 'end';
    const number = level.stones.indexOf(to) + 1;
    return number && number !== nextNumber(level, path) ? 'order' : null;
  }

  // Goes through the cells in turn; null if one of them is blocked.
  function along(level, path, cells) {
    let out = path;
    for (const cell of cells) {
      if (blocked(level, out, cell)) return null;
      out = [...out, cell];
    }
    return out;
  }

  // Moves the head to a cell: back along the path if it is on it, else forward,
  // in a straight line or round one corner. Gives { path, why }, where `why`
  // says what was in the way.
  function reach(level, path, to) {
    const on = path.indexOf(to);
    if (on >= 0) return { path: on === path.length - 1 ? path : path.slice(0, on + 1), why: null };
    const { size } = level;
    const head = path[path.length - 1];
    const dx = (to % size) - (head % size);
    const dy = Math.floor(to / size) - Math.floor(head / size);
    const across = Array.from({ length: Math.abs(dx) }, (_, i) => (i + 1) * Math.sign(dx));
    const down = Array.from({ length: Math.abs(dy) }, (_, i) => (i + 1) * Math.sign(dy) * size);
    let ways = [];
    if (!dx || !dy) ways = [[...across, ...down]];
    else if (Math.abs(dx) === 1 && Math.abs(dy) === 1) ways = [[dx, dx + dy * size], [dy * size, dx + dy * size]];
    for (const way of ways) {
      const longer = along(level, path, way.map((d) => head + d));
      if (longer) return { path: longer, why: null };
    }
    return { path, why: blocked(level, path, to) };
  }

  const solved = (level, path) => path.length === level.size ** 2 && !nextNumber(level, path);

  // Back to the last right step, plus the next one to take.
  function hint(level, path) {
    const wrong = BT.meander.wrongFrom(level, path);
    const kept = wrong < 0 ? path : path.slice(0, wrong);
    return { path: kept, removed: wrong < 0 ? [] : path.slice(wrong - 1), next: level.path[kept.length] };
  }

  Object.assign(BT.meander, { nextNumber, blocked, reach, solved, hint });
})(globalThis.BrainTease);
