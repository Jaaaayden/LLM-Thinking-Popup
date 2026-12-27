const { test, beforeEach } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./helpers/load');
const data = require('./helpers/storage')();

const { accounts, level } = load('src/activities/chess/level.js', 'src/activities/chess/accounts.js');
// Real replies for public players, saved on 2026-12-27.
const reply = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'api', `${name}.json`), 'utf8'));

let calls;
let answer; // { status, json } or an Error
beforeEach(() => {
  for (const key of Object.keys(data)) delete data[key];
  calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (answer instanceof Error) throw answer;
    return { ok: answer.status === 200, status: answer.status, json: async () => answer.json };
  };
});
const ok = (name) => ({ status: 200, json: reply(name) });

test('chess.com: current rapid and blitz, and only a best for puzzles', () => {
  const { rapid, blitz, puzzle } = accounts.parseChessCom(reply('chesscom-erik'));
  assert.deepStrictEqual(rapid, { now: 1904, best: 1904, at: 1794242268 });
  assert.deepStrictEqual(blitz, { now: 1912, best: 1917, at: 1739572600 });
  assert.deepStrictEqual(puzzle, { now: null, best: 2096, at: 1760495253 });
});

test('missing or odd fields are left out', () => {
  assert.deepStrictEqual(accounts.parseChessCom({}), {});
  assert.deepStrictEqual(accounts.parseChessCom({ tactics: {}, chess_rapid: { record: {} }, chess_blitz: { last: { rating: '900' } } }), {});
  assert.deepStrictEqual(accounts.parseChessCom({ chess_blitz: { last: { rating: 900 } } }), { blitz: { now: 900, best: null, at: null } });
  assert.deepStrictEqual(accounts.parseLichess({}), {});
  assert.deepStrictEqual(accounts.parseLichess({ perfs: { puzzle: { games: 0, rating: 1500, rd: 500, prov: true } } }), {});
  assert.strictEqual(accounts.estimate('chesscom', {}), null);
});

test('lichess: the puzzle rating is already on this scale', () => {
  const ratings = accounts.parseLichess(reply('lichess-thibault'));
  assert.strictEqual(ratings.puzzle.now, 1944);
  assert.deepStrictEqual(accounts.estimate('lichess', ratings), { rating: 1944, rd: 110, basis: 'puzzle' });
  // No puzzles and no rapid games: from blitz.
  const other = accounts.parseLichess(reply('lichess-drnykterstein'));
  assert.deepStrictEqual(Object.keys(other), ['blitz']);
  assert.strictEqual(accounts.estimate('lichess', other).basis, 'blitz');
});

test('chess.com: the start is an estimate from rapid, else blitz, else the best puzzle rating', () => {
  const rapid = (now, at = 2e9) => ({ now, best: now, at });
  const from = (ratings) => accounts.estimate('chesscom', ratings);
  assert.deepStrictEqual(from({ rapid: rapid(1500) }), { rating: 2007, rd: 250, basis: 'rapid' });
  assert.strictEqual(from({ rapid: rapid(1400) }).rating, 1953); // between two rows of the table
  assert.ok(from({ rapid: rapid(100) }).rating < 1185);
  assert.strictEqual(from({ blitz: rapid(1400) }).basis, 'blitz');
  // A rapid rating more than a year older than the blitz one.
  assert.strictEqual(from({ rapid: rapid(900, 1.6e9), blitz: rapid(1400) }).basis, 'blitz');
  assert.deepStrictEqual(from({ puzzle: { now: null, best: 1700, at: 1 } }), { rating: 1700, rd: 350, basis: 'puzzle' });
  // Better at rapid is never put lower.
  const all = Array.from({ length: 30 }, (_, i) => from({ rapid: rapid(100 + i * 100) }).rating);
  assert.deepStrictEqual([...all].sort((a, b) => a - b), all);
});

test('a username or the address of a profile, and nothing else', () => {
  assert.strictEqual(accounts.cleanName(' erik '), 'erik');
  assert.strictEqual(accounts.cleanName('https://www.chess.com/member/erik?x=1'), 'erik');
  assert.strictEqual(accounts.cleanName('https://lichess.org/@/thibault/'), 'thibault');
  for (const bad of ['', 'a', 'two words', 'x&y=1', 'a'.repeat(40)]) assert.strictEqual(accounts.cleanName(bad), null, bad);
});

test('link: sends only the username, sets the start, and asks once a day at most', async () => {
  answer = ok('chesscom-erik');
  const account = await accounts.link('chesscom', 'Erik');
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].url, 'https://api.chess.com/pub/player/erik/stats');
  assert.strictEqual(calls[0].options.credentials, 'omit');
  assert.strictEqual(calls[0].options.referrerPolicy, 'no-referrer');
  assert.strictEqual(calls[0].options.body, undefined);
  assert.strictEqual(calls[0].options.headers, undefined);
  assert.strictEqual((await level.load()).rating, account.estimate.rating);
  assert.strictEqual((await level.load()).from, 'chesscom');

  await accounts.link('chesscom', 'erik');
  await accounts.refresh();
  assert.strictEqual(calls.length, 1);
  data[accounts.KEY].fetchedAt -= 25 * 3600e3;
  const before = await level.load();
  await accounts.refresh();
  await accounts.refresh();
  assert.strictEqual(calls.length, 2);
  assert.deepStrictEqual(await level.load(), before); // new figures do not move the level

  // Offline: the old figures stay, and the next try waits a day too.
  data[accounts.KEY].fetchedAt -= 25 * 3600e3;
  answer = new TypeError('Failed to fetch');
  assert.strictEqual((await accounts.refresh()).ratings.rapid.now, 1904);
  await accounts.refresh();
  assert.strictEqual(calls.length, 3);

  await accounts.unlink();
  assert.strictEqual(await accounts.load(), null);
  await accounts.refresh();
  assert.strictEqual(calls.length, 3);
});

test('link: an unknown player, a busy site and no network each say so', async () => {
  answer = { status: 404, json: reply('chesscom-unknown') };
  await assert.rejects(accounts.link('chesscom', 'zz-no-such-user-xx9'), /Chess\.com has no player called zz-no-such-user-xx9/);
  answer = { status: 404, json: reply('lichess-unknown') };
  await assert.rejects(accounts.link('lichess', 'nobody-here'), /Lichess has no player/);
  answer = { status: 429, json: {} };
  await assert.rejects(accounts.link('lichess', 'thibault'), /Try again in a minute/);
  answer = new TypeError('Failed to fetch');
  await assert.rejects(accounts.link('lichess', 'thibault'), /Puzzles work without it/);
  await assert.rejects(accounts.link('lichess', 'two words'), /not a username/);
  assert.strictEqual(await accounts.load(), null);
});

test('link: ten results of your own outweigh any outside rating', async () => {
  for (let i = 0; i < level.OWN_RESULTS; i++) await level.record(1200, true);
  const own = await level.load();
  answer = ok('chesscom-hikaru');
  await accounts.link('chesscom', 'hikaru');
  assert.deepStrictEqual(await level.load(), own);
});

test('unlinking while a daily refresh is on its way does not link again', async () => {
  answer = ok('chesscom-erik');
  await accounts.link('chesscom', 'erik');
  data[accounts.KEY].fetchedAt -= 25 * 3600e3;
  const refreshing = accounts.refresh();
  await accounts.unlink();
  await refreshing;
  assert.strictEqual(await accounts.load(), null);
});
