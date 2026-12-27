// Reads a public Chess.com or Lichess profile, and turns it into a place to
// start on the Lichess puzzle scale. The only thing sent is the username.
//   https://support.chess.com/en/articles/9650547-published-data-api
//   https://lichess.org/api#tag/Users/operation/apiUser
(function (BT) {
  const KEY = 'chessAccount'; // { site, name, ratings, estimate, fetchedAt }
  const DAY = 864e5;
  const NAME = /^[\w-]{2,30}$/;

  // Estimates. The two sites use different scales, and no published conversion
  // for Chess.com puzzle ratings was found, so its rapid rating is used.
  // Mean Lichess puzzle rating of players by Chess.com rapid rating, and by
  // Lichess rapid rating (2,763 players, April 2026; half of them fall within
  // about 180 points): chessanalysis.co/research/puzzle-rating-vs-game-rating-rapid-correlation
  const PUZZLE_BY_CHESSCOM_RAPID = [
    [350, 1185], [700, 1490], [900, 1648], [1100, 1733], [1300, 1898], [1500, 2007], [1700, 2150], [1900, 2221], [2250, 2347]];
  const PUZZLE_BY_LICHESS_RAPID = [
    [822, 1185], [1133, 1490], [1320, 1648], [1483, 1733], [1668, 1898], [1828, 2007], [1961, 2150], [2083, 2221], [2283, 2347]];
  // chessgoals.com/rating-comparison, July 2026.
  const RAPID_BY_CHESSCOM_BLITZ = [
    [500, 815], [800, 1085], [1100, 1340], [1400, 1580], [1700, 1800], [2000, 1995], [2300, 2165], [2600, 2300], [3000, 2430]];
  const RAPID_BY_LICHESS_BLITZ = [
    [1090, 1290], [1290, 1490], [1490, 1680], [1685, 1850], [1885, 2015], [2080, 2165], [2275, 2310], [2475, 2445], [2745, 2615]];

  // Straight lines between the points, and on beyond the ends.
  function read(table, x) {
    let i = table.findIndex(([from]) => from > x);
    if (i === -1) i = table.length - 1;
    i = Math.max(1, i);
    const [[x0, y0], [x1, y1]] = [table[i - 1], table[i]];
    return Math.round(y0 + ((x - x0) * (y1 - y0)) / (x1 - x0));
  }

  const number = (value) => (typeof value === 'number' && value > 0 ? value : null);

  // -> { rapid?, blitz?, puzzle? }, each { now, best, at } with nulls for what
  // the site does not say.
  function parseChessCom(json) {
    const found = {};
    for (const speed of ['rapid', 'blitz']) {
      const stats = json[`chess_${speed}`];
      const now = number(stats?.last?.rating);
      if (now) found[speed] = { now, best: number(stats.best?.rating), at: number(stats.last.date) };
    }
    // Only a highest and a lowest, and no current figure.
    const best = number(json.tactics?.highest?.rating);
    if (best) found.puzzle = { now: null, best, at: number(json.tactics.highest.date) };
    return found;
  }

  function parseLichess(json) {
    const found = {};
    for (const [name, speed] of [['rapid', 'rapid'], ['blitz', 'blitz'], ['puzzle', 'puzzle']]) {
      const perf = json.perfs?.[speed];
      // With no games the 1500 is only a placeholder.
      if (number(perf?.rating) && perf.games > 0) found[name] = { now: perf.rating, best: null, at: null, rd: number(perf.rd) };
    }
    return found;
  }

  // -> { rating, rd, basis } on the Lichess puzzle scale, or null.
  function estimate(site, { rapid, blitz, puzzle }) {
    const lichess = site === 'lichess';
    if (lichess && puzzle) return { rating: puzzle.now, rd: Math.min(350, Math.max(110, puzzle.rd || 110)), basis: 'puzzle' };
    const year = 365 * 86400;
    // An old rapid rating says less than a newer blitz one.
    const stale = rapid && blitz && rapid.at && blitz.at && blitz.at - rapid.at > year;
    if (rapid && !stale) return { rating: read(lichess ? PUZZLE_BY_LICHESS_RAPID : PUZZLE_BY_CHESSCOM_RAPID, rapid.now), rd: 250, basis: 'rapid' };
    if (blitz) {
      const asRapid = read(lichess ? RAPID_BY_LICHESS_BLITZ : RAPID_BY_CHESSCOM_BLITZ, blitz.now);
      return { rating: read(lichess ? PUZZLE_BY_LICHESS_RAPID : PUZZLE_BY_CHESSCOM_RAPID, asRapid), rd: 280, basis: 'blitz' };
    }
    // Chess.com says its puzzle rating sits a little above rapid. A best-ever
    // one says less still: take it as it is, and be very unsure.
    if (puzzle) return { rating: puzzle.best, rd: 350, basis: 'puzzle' };
    return null;
  }

  const SITES = {
    chesscom: { name: 'Chess.com', url: (user) => `https://api.chess.com/pub/player/${user.toLowerCase()}/stats`, parse: parseChessCom },
    lichess: { name: 'Lichess', url: (user) => `https://lichess.org/api/user/${user}`, parse: parseLichess }
  };

  // A name, or the address of a profile.
  function cleanName(text) {
    const name = text.trim().replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop().replace(/^@/, '');
    return NAME.test(name) ? name : null;
  }

  // Throws an Error whose message can be shown.
  async function fetchRatings(site, text) {
    const name = cleanName(text);
    if (!name) throw new Error('That is not a username. For example: erik');
    const where = SITES[site];
    let response;
    try {
      response = await fetch(where.url(name), { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) });
    } catch {
      throw new Error(`Could not reach ${where.name}. Puzzles work without it.`);
    }
    if (response.status === 404 || response.status === 410) throw new Error(`${where.name} has no player called ${name}.`);
    if (response.status === 429) throw new Error(`${where.name} is busy. Try again in a minute.`);
    if (!response.ok) throw new Error(`${where.name} answered with error ${response.status}.`);
    const ratings = where.parse(await response.json().catch(() => ({})));
    return { site, name, ratings, estimate: estimate(site, ratings), fetchedAt: Date.now() };
  }

  const load = async () => (await chrome.storage.local.get([KEY]))[KEY] || null;
  const same = (a, site, name) => a?.site === site && a.name.toLowerCase() === name?.toLowerCase();
  const isFresh = (account) => !!account && Date.now() - account.fetchedAt < DAY;

  BT.accounts = {
    KEY, SITES, parseChessCom, parseLichess, estimate, cleanName, load,
    // Linking the same name again within a day does not ask the site again.
    async link(site, text) {
      const known = await load();
      const account = same(known, site, cleanName(text)) && isFresh(known) ? known : await fetchRatings(site, text);
      await chrome.storage.local.set({ [KEY]: account });
      if (account.estimate) await BT.level.start(account.estimate, site);
      return account;
    },
    // At most once a day, for the figures shown. The level is not touched.
    async refresh() {
      const known = await load();
      if (!known || isFresh(known)) return known;
      let next = { ...known, fetchedAt: Date.now() }; // a failure also waits a day
      try { next = await fetchRatings(known.site, known.name); } catch { /* offline: keep the old figures */ }
      // Unlinked, or linked to someone else, while the site answered.
      if (!same(await load(), known.site, known.name)) return load();
      await chrome.storage.local.set({ [KEY]: next });
      return next;
    },
    unlink: () => chrome.storage.local.remove([KEY])
  };
})(globalThis.BrainTease = globalThis.BrainTease || {});
