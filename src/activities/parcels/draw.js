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

  // One side to side (or top to bottom) of a stroke. from, to: what was there when
  // it began. press, now: where the pointer went down and is. low, high: the
  // farthest it has been. Going out on one side and then the other covers both;
  // coming back in takes the last side along again.
  function along({ from, to, press, now, low, high }) {
    if (now < from) return [now, high > to ? high : to];
    if (now > to) return [low < from ? low : from, now];
    if (from === to) return [from, to];
    if (press === from) return [now, to];
    if (press === to) return [from, now];
    return [from, to];
  }

  // The rectangle a stroke makes. base: the one it began in, or null for a new
  // one; path: the cells passed, first to last.
  //   -> { rect, all }   all: everything passed, when that is more
  function stroke(level, base, path) {
    const { size } = level;
    if (base && same(between(size, path[0], path.at(-1)), base)) return { rect: base, all: base }; // drawn once more
    const xs = path.map((cell) => cell % size);
    const ys = path.map((cell) => Math.floor(cell / size));
    const [left, top, w, h] = base || [xs[0], ys[0], 1, 1];
    const side = (list, from, to) => along({ from, to, press: list[0], now: list.at(-1), low: Math.min(...list), high: Math.max(...list) });
    const make = ([a, b], [c, d]) => [a, c, b - a + 1, d - c + 1];
    const rect = make(side(xs, left, left + w - 1), side(ys, top, top + h - 1));
    const all = make([Math.min(left, ...xs), Math.max(left + w - 1, ...xs)], [Math.min(top, ...ys), Math.max(top + h - 1, ...ys)]);
    if (base) return { rect, all: rect };
    // A new one takes what fits its clue: all of it, or from corner to corner.
    const fit = [rect, all, between(size, path[0], path.at(-1))].find((r) => check(level, r) === 'fits');
    return { rect: fit || rect, all };
  }

  // A rectangle that does not fit and runs over parcels drawn before: only its
  // free part, if there is one largest that fits. from: a cell it has to keep.
  function trim(level, drawn, rect, from) {
    const { size } = level;
    if (check(level, rect) === 'fits' || !drawn.some((other) => overlap(other, rect))) return rect;
    const [left, top, w, h] = rect;
    const free = [];
    for (let x = left; x < left + w; x++) {
      for (let y = top; y < top + h; y++) {
        for (let r = x; r < left + w; r++) {
          for (let b = y; b < top + h; b++) {
            const part = [x, y, r - x + 1, b - y + 1];
            if (holds(part, size, from) && !drawn.some((other) => overlap(other, part))) free.push(part);
          }
        }
      }
    }
    const area = ([, , wide, high]) => wide * high;
    const most = Math.max(...free.map(area));
    const fits = free.filter((part) => area(part) === most && check(level, part) === 'fits');
    return fits.length === 1 ? fits[0] : rect;
  }

  // Is this cell in it, or right beside one of its sides?
  function beside(size, [left, top, w, h], cell) {
    const out = (n, from, length) => Math.max(from - n, n - from - length + 1, 0);
    return out(cell % size, left, w) + out(Math.floor(cell / size), top, h) <= 1;
  }

  // Does a stroke that begins in this cell go on with that draft? In it or right
  // beside it, unless that brings in a second clue: then it is a new parcel.
  function joins(level, draft, cell) {
    const { size } = level;
    if (holds(draft, size, cell)) return true;
    if (!beside(size, draft, cell)) return false;
    return check(level, stroke(level, draft, [cell]).rect) !== 'many';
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

  Object.assign(BT.parcels, { same, overlap, at, clueOf, between, stroke, trim, beside, joins, check, place, remove, solved, hint });
})(globalThis.BrainTease);
