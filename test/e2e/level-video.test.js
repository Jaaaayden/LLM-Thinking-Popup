const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { start } = require('./browser');

const reply = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'api', `${name}.json`), 'utf8'));
let t;
let page;
before(async () => { t = await start(); });
after(() => t.close());
beforeEach(async () => {
  Object.assign(t.state, { accounts: {}, dead: [] });
  await t.inExtension(async () => {
    await chrome.storage.local.clear();
    await chrome.storage.sync.clear();
    await chrome.storage.sync.set({ startDelay: 0, daily: false });
  });
  page = await t.openChat();
});
afterEach(() => page.close());
const send = () => t.send(page);

async function popup(tab = 'General') {
  const p = await t.context.newPage();
  await p.goto(await t.inExtension(() => location.href));
  await p.locator('#sites input').first().waitFor({ state: 'attached' });
  await p.getByRole('tab', { name: tab }).click();
  return p;
}

async function chessSettings() {
  const p = await popup('Activities');
  if (!await p.locator('[data-activity=chess][open]').count()) await p.locator('[data-activity=chess] summary').click();
  return p;
}

const until = async (what, isTrue) => {
  for (let i = 0; i < 100; i++) {
    if (await isTrue()) return;
    await page.waitForTimeout(50);
  }
  assert.fail(what);
};

// Plays the stored moves of the puzzle on the board to the end.
async function solve(card) {
  for (;;) {
    await card.getByText(/find the best move|Keep going/).waitFor();
    const { data, played } = await t.saved('chess');
    const move = data.moves[played];
    await t.click(card, move.slice(0, 2), move.slice(2, 4));
    if (move[4]) await card.locator('.promotion button').nth('qrbn'.indexOf(move[4])).click();
    if (played === data.moves.length - 1) return card.getByText(/^Solved/).waitFor();
    await card.getByText('Keep going').waitFor();
  }
}

test('link Chess.com, solve a puzzle, and see the level change', async () => {
  t.state.accounts['https://api.chess.com/pub/player/erik/stats'] = { status: 200, json: reply('chesscom-erik') };
  let p = await chessSettings();
  await p.fill('#account input', 'Erik');
  await p.getByText('Link', { exact: true }).click();
  await p.getByText('on Chess.com').waitFor();
  assert.deepStrictEqual(await p.locator('.ratings b').allTextContents(), ['1904', '1912', '2096']);
  assert.match(await p.locator('.ratings').textContent(), /best ever/);
  const level = async () => Number((await p.locator('#level b').textContent()).match(/\d+/)[0]);
  const before = await level();
  assert.ok(before > 2150 && before < 2300, String(before));
  await p.getByText(new RegExp(`Starts you near ${before}, an estimate from rapid`)).waitFor();

  await send();
  const card = await t.card(page);
  await card.getByText(`Your ELO: ~${before}`, { exact: true }).waitFor();
  const rating = Number((await card.getByText(/^Puzzle · ELO:/).textContent()).match(/\d+/)[0]);
  assert.ok(Math.abs(rating - (before - 190)) <= 50, String(rating));
  await solve(card);
  await until('no result', async () => (await t.stored('chessLevel')).played === 1);
  const after = (await t.stored('chessLevel')).rating;
  assert.ok(after > before);
  await card.getByText(`Your ELO: ~${Math.round(after)}`, { exact: true }).waitFor();
  assert.strictEqual(await level(), Math.round(after)); // the open popup follows
  assert.match(await p.locator('#level').textContent(), /1 puzzle/);
  assert.strictEqual(t.requests.filter((r) => r.url.includes('chess.com')).length, 1);

  await p.close();
  await t.store({ chessLevel: { ...(await t.stored('chessLevel')), played: 12 } });
  p = await chessSettings();
  await p.getByText('Your 12 puzzles here count for more than these.').waitFor();
  await p.getByText('Unlink').click();
  await p.locator('#account input').waitFor();
  assert.strictEqual(await t.stored('chessAccount'), undefined);
  assert.strictEqual((await t.stored('chessLevel')).played, 12); // your own results stay
  await p.close();
});

test('a mistake lowers the level once, and the puzzle comes back another day', async () => {
  await t.store({ chessLevel: { rating: 1500, rd: 70, at: Date.now(), played: 40, streak: 1, from: null } });
  await send();
  const card = await t.card(page);
  await card.getByText(/find the best move/).waitFor();
  await card.getByText('Hint').click();
  await card.getByText(/^Your ELO: \d+ −\d+$/).waitFor();
  const low = await t.stored('chessLevel');
  const failed = await t.saved('chess');
  assert.deepStrictEqual(failed.slips, { mistakes: 0, hints: 1 });

  // Closed and opened again, the same puzzle does not count twice.
  await t.shut(page);
  await page.evaluate(() => window.endReply());
  await page.waitForTimeout(1200);
  await send();
  const again = await t.card(page);
  await solve(again);
  await page.waitForTimeout(200);
  assert.deepStrictEqual(await t.stored('chessLevel'), low);
  const { retry } = await t.stored('chessHistory');
  assert.deepStrictEqual(Object.keys(retry), [failed.data.id]);

  // A day later it is next.
  await t.inExtension(async (id) => {
    const { chessHistory } = await chrome.storage.local.get(['chessHistory']);
    chessHistory.retry[id].due = Date.now() - 1;
    chessHistory.sinceRetry = 9;
    await chrome.storage.local.set({ chessHistory });
  }, failed.data.id);
  await again.getByText(/^Second try · ELO:/).waitFor({ timeout: 6000 }).catch(() => again.getByText('Skip').click());
  await again.getByText(/^Second try · ELO:/).waitFor();
});

