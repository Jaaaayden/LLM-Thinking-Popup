// Parcels: cut the board into rectangles, each around exactly one clue. A clue
// gives the size, the shape, both or neither. Rules and links: docs/level-games.md
//   level = { size, clues: [{ cell, area, shape }], parcels: [[left, top, width, height], ...] }
// area is 0 and shape is '' where the clue does not say. parcels[i] belongs to
// clues[i], and together they are the only solution.
(function (BT) {
  const { seeded, below, pick, shuffle } = BT.random;

  const shapeOf = ([, , w, h]) => (w === h ? 'square' : w > h ? 'wide' : 'tall');
  const holds = ([left, top, w, h], size, cell) => {
    const x = cell % size;
    const y = Math.floor(cell / size);
    return x >= left && x < left + w && y >= top && y < top + h;
  };
  const suits = (clue, rect) => (!clue.area || clue.area === rect[2] * rect[3]) && (!clue.shape || clue.shape === shapeOf(rect));

  // Sets of cells as two 30-bit halves, for boards of up to 60 cells.
  const only = (cell) => (cell < 30 ? [1 << cell, 0] : [0, 1 << (cell - 30)]);
  function cover([left, top, w, h], size) {
    let low = 0;
    let high = 0;
    for (let y = top; y < top + h; y++) {
      for (let x = left; x < left + w; x++) {
        const [a, b] = only(y * size + x);
        low |= a;
        high |= b;
      }
    }
    return { low, high };
  }
  const boards = {};
  const everyCell = (size) => boards[size] ||= cover([0, 0, size, size], size);
  const meet = (p, q) => ((p.low & q.low) | (p.high & q.high)) !== 0;

  // For each clue, every rectangle that suits it and holds no other clue.
  function options({ size, clues }) {
    return clues.map((clue) => {
      const x = clue.cell % size;
      const y = Math.floor(clue.cell / size);
      const out = [];
      for (let left = 0; left <= x; left++) {
        for (let top = 0; top <= y; top++) {
          for (let w = x - left + 1; left + w <= size; w++) {
            for (let h = y - top + 1; top + h <= size; h++) {
              const rect = [left, top, w, h];
              if (suits(clue, rect) && clues.every((c) => c === clue || !holds(rect, size, c.cell))) out.push({ rect, ...cover(rect, size) });
            }
          }
        }
      }
      return out;
    });
  }

  // One piece of reasoning. Removes options from `left` and says which kind it
  // was, or 'stuck' if there is none, or 'dead' if the board cannot be filled.
  //   single  a clue has one option, so no other parcel may touch it
  //   reach   only one clue can reach a cell, so its parcel covers that cell
  //   share   all options of a clue cover a cell, so no other parcel may
  function reason(size, left) {
    if (left.some((list) => !list.length)) return 'dead';
    const drop = (i, keep) => {
      const kept = left[i].filter(keep);
      if (kept.length === left[i].length) return false;
      left[i] = kept;
      return true;
    };
    const clear = (i, cells) => left.reduce((any, _, j) => (j !== i && drop(j, (o) => !meet(o, cells))) || any, false);
    for (let i = 0; i < left.length; i++) if (left[i].length === 1 && clear(i, left[i][0])) return 'single';
    const spans = left.map((list) => list.reduce((all, o) => ({ low: all.low | o.low, high: all.high | o.high }), { low: 0, high: 0 }));
    const once = { low: 0, high: 0 }; // cells some clue can reach
    const twice = { low: 0, high: 0 };
    for (const { low, high } of spans) {
      twice.low |= once.low & low;
      twice.high |= once.high & high;
      once.low |= low;
      once.high |= high;
    }
    const all = everyCell(size);
    if (once.low !== all.low || once.high !== all.high) return 'dead';
    for (let i = 0; i < left.length; i++) {
      const low = spans[i].low & ~twice.low; // cells only this clue can reach
      const high = spans[i].high & ~twice.high;
      if (drop(i, (o) => (o.low & low) === low && (o.high & high) === high)) return 'reach';
    }
    for (let i = 0; i < left.length; i++) {
      const shared = left[i].reduce((all, o) => ({ low: all.low & o.low, high: all.high & o.high }), { low: -1, high: -1 });
      if (clear(i, shared)) return 'share';
    }
    return 'stuck';
  }
  function settle(size, left) {
    let kind;
    do kind = reason(size, left); while (kind !== 'stuck' && kind !== 'dead');
    return kind === 'stuck';
  }

  // Every solution up to `limit`, as one rectangle per clue. Reasoning only
  // drops options that no solution uses, and what is left is tried in full, so
  // a single result is the only solution.
  function solve(level, limit = 2, left = options(level)) {
    left = [...left];
    if (!settle(level.size, left)) return [];
    let at = -1;
    left.forEach((list, i) => { if (list.length > 1 && (at < 0 || list.length < left[at].length)) at = i; });
    if (at < 0) return [left.map((list) => list[0].rect)];
    const found = [];
    for (const option of left[at]) {
      found.push(...solve(level, limit - found.length, left.map((list, i) => (i === at ? [option] : list))));
      if (found.length >= limit) break;
    }
    return found;
  }

  // How much reasoning a level takes: the pieces needed, dearer kinds counting
  // more. `trial` assumes an option and finds that it cannot work. Every piece
  // only drops options no solution uses, so a result also proves that there is
  // one solution at most. null: not settled this way, more effort than `most`, or
  // too many options to hold in mind.
  const COST = { single: 1, reach: 2, share: 4, trial: 10 };
  function measure(level, most = Infinity) {
    const left = options(level);
    if (left.reduce((sum, list) => sum + list.length, 0) > 110) return null;
    const used = { single: 0, reach: 0, share: 0, trial: 0 };
    const effort = () => Object.keys(COST).reduce((sum, kind) => sum + COST[kind] * used[kind], 0);
    while (left.some((list) => list.length > 1)) {
      const kind = reason(level.size, left);
      if (kind === 'dead' || effort() > most) return null;
      if (kind !== 'stuck') { used[kind]++; continue; }
      let dropped = false;
      for (let i = 0; i < left.length && !dropped; i++) {
        if (left[i].length < 2) continue;
        const wrong = left[i].find((option) => !settle(level.size, left.map((list, j) => (j === i ? [option] : list))));
        if (!wrong) continue;
        left[i] = left[i].filter((o) => o !== wrong);
        used.trial++;
        dropped = true;
      }
      if (!dropped) return null; // needs two guesses at once: not for a short wait
    }
    return { ...used, effort: effort() };
  }

  // The bands do not meet, and 6 by 6 is in all three. `needs` are kinds of
  // reasoning a level must have, `avoids` ones it must not.
  const LEVELS = {
    easy: { sizes: [5, 6], effort: [6, 14], avoids: ['share', 'trial'], needs: [] },
    medium: { sizes: [5, 6, 6], effort: [19, 32], avoids: ['trial'], needs: ['reach'] },
    hard: { sizes: [6, 7], effort: [40, 110], avoids: [], needs: ['share', 'trial'] }
  };

  // Fills the board from the top left with random rectangles of 2 cells or more.
  function cut(size, random) {
    const most = size + 3;
    for (;;) {
      const taken = Array(size * size).fill(false);
      const parcels = [];
      for (;;) {
        const at = taken.indexOf(false);
        if (at < 0) return parcels;
        const left = at % size;
        const top = Math.floor(at / size);
        const sizes = [];
        for (let w = 1; left + w <= size && !taken[at + w - 1]; w++) {
          for (let h = 1; top + h <= size; h++) if (w * h > 1 && w * h <= most) sizes.push([w, h]);
        }
        if (!sizes.length) break; // a single cell is left over: start again
        const [w, h] = pick(random, sizes);
        for (let y = 0; y < h; y++) taken.fill(true, at + y * size, at + y * size + w);
        parcels.push([left, top, w, h]);
      }
    }
  }

  function generate(difficulty, seed) {
    const { sizes, effort: [low, high], avoids, needs } = LEVELS[difficulty];
    const random = seeded(`parcels ${difficulty} ${seed}`);
    for (;;) {
      const size = pick(random, sizes);
      const parcels = shuffle(random, cut(size, random));
      const clues = parcels.map((rect) => ({
        cell: (rect[1] + below(random, rect[3])) * size + rect[0] + below(random, rect[2]),
        area: rect[2] * rect[3],
        shape: shapeOf(rect)
      }));
      const level = { size, clues, parcels };
      const target = low + random() * (high - low) * 0.7; // stop thinning here
      let result = measure(level, high);
      const fine = (m) => m && m.effort <= high && !avoids.some((kind) => m[kind]);
      if (!fine(result)) continue;
      // Take numbers and shapes away while the solution stays the only one.
      for (const [clue, part] of shuffle(random, clues.flatMap((c) => [[c, 'area'], [c, 'shape']]))) {
        if (result.effort >= target && (!needs.length || needs.some((kind) => result[kind]))) break;
        const before = clue[part];
        clue[part] = part === 'area' ? 0 : '';
        const next = measure(level, high);
        if (fine(next)) result = next; else clue[part] = before;
      }
      if (result.effort < low || (needs.length && !needs.some((kind) => result[kind]))) continue;
      return { ...level, difficulty, effort: result.effort, reasoning: result };
    }
  }

  BT.parcels = { LEVELS, shapeOf, holds, suits, options, reason, solve, measure, generate };
})(globalThis.BrainTease);
