const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const { start } = require('./browser');

let t;
let page;
// The strictest policy a site could have: no frames, no outside scripts.
before(async () => { t = await start({ csp: "default-src 'self' 'unsafe-inline'; frame-src 'none'; img-src 'none'" }); });
after(() => t.close());
beforeEach(async () => {
  await t.inExtension(async () => {
    await chrome.storage.local.clear();
    await chrome.storage.sync.clear();
    await chrome.storage.sync.set({ startDelay: 0 });
  });
  page = await t.openChat();
});
afterEach(() => page.close());
const send = () => t.send(page);

test('cards: grade with the keyboard, and the schedule is kept', async () => {
  await t.settings({ activity: 'cards' });
  await t.store({ decks: [{ id: '1', name: 'n', text: 'Capital of Peru :: Lima\n## Chain rule\nOutside **first**' }] });
  await send();
  const card = await t.card(page);
  await card.getByText('Capital of Peru').click();
  assert.strictEqual(await card.locator('.back').isVisible(), false);
  await page.keyboard.press('Space');
  await card.getByText('Lima').waitFor();
  await page.keyboard.press('2');
  await card.getByText('Chain rule').waitFor();
  assert.strictEqual(await card.getByText('0 due · 1 new').count(), 1);
  await card.getByText('Show answer').click();
  assert.strictEqual(await card.locator('.back b').textContent(), 'first');
  await card.getByText('Again').click();
  await card.getByText('0 due · 0 new').waitFor(); // failed: once more, right away
  await card.getByText('Show answer').click();
  await card.getByText('Got it').click();
  await card.getByText('All done for now.').waitFor();
  const schedule = await t.stored('cardSchedule');
  assert.deepStrictEqual(Object.values(schedule).map((s) => s.box), [0, 0]);
  assert.strictEqual((await t.stored('statsV2')).streak, 1);
});

test('cards: with no notes, a button opens the notes page, and cards appear', async () => {
  await t.settings({ activity: 'cards' });
  await send();
  const card = await t.card(page);
  const opened = t.context.waitForEvent('page');
  await card.getByText('Add notes').click();
  const notes = await opened;
  await notes.fill('#text', 'What is 7 x 8? :: 56');
  await notes.getByText('1 card', { exact: true }).waitFor();
  await card.getByText('What is 7 x 8?').waitFor();
  await notes.click('#import');
  await notes.setInputFiles('#files', { name: 'algebra.md', mimeType: 'text/markdown', buffer: Buffer.from('# Roots\n- **Root**: where f is 0') });
  await notes.getByText('Import note').click();
  await notes.locator('#list').getByText('algebra').waitFor();
  assert.deepStrictEqual((await t.stored('decks')).map((d) => d.name), ['', 'algebra']);
  await notes.close();
});

test('sudoku: solve it with keys after coming back to it', async () => {
  await t.settings({ activity: 'sudoku' });
  await t.seed('chatgpt/one', { sudoku: {
    given: [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 0, 0], grid: [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 0, 0], step: 'easy', elapsed: 4000
  } });
  await page.close();
  page = await t.openChat('https://chatgpt.com/c/one');
  await send();
  let card = await t.card(page);
  await card.locator('.sudoku button').nth(14).click();
  await page.keyboard.press('2');
  await t.shut(page);
  await page.evaluate(() => window.endReply());
  await page.waitForTimeout(1200);
  await send();
  card = await t.card(page);
  assert.strictEqual(await card.locator('.sudoku button').nth(14).textContent(), '2');
  await card.locator('.sudoku button').nth(15).click();
  await page.keyboard.press('2');
  assert.strictEqual(await card.locator('.clash').count(), 3); // twice in the row, twice in the column
  await page.keyboard.press('2'); // the same once more is no second mistake
  await page.keyboard.press('1');
  await card.getByText(/^Solved with 1 mistake!/).waitFor();
  await card.getByText('Next sudoku').click();
  await card.getByText('1 to 4, once each').waitFor();
  assert.strictEqual(await t.stored('run'), undefined); // the streak is for chess
});

test('video: plays my links in turn, even where the site forbids frames', async () => {
  await t.settings({ activity: 'video' });
  await t.store({ videoLinks: 'https://youtu.be/aaaaaaaaaaa\nhttps://www.youtube.com/playlist?list=PLabcdefghijklmnop' });
  t.requests.length = 0;
  await send();
  const card = await t.card(page);
  await page.waitForTimeout(300);
  await card.getByText('Next video').click();
  await page.waitForTimeout(500);
  const embeds = t.requests.map((r) => r.url).filter((u) => u.includes('/embed/')).map((u) => u.match(/embed\/([\w-]+)/)[1]);
  assert.deepStrictEqual(embeds.sort(), ['aaaaaaaaaaa', 'videoseries']);
});

test('switching activities is remembered, and hides the video', async () => {
  await send();
  const card = await t.card(page);
  await card.getByRole('tab', { name: 'Video' }).click();
  await page.locator('#braintease-card .stage').waitFor();
  await card.getByRole('tab', { name: 'Sudoku' }).click();
  await card.locator('.sudoku .given').first().waitFor();
  assert.strictEqual(await page.locator('#braintease-card .stage').isVisible(), false);
  assert.strictEqual(await t.inExtension(async () => (await chrome.storage.sync.get(['activity'])).activity), 'sudoku');
});

test('feed window: one window, reused, minimised when the answer is ready', async () => {
  await t.settings({ activity: 'feed' });
  const feeds = () => t.inExtension(async () => {
    const id = (await chrome.storage.session.get(['feedWindow'])).feedWindow?.id;
    const popups = await chrome.windows.getAll({ windowTypes: ['popup'] });
    return { count: popups.length, state: popups.find((w) => w.id === id)?.state };
  });
  const reply = async () => {
    await send();
    await page.waitForTimeout(1000);
    const open = await feeds();
    await page.evaluate(() => window.endReply());
    await page.waitForTimeout(1500);
    return [open, await feeds()];
  };
  assert.deepStrictEqual(await reply(), [{ count: 1, state: 'normal' }, { count: 1, state: 'minimized' }]);
  assert.deepStrictEqual(await reply(), [{ count: 1, state: 'normal' }, { count: 1, state: 'minimized' }]);
  assert.strictEqual(await page.locator('#braintease-card').count(), 0);

  // A question for the user puts it away, and it is back when the AI goes on.
  await send();
  await page.waitForTimeout(1000);
  await page.evaluate(() => chat.finish('<p>Which subject do you mean?</p>'));
  await page.waitForTimeout(1500);
  assert.deepStrictEqual(await feeds(), { count: 1, state: 'minimized' });
  await send();
  await page.waitForTimeout(1000);
  assert.deepStrictEqual(await feeds(), { count: 1, state: 'normal' });
  await page.evaluate(() => window.endReply());
  await page.waitForTimeout(1500);

  // Another site and "leave it" use the same window.
  await t.settings({ feedSite: 'instagram', feedOnReady: 'leave' });
  assert.deepStrictEqual(await reply(), [{ count: 1, state: 'normal' }, { count: 1, state: 'normal' }]);
});