test('linking: an unknown name and no network are explained, and puzzles still work', async () => {
  t.state.accounts['https://lichess.org/api/user/nobody-here'] = { status: 404, json: { error: 'Not found' } };
  const p = await chessSettings();
  await p.getByLabel('Site', { exact: true }).selectOption('lichess');
  await p.fill('#account input', 'nobody-here');
  await p.locator('#account input').press('Enter');
  await p.getByText('Lichess has no player called nobody-here.').waitFor();
  await p.fill('#account input', 'thibault');
  await p.locator('#account input').press('Enter');
  await p.getByText('Could not reach Lichess. Puzzles work without it.').waitFor();
  await p.close();
  await send();
  await (await t.card(page)).getByText(/find the best move/).waitFor();
});

const playerFrame = async () => {
  for (;;) {
    const frame = page.frames().find((f) => f.url().includes('/embed/') && !f.isDetached());
    if (frame) return frame;
    await page.waitForTimeout(30);
  }
};
const videoId = () => page.frames().find((f) => f.url().includes('/embed/'))?.url().match(/embed\/([\w-]+)/)[1];
test('video: the next one starts when one ends, and closes there once the answer is ready', async () => {
  await t.settings({ activity: 'video', videoTopics: ['maths', 'music'] });
  await send();
  const card = await t.card(page);
  await until('no video', videoId);
  const first = videoId();
  const frame = await playerFrame();
  await until('no hello', () => frame.evaluate(() => window.commands.length === 2));
  assert.match(await card.locator('.video-text').textContent(), /Maths|Music/);
  await frame.evaluate(() => window.go(0));
  await until('no second video', () => videoId() !== first);
  const second = videoId();
  await page.evaluate(() => window.endReply());
  await t.says(page, 'Answer ready|Closes after this video');
  const next = await playerFrame();
  await until('no hello', () => next.evaluate(() => window.commands.length === 2));
  await next.evaluate(() => window.go(0));
  await t.says(page, 'Answer ready|Closing');
  assert.strictEqual(videoId(), second);
  await t.closed(page);
});

test('video: removed ones are skipped quietly and remembered', async () => {
  await t.settings({ activity: 'video' });
  await t.store({ videoLinks: 'youtu.be/deaddeaddea\nyoutu.be/aliveaaaaaa' });
  t.state.dead = ['deaddeaddea'];
  await send();
  await t.card(page);
  await until('not skipped', () => videoId() === 'aliveaaaaaa');
  assert.deepStrictEqual(Object.keys((await t.stored('videoHistory')).dead), ['deaddeaddea']);
});

test('video: when none will play, it says so instead of going round', async () => {
  await t.settings({ activity: 'video' });
  const ids = ['deadaaaaaaa', 'deadbbbbbbb', 'deadccccccc'];
  await t.store({ videoLinks: ids.map((id) => `youtu.be/${id}`).join('\n') });
  t.state.dead = ids;
  await send();
  const card = await t.card(page);
  await card.getByText('No video would play here.').waitFor();
  assert.strictEqual(await page.locator('#braintease-card .stage').isVisible(), false);
});

test('popup: topics for videos and the feed are kept', async () => {
  const p = await popup('Activities');
  await p.locator('[data-setting=activity]').selectOption('video');
  const chips = p.locator('#videoTopics button');
  await chips.first().waitFor();
  assert.strictEqual(await chips.count(), 12);
  await chips.getByText('Sport').click();
  assert.match(await p.locator('#videoCount').textContent(), /^\d+ videos, last checked/);
  await p.fill('#videos', 'youtu.be/aliveaaaaaa');
  await chips.getByText('My links').click();
  await p.locator('[data-setting=activity]').selectOption('feed');
  assert.strictEqual(await p.locator('#feedTopics').isVisible(), false);
  await p.locator('[data-setting=feedMix]').selectOption('sometimes');
  await p.locator('#feedTopics button').getByText('Cooking').click();
  await p.fill('#feedOwn', 'jazz, street photography');
  await p.locator('#feedOwn').blur();
  const saved = await p.evaluate(() => chrome.storage.sync.get(['videoTopics', 'feedMix', 'feedTopics', 'feedOwnTopics']));
  assert.ok(!saved.videoTopics.includes('sport') && saved.videoTopics.includes('mine') && saved.videoTopics.includes('art'));
  assert.ok(!saved.feedTopics.includes('cooking') && saved.feedTopics.length === 11);
  assert.strictEqual(saved.feedMix, 'sometimes');
  assert.strictEqual(saved.feedOwnTopics, 'jazz, street photography');
  await p.close();
});

test('feed window: a topic opens in the same window', async () => {
  await t.settings({ activity: 'feed', feedMix: 'always', feedTopics: ['chess'] });
  await send();
  await until('no window', async () => (await t.stored('feedRecent'))?.length === 1);
  await page.evaluate(() => window.endReply());
  await page.waitForTimeout(1200);
  await send();
  await until('no second topic', async () => (await t.stored('feedRecent'))?.length === 2);
  const feed = await t.inExtension(async () => ({
    windows: (await chrome.windows.getAll({ windowTypes: ['popup'] })).length,
    ...(await chrome.storage.session.get(['feedWindow'])).feedWindow
  }));
  assert.strictEqual(feed.windows, 1);
  assert.strictEqual(feed.topic, 'chess');
});
