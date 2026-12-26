const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const { start, DAILY } = require('./browser');

// Puts a known puzzle first, as if fetched today.
const setPuzzle = ({ puzzle }) => t.inExtension((p) => chrome.storage.local.set({
  daily: { day: BrainTease.stats.dayKey(new Date()), puzzle: { ...p, moves: p.solution, lead: false, daily: true } }
}), puzzle);

let t;
let page;
before(async () => { t = await start(); });
after(() => t.close());
beforeEach(async () => {
  t.state.lichess = DAILY;
  await t.inExtension(async () => {
    await chrome.storage.local.clear();
    await chrome.storage.sync.clear();
    await chrome.storage.sync.set({ startDelay: 0 });
  });
  await setPuzzle(DAILY);
  page = await t.openChat();
});
afterEach(() => page.close());

const cards = () => page.locator('#braintease-card').count();
const send = () => page.click('#send');
const endReply = () => page.evaluate(() => window.endReply());
const badge = () => page.locator('#braintease-card .ready').isVisible();
const box = () => page.locator('#braintease-card').boundingBox();
const status = (card) => card.locator('.status').textContent();

test('waits for the start delay', async () => {
  await t.settings({ startDelay: 2 });
  await send();
  await page.waitForTimeout(1200);
  assert.strictEqual(await cards(), 0);
  await t.card(page);
});

test('leaves the answer and the message box usable', async () => {
  await page.click('#box');
  await send();
  await t.card(page);
  await page.click('#box');
  await page.keyboard.type('next question');
  assert.strictEqual(await page.inputValue('#box'), 'next question');
  const { width, height } = await box();
  assert.ok(width * height < 1280 * 800 * 0.25);
});

test('click-to-move solves, saves the time and marks the day', async () => {
  await send();
  const card = await t.card(page);
  await t.click(card, 'a1', 'a8');
  await card.getByText(/^Solved in/).waitFor();
  await page.waitForTimeout(100);
  const stats = await t.stored('statsV2');
  assert.strictEqual(stats.solved, 1);
  assert.ok(stats.timeMs < 5000);
  assert.strictEqual(stats.streak, 1);
  // Closing and the end of the reply add nothing.
  await page.locator('#braintease-card .close').click();
  await endReply();
  await page.waitForTimeout(1200);
  assert.strictEqual((await t.stored('statsV2')).solved, 1);
});

test('dragging solves too, with any checkmate', async () => {
  await send();
  const card = await t.card(page);
  const from = await card.locator('[data-square=b1]').boundingBox();
  const to = await card.locator('[data-square=b8]').boundingBox();
  await page.mouse.move(from.x + 15, from.y + 15);
  await page.mouse.down();
  await page.mouse.move(to.x + 15, to.y + 15, { steps: 5 });
  await page.mouse.up();
  await card.getByText(/^Solved in/).waitFor();
});

test('a wrong move is taken back', async () => {
  await send();
  const card = await t.card(page);
  await t.click(card, 'a1', 'a7');
  assert.match(await status(card), /Try again/);
  await page.waitForTimeout(700);
  await t.click(card, 'a1', 'a8');
  await card.getByText(/^Solved in/).waitFor();
});

test('the keyboard plays a move, and no key reaches the page', async () => {
  await setPuzzle({ puzzle: { id: 'p', fen: '8/P5k1/8/8/8/8/6K1/8 w - - 0 1', solution: ['a7a8q'] } });
  await send();
  const card = await t.card(page);
  await page.evaluate(() => { window.keysSeen = []; });
  await card.locator('[data-square=a7]').click(); // the frame has the focus now
  await card.locator('[data-square=a8]').focus();
  await page.keyboard.press('Enter');
  await card.locator('.promotion').waitFor();
  await page.keyboard.press('q');
  await card.getByText(/^Solved in/).waitFor();
  assert.deepStrictEqual(await page.evaluate(() => window.keysSeen), []);
  assert.strictEqual(await page.inputValue('#box'), '');
});

test('answer ready: a badge, and the puzzle goes on', async () => {
  await send();
  const card = await t.card(page);
  await card.locator('[data-square=a1]').click();
  await endReply();
  await page.locator('#braintease-card .ready').waitFor();
  await card.locator('[data-square=a8]').click();
  await card.getByText(/^Solved in/).waitFor();
  await page.waitForTimeout(2000);
  assert.ok(await card.getByText('Next puzzle').isVisible(), 'moved on by itself');
  // The next wait takes the badge away and keeps the card.
  await send();
  await page.waitForTimeout(400);
  assert.strictEqual(await badge(), false);
  assert.strictEqual(await cards(), 1);
});

test('close when ready: at once if untouched, after the puzzle if not', async () => {
  await t.settings({ onReady: 'close' });
  await send();
  await t.card(page);
  await endReply();
  await page.waitForTimeout(1500);
  assert.strictEqual(await cards(), 0);

  await send();
  const card = await t.card(page);
  await card.locator('[data-square=a1]').click();
  await endReply();
  await page.waitForTimeout(1500);
  assert.strictEqual(await cards(), 1);
  await card.locator('[data-square=a8]').click();
  await page.waitForTimeout(600);
  assert.strictEqual(await cards(), 0);
});

