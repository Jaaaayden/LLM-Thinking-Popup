// What a drag does to the board. Pure: a level and the parcels drawn so far in,
// new parcels out. A parcel is [left, top, width, height].
(function (BT) {
  const { holds, shapeOf, suits, options, reason } = BT.parcels;

  const same = (p, q) => p.every((n, i) => n === q[i]);
  const overlap = (p, q) => p[0] < q[0] + q[2] && q[0] < p[0] + p[2] && p[1] < q[1] + q[3] && q[1] < p[1] + p[3];
  const at = (level, drawn, cell) => drawn.find((rect) => holds(rect, level.size, cell));
  const clueOf = (level, rect) => level.clues.findIndex((c) => holds(rect, level.size, c.cell));

  // The rectangle with these two cells in opposite corners.
  function between(size, a, b) {
    const [left, right] = [a % size, b % size].sort((p, q) => p - q);
    const [top, bottom] = [Math.floor(a / size), Math.floor(b / size)].sort((p, q) => p - q);
    return [left, top, right - left + 1, bottom - top + 1];
  }

  // 'fits', or what is wrong: 'none' or 'many' clues inside, 'size' or 'shape'.
  function check(level, rect) {
    const inside = level.clues.filter((c) => holds(rect, level.size, c.cell));
    if (inside.length !== 1) return inside.length ? 'many' : 'none';
    if (suits(inside[0], rect)) return 'fits';
    return inside[0].area && inside[0].area !== rect[2] * rect[3] ? 'size' : 'shape';
  }

  // Draws a parcel over whatever it touches. The same array if it does not fit.
  const place = (level, drawn, rect) =>
    (check(level, rect) === 'fits' ? [...drawn.filter((other) => !overlap(other, rect)), rect] : drawn);
  const remove = (drawn, rect) => drawn.filter((other) => other !== rect);
  const solved = (level, drawn) => drawn.reduce((sum, [, , w, h]) => sum + w * h, 0) === level.size ** 2;

  // Takes out the parcels that are wrong and picks the clue that is now easiest
  // to settle. `sure` is true when only one parcel fits it, by looking alone.
  function hint(level, drawn) {
    const right = (rect) => same(rect, level.parcels[clueOf(level, rect)]);
    const kept = drawn.filter(right);
    const open = (i) => !kept.some((rect) => same(rect, level.parcels[i]));
    const left = options(level).map((list, i) => (open(i)
      ? list.filter((o) => !kept.some((rect) => overlap(o.rect, rect))) : list.filter((o) => same(o.rect, level.parcels[i]))));
    let next = left.findIndex((list, i) => open(i) && list.length === 1);
    const sure = next >= 0;
    while (next < 0 && !['stuck', 'dead'].includes(reason(level.size, left))) {
      next = left.findIndex((list, i) => open(i) && list.length === 1);
    }
    if (next < 0) next = level.clues.findIndex((_, i) => open(i));
    return { drawn: kept, removed: drawn.filter((rect) => !right(rect)), next, sure };
  }

  Object.assign(BT.parcels, { same, overlap, at, clueOf, between, check, place, remove, solved, hint });
})(globalThis.BrainTease);
