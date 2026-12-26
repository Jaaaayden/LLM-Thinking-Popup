// Where puzzles come from: data/puzzles.json, and Lichess for the daily one.
(function (BT) {
  const SEEN_KEY = 'seenPuzzles'; // { [difficulty]: [id, ...] }
  const DAILY_KEY = 'daily'; // { day, puzzle }, today's puzzle once fetched
  const DONE_KEY = 'dailyDone'; // id of the last daily puzzle solved or skipped

  const read = async (key) => (await chrome.storage.local.get([key]))[key];
  const write = (key, value) => chrome.storage.local.set({ [key]: value });

  let bundle = null;
  const loadBundle = () => (bundle ||= fetch(chrome.runtime.getURL('data/puzzles.json')).then((r) => r.json()));

  // A random row not seen yet. Starts over when every one has been.
  function pick(rows, seen, random = Math.random) {
    const known = new Set(seen);
    let fresh = rows.filter(([id]) => !known.has(id));
    if (!fresh.length) {
      fresh = rows;
      seen = [];
    }
    const row = fresh[Math.floor(random() * fresh.length)];
    return { row, seen: [...seen, row[0]] };
  }

  async function bundled(difficulty) {
    const all = await loadBundle();
    const band = all[difficulty] ? difficulty : 'normal';
    const seen = (await read(SEEN_KEY)) || {};
    const { row, seen: now } = pick(all[band], seen[band] || []);
    await write(SEEN_KEY, { ...seen, [band]: now });
    const [id, fen, moves, rating] = row;
    return { id, fen, moves: moves.split(' '), lead: true, rating };
  }

  const today = () => BT.stats.dayKey(new Date());

  async function refreshDaily() {
    try {
      const response = await fetch('https://lichess.org/api/puzzle/daily', { signal: AbortSignal.timeout(8000) });
      if (!response.ok) return;
      const { puzzle } = await response.json();
      // Unlike in the database, this FEN is after the opponent's move.
      await write(DAILY_KEY, { day: today(), puzzle: {
        id: puzzle.id, fen: puzzle.fen, moves: puzzle.solution, lead: false, rating: puzzle.rating, daily: true
      } });
    } catch { /* offline: the bundled puzzles do */ }
  }

  BT.puzzles = {
    pick,
    // Never waits for the network. The daily puzzle is fetched on the side and
    // comes next once it is here.
    async next({ puzzleDifficulty, daily }) {
      if (daily) {
        const cached = await read(DAILY_KEY);
        if (cached?.day !== today()) refreshDaily();
        else if (cached.puzzle.id !== await read(DONE_KEY)) return cached.puzzle;
      }
      return bundled(puzzleDifficulty);
    },
    // Solved or skipped: a daily puzzle does not come back.
    async done(puzzle) {
      if (puzzle.daily) await write(DONE_KEY, puzzle.id);
    }
  };
})(globalThis.BrainTease = globalThis.BrainTease || {});