test('Close and Esc close, and the card stays away for that reply', async () => {
  await send();
  await page.locator('#braintease-card .close').click(); // before the frame has loaded
  await page.waitForTimeout(1200);
  assert.strictEqual(await cards(), 0);
  await endReply();
  await page.waitForTimeout(1000);

  await send();
  let card = await t.card(page);
  await card.locator('.status').click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  assert.strictEqual(await cards(), 0);
  await endReply();
  await page.waitForTimeout(1000);

  // In the message box, Esc is the site's.
  await page.click('#box');
  await send();
  card = await t.card(page);
  await page.click('#box');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  assert.strictEqual(await cards(), 1);
});

test('an unfinished puzzle is back at the next wait, with its time', async () => {
  // Smothered mate: 1.Qg8+ Rxg8 2.Nf7#
  const puzzle = { id: 'two', rating: 1200, fen: '3r3k/6pp/7N/8/2Q5/8/6PP/6K1 w - - 0 1', solution: ['c4g8', 'd8g8', 'h6f7'] };
  await setPuzzle({ puzzle });
  await send();
  let card = await t.card(page);
  await t.click(card, 'c4', 'g8');
  await card.getByText('Keep going').waitFor();
  await page.waitForTimeout(2000);
  await page.locator('#braintease-card .close').click();
  await endReply();
  await page.waitForTimeout(1000);
  await setPuzzle(DAILY);
  await send();
  card = await t.card(page);
  assert.match(await status(card), /Where you left off/);
  assert.match(await card.locator('[title="Time on this puzzle"]').textContent(), /^[2-9]s/);
  await t.click(card, 'h6', 'f7');
  await card.getByText(/^Solved in/).waitFor();
});

test('moves, resizes and remembers', async () => {
  await send();
  await t.card(page);
  const at = await box();
  const drag = async (x, y, dx, dy) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
  };
  await drag(at.x + 60, at.y + 18, -300, -80);
  const moved = await box();
  assert.deepStrictEqual([moved.x, moved.y], [at.x - 300, at.y - 80]);
  await drag(moved.x + moved.width - 5, moved.y + moved.height - 5, 60, 40);
  const sized = await box();
  assert.deepStrictEqual([sized.width, sized.height], [at.width + 60, at.height + 40]);
  await page.waitForTimeout(100);
  await page.reload();
  await page.waitForTimeout(300);
  await send();
  await t.card(page);
  assert.deepStrictEqual(await box(), sized);
});

test('works with no network, and does not repeat a skipped puzzle', async () => {
  t.state.lichess = null;
  await t.stored('x'); // the panel is up
  await t.inExtension(() => chrome.storage.local.remove(['daily']));
  await send();
  const card = await t.card(page);
  await card.getByText(/find the best move/).waitFor();
  await card.getByText('Skip').click();
  await card.getByText(/find the best move/).waitFor();
  await page.waitForTimeout(200);
  const { normal } = await t.stored('seenPuzzles');
  assert.strictEqual(new Set(normal).size, 2);
});

test('the daily puzzle is fetched on the side and comes next', async () => {
  await t.inExtension(() => chrome.storage.local.remove(['daily']));
  await send();
  const card = await t.card(page);
  await card.getByText(/^Puzzle · rated/).waitFor();
  await page.waitForTimeout(300);
  await card.getByText('Skip').click();
  await card.getByText('Daily puzzle · rated 1400').waitFor();
  await card.getByText('Skip').click();
  await card.getByText(/^Puzzle · rated/).waitFor();
});

test('the video plays in a frame that sends YouTube a referrer', async () => {
  await t.settings({ activity: 'video' });
  await send();
  await t.card(page);
  await page.waitForTimeout(500);
  const request = t.requests.find((r) => r.url.startsWith('https://www.youtube.com/embed/'));
  assert.strictEqual(request.headers.referer, 'https://chatgpt.com/');
  await page.locator('#braintease-card .close').click();
  await page.waitForTimeout(400);
  assert.ok(!page.frames().some((f) => f.url().includes('youtube')));
});

test('works on every site, and says once when nothing matches', async () => {
  for (const url of ['https://gemini.google.com/app', 'https://claude.ai/new', 'https://grok.com/', 'https://www.perplexity.ai/']) {
    const other = await t.openChat(url);
    await other.evaluate(() => { window.dead = true; });
    await other.fill('#box', 'hello');
    await other.press('#box', 'Enter');
    await other.waitForTimeout(10500);
    await other.press('#box', 'Enter');
    await other.waitForTimeout(300);
    assert.strictEqual(other.warnings.filter((w) => w.includes('adapter stale')).length, 1, url);
    await other.evaluate(() => window.startReply(
      '<div data-is-streaming="true"></div><button aria-label="Stop response"></button><button aria-label="Stop model response"></button>'));
    await t.card(other);
    await other.close();
  }
});
