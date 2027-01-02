// Where puzzles come from: data/puzzles.json, and Lichess for the daily one.
(function (BT) {
  const HISTORY_KEY = 'chessHistory'; // see choose.js
  const DAILY_KEY = 'daily'; // { day, puzzle }, today's puzzle once fetched
  const DONE_KEY = 'dailyDone'; // id of the last daily puzzle solved or skipped

  const read = async (key) => (await chrome.storage.local.get([key]))[key];
  const write = (key, value) => chrome.storage.local.set({ [key]: value });

  // One change at a time: a result may still be on its way when Next is pressed.
  let queue = Promise.resolve();
  function changeHistory(make) {
    queue = queue.catch(() => {}).then(async () => {
      const { history, answer } = await make({ ...BT.choose.empty(), ...await read(HISTORY_KEY) });
      await write(HISTORY_KEY, history);
      return answer;
    });
    return queue;
  }

  let bundle = null;
  const loadBundle = () => (bundle ||= fetch(chrome.runtime.getURL('data/puzzles.json')).then((r) => r.json()));

  async function bundled(difficulty, harder) {
    const rows = await loadBundle();
    return changeHistory(async (before) => {
      const lift = harder ? BT.ramp.chess((await BT.run.load()).streak, await BT.ramp.loadChess()).all : 0;
      const want = { target: BT.level.target(await BT.level.load()) + lift, band: difficulty, lift };
      const { row, again } = BT.choose.choose(rows, before, want, Date.now());
      const [id, fen, moves, rating, theme] = row;
      return {
        history: BT.choose.shown(before, row, again),
        answer: { id, fen, moves: moves.split(' '), lead: true, rating, theme, again }
      };
    });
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
    // Never waits for the network. The daily puzzle is fetched on the side and
    // comes next once it is here.
    async next({ puzzleDifficulty, daily, harder }) {
      if (daily) {
        const cached = await read(DAILY_KEY);
        if (cached?.day !== today()) refreshDaily();
        else if (cached.puzzle.id !== await read(DONE_KEY)) return cached.puzzle;
      }
      return bundled(puzzleDifficulty, harder);
    },
    // The first mistake or hint, or a solution without one. Moves the level,
    // except for a puzzle seen before, and brings a failed one back later.
    // -> { before, after } levels, or null
    async result(puzzle, won) {
      const level = puzzle.again || !puzzle.rating ? null : await BT.level.record(puzzle.rating, won);
      if (!puzzle.daily) {
        await changeHistory((before) => ({ history: BT.choose.result(before, puzzle.id, won, Date.now()) }));
      }
      return level;
    },
    // Solved or skipped: a daily puzzle does not come back.
    async done(puzzle) {
      if (puzzle.daily) await write(DONE_KEY, puzzle.id);
    }
  };
})(globalThis.BrainTease = globalThis.BrainTease || {});
