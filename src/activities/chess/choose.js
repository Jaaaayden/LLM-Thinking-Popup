// Which bundled puzzle comes next. No storage and no DOM.
// A row is [id, fen, moves, rating, theme]. The history is
//   { seen: [id, ...] oldest first, retry: { [id]: { due, fails } },
//     themes: [theme, ...] least recent first, sinceRetry }
(function (BT) {
  // What a theme is called once the puzzle is over; before, it would be a hint.
  const THEMES = {
    mate1: 'Mate in 1', mate: 'Forced mate', pattern: 'Mating pattern', fork: 'Fork', pin: 'Pin', skewer: 'Skewer',
    discovered: 'Discovered attack', lure: 'Lure a defender away', sacrifice: 'Sacrifice', hanging: 'Loose piece',
    trapped: 'Trapped piece', quiet: 'Quiet move', defence: 'Defend', promotion: 'Passed pawn', endgame: 'Endgame', attack: 'Attack the king'
  };
  const BANDS = { easiest: [400, 1000], easier: [1000, 1300], normal: [1300, 1600], harder: [1600, 1900], hardest: [1900, 2800] };
  const HALF_WIDTH = 50; // around the target, for about 70 to 80% solved
  const ENOUGH = 20; // unseen puzzles to choose from before looking wider
  const DAY = 864e5;
  const RETRY_DAYS = [1, 3, 7]; // after the first, second and later failures
  const BETWEEN_RETRIES = 3; // new puzzles between two old ones
  const MAX_RETRY = 100;

  const empty = () => ({ seen: [], retry: {}, themes: [], sinceRetry: BETWEEN_RETRIES });

  const within = (rows, low, high) => rows.filter((row) => row[3] >= low && row[3] <= high);

  function pool(rows, seen, [low, high], fixed) {
    const known = new Set(seen);
    let found = [];
    for (let wider = 0; wider <= 400; wider += 50) {
      const near = within(rows, low - wider, high + wider);
      found = near.filter(([id]) => !known.has(id));
      if (found.length >= ENOUGH || (fixed && found.length)) return found;
    }
    if (found.length) return found;
    // Every one has been seen: those seen longest ago come round again.
    const near = within(rows, low, high).length ? within(rows, low, high) : rows;
    const age = new Map(seen.map((id, i) => [id, i]));
    return [...near].sort((a, b) => (age.get(a[0]) ?? -1) - (age.get(b[0]) ?? -1)).slice(0, Math.ceil(near.length / 3));
  }

  // -> { row, again }, again for one that was failed before
  // lift: points on top of a chosen band, for a streak and for speed.
  function choose(rows, history, { target, band, lift = 0 }, now, random = Math.random) {
    if (history.sinceRetry >= BETWEEN_RETRIES) {
      const due = Object.entries(history.retry).filter(([, r]) => r.due <= now).sort((a, b) => a[1].due - b[1].due);
      for (const [id] of due) {
        const row = rows.find((r) => r[0] === id);
        if (row) return { row, again: true };
      }
    }
    const range = BANDS[band] ? [BANDS[band][0] + lift, BANDS[band][1] - 1 + lift] : aim(rows, target);
    const near = pool(rows, history.seen, range, !!BANDS[band]);
    // The theme that has not come up for longest.
    const present = [...new Set(near.map((row) => row[4]))];
    const turn = (theme) => history.themes.indexOf(theme); // -1: never yet
    const oldest = Math.min(...present.map(turn));
    const themes = present.filter((theme) => turn(theme) === oldest);
    const theme = themes[Math.floor(random() * themes.length)];
    const same = near.filter((row) => row[4] === theme);
    return { row: same[Math.floor(random() * same.length)], again: false };
  }

  function aim(rows, target) {
    const ratings = rows.map((row) => row[3]);
    const low = ratings.reduce((a, b) => Math.min(a, b)) + HALF_WIDTH;
    const high = ratings.reduce((a, b) => Math.max(a, b)) - HALF_WIDTH;
    const at = Math.min(high, Math.max(low, target));
    return [at - HALF_WIDTH, at + HALF_WIDTH];
  }

  // The history once a puzzle has been shown.
  function shown(history, [id, , , , theme], again) {
    return {
      ...history,
      seen: [...history.seen.filter((s) => s !== id), id],
      themes: [...history.themes.filter((t) => t !== theme), theme],
      sinceRetry: again ? 0 : history.sinceRetry + 1
    };
  }

  // The history after a puzzle was solved without a mistake, or not.
  function result(history, id, won, now) {
    const { [id]: before, ...retry } = history.retry;
    if (!won) {
      const fails = (before?.fails || 0) + 1;
      retry[id] = { due: now + RETRY_DAYS[Math.min(fails, RETRY_DAYS.length) - 1] * DAY, fails };
    }
    // The ones waiting longest are let go first.
    const kept = Object.entries(retry).sort((a, b) => b[1].due - a[1].due).slice(0, MAX_RETRY);
    return { ...history, retry: Object.fromEntries(kept) };
  }

  BT.choose = { THEMES, BANDS, DAY, BETWEEN_RETRIES, empty, choose, shown, result };
})(globalThis.BrainTease = globalThis.BrainTease || {});
