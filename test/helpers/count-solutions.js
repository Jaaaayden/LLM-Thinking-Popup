// Counts solutions without the extension's own solvers, so that a mistake in
// one of those cannot vouch for itself. Both stop at 2.

// Walks from the last number back to 1 (the extension walks the other way).
function countPaths({ size, stones, walls }) {
  const cells = size * size;
  const shut = new Set(walls.flatMap(([a, b]) => [a * 100 + b, b * 100 + a]));
  const next = Array.from({ length: cells }, (_, c) => [
    c % size > 0 && c - 1, c % size < size - 1 && c + 1, c >= size && c - size, c < cells - size && c + size
  ].filter((to) => to !== false && !shut.has(c * 100 + to)));
  const number = Array(cells).fill(0);
  stones.forEach((c, i) => { number[c] = i + 1; });
  const open = Array(cells).fill(true);
  let found = 0;

  function possible(head, left) {
    const seen = new Set([head]);
    const todo = [head];
    while (todo.length) for (const n of next[todo.pop()]) if (open[n] && !seen.has(n)) { seen.add(n); todo.push(n); }
    if (seen.size !== left + 1) return false;
    for (let c = 0; c < cells; c++) {
      if (!open[c]) continue;
      let ways = 0;
      for (const n of next[c]) if (open[n] || n === head) ways++;
      if (ways < (number[c] === 1 ? 1 : 2)) return false;
    }
    return true;
  }
  (function walk(head, wanted, left) {
    if (!left) { found++; return; }
    if (!possible(head, left)) return;
    for (const to of next[head]) {
      if (found > 1 || !open[to] || (number[to] && number[to] !== wanted) || (number[to] === 1 && left > 1)) continue;
      open[to] = false;
      walk(to, number[to] ? wanted - 1 : wanted, left - 1);
      open[to] = true;
    }
  })((open[stones.at(-1)] = false, stones.at(-1)), stones.length - 1, cells - 1);
  return found;
}

// Puts a rectangle on the first empty cell, again and again. No reasoning.
function countCuts({ size, clues }) {
  const full = Array(size * size).fill(false);
  const clueAt = new Map(clues.map((c) => [c.cell, c]));
  let found = 0;
  (function fill() {
    const at = full.indexOf(false);
    if (at < 0) { found++; return; }
    for (let w = 1; at % size + w <= size && !full[at + w - 1]; w++) {
      for (let h = 1; at + (h - 1) * size < size * size; h++) {
        const cells = [];
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.push(at + y * size + x);
        const inside = cells.filter((c) => clueAt.has(c)).map((c) => clueAt.get(c));
        if (inside.length > 1) break;
        if (!inside.length || (inside[0].area && inside[0].area !== w * h)) continue;
        const { shape } = inside[0];
        if ((shape === 'square' && w !== h) || (shape === 'wide' && w <= h) || (shape === 'tall' && h <= w)) continue;
        for (const c of cells) full[c] = true;
        fill();
        for (const c of cells) full[c] = false;
        if (found > 1) return;
      }
    }
  })();
  return found;
}

module.exports = { countPaths, countCuts };
