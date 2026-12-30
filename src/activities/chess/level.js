// The player's puzzle level, on the scale of the bundled Lichess puzzles.
// Glicko-1, one puzzle at a time, as Lichess rates puzzles. Not Glicko-2: that
// adds a volatility worked out over rating periods of 10 or more games, which a
// stream of single puzzles does not have. Plain Elo has no idea how sure it is,
// so it would crawl from a bad start or jump about for ever.
(function (BT) {
  const KEY = 'chessLevel'; // { rating, rd, at, played, streak, from }
  const START = { rating: 1400, rd: 350, at: 0, played: 0, streak: 0, from: null };
  const Q = Math.LN10 / 400;
  const PUZZLE_RD = 80; // the bundled puzzles have settled ratings
  const MIN_RD = 60; // never so sure that a level cannot follow real progress
  const MAX_RD = 350;
  const PER_DAY = 25; // variance added per day away: 60 becomes about 113 in a year
  const RANGE = [400, 3000];
  const SETTLED_RD = 85;
  // 190 points easier than the player is won about 3 times in 4.
  const EASIER = 190;
  // A long run one way means the level is wrong: Glicko alone, already sure of
  // itself, needs over 150 puzzles to follow a strong player up from 1400. From
  // here on, each one in a row moves the target and brings the doubt back.
  // Chosen with tools/simulate-level.mjs.
  const RUN = { won: 10, lost: 5 };
  const RUN_STEP = 60;
  const RUN_MOST = 400;
  const RUN_RD = 150;

  const clamp = (n, [low, high]) => Math.min(high, Math.max(low, n));
  const g = (rd) => 1 / Math.sqrt(1 + (3 * Q * Q * rd * rd) / Math.PI ** 2);
  // The chance to solve a puzzle without a mistake.
  const chance = (rating, puzzleRating, rd = PUZZLE_RD) => 1 / (1 + 10 ** ((-g(rd) * (rating - puzzleRating)) / 400));

  function rate(level, puzzleRating, won, now) {
    const days = level.at ? Math.max(0, now - level.at) / 864e5 : 0;
    const streak = won ? Math.max(0, level.streak) + 1 : Math.min(0, level.streak) - 1;
    const doubt = beyond(streak) ? RUN_RD : 0;
    const rd = Math.min(MAX_RD, Math.max(doubt, Math.sqrt(level.rd ** 2 + PER_DAY * days)));
    const p = chance(level.rating, puzzleRating);
    const weight = 1 / rd ** 2 + Q * Q * g(PUZZLE_RD) ** 2 * p * (1 - p);
    return {
      ...level,
      rating: clamp(level.rating + (Q / weight) * g(PUZZLE_RD) * ((won ? 1 : 0) - p), RANGE),
      rd: Math.max(MIN_RD, Math.sqrt(1 / weight)),
      at: now,
      played: level.played + 1,
      streak
    };
  }

  // How far a run goes past its limit: negative for losses.
  const beyond = (streak) => Math.max(0, streak - RUN.won + 1) + Math.min(0, streak + RUN.lost - 1);

  // The puzzle rating to aim for.
  const target = (level) => level.rating - EASIER + clamp(RUN_STEP * beyond(level.streak), [-RUN_MOST, RUN_MOST]);
  const settled = (level) => level.rd <= SETTLED_RD;

  const load = async () => ({ ...START, ...(await chrome.storage.local.get([KEY]))[KEY] });

  // One update at a time, so that two quick results cannot overwrite each other.
  let queue = Promise.resolve();
  function change(make) {
    queue = queue.catch(() => {}).then(async () => {
      const before = await load();
      const after = make(before);
      await chrome.storage.local.set({ [KEY]: after });
      return { before, after };
    });
    return queue;
  }
  const record = (puzzleRating, won, now = Date.now()) => change((level) => rate(level, puzzleRating, won, now));

  // An outside rating is only a place to start: results already here win.
  const OWN_RESULTS = 10;
  const start = (estimate, from) => change((level) => (level.played >= OWN_RESULTS ? level
    : { ...START, rating: clamp(estimate.rating, RANGE), rd: estimate.rd, from }));
  const reset = () => chrome.storage.local.remove([KEY]);

  BT.level = { KEY, START, EASIER, OWN_RESULTS, chance, rate, target, settled, load, record, start, reset };
})(globalThis.BrainTease = globalThis.BrainTease || {});
