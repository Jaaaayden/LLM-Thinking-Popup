const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { start } = require('./browser');

let t;
before(async () => { t = await start(); });
after(() => t.close());

// Opens the popup as a page while the chat stays the active tab, as it is
// under the real popup.
async function popup(chat) {
  const url = await t.inExtension(() => location.href);
  const page = await t.context.newPage();
  await page.goto(url);
  await page.locator('#sites input').first().waitFor();
  await chat?.bringToFront();
  return page;
}

test('settings are saved, and the page follows at once', async () => {
  const chat = await t.openChat('https://claude.ai/new');
  const p = await popup();
  assert.deepStrictEqual(await p.locator('[data-for]:visible').evaluateAll((l) => l.map((e) => e.dataset.for)), ['chess']);
  await p.getByLabel('Right away').check();
  await p.locator('[data-setting=activity]').selectOption('sudoku');
  await p.getByLabel('Grok').uncheck();
  assert.deepStrictEqual(await p.evaluate(() => chrome.storage.sync.get(['startDelay', 'activity', 'sitesOff'])),
    { startDelay: 0, activity: 'sudoku', sitesOff: ['grok'] });
  await chat.bringToFront();
  await chat.evaluate(() => chat.submit());
  const card = await t.card(chat);
  await card.locator('.sudoku .given').first().waitFor();

  const grok = await t.openChat('https://grok.com/');
  await grok.evaluate(() => chat.submit());
  await grok.waitForTimeout(1200);
  assert.strictEqual(await grok.locator('#braintease-card').count(), 0);
  await p.close(); await grok.close(); await chat.close();
});

test('1.1 settings carry over', async () => {
  await t.inExtension(async () => {
    await chrome.storage.sync.clear();
    await chrome.storage.sync.set({ chessEnabled: false, videoEnabled: true, puzzleDifficulty: 'harder' });
  });
  const p = await popup();
  assert.strictEqual(await p.locator('[data-setting=activity]').inputValue(), 'video');
  assert.strictEqual(await p.locator('[data-setting=puzzleDifficulty]').inputValue(), 'harder');
  await p.close();
});

test('video links: a bad one is named', async () => {
  const p = await popup();
  await p.fill('#videos', 'https://youtu.be/dQw4w9WgXcQ\nhttps://vimeo.com/1');
  assert.match(await p.locator('#videoNote').textContent(), /vimeo\.com\/1/);
  await p.fill('#videos', 'https://youtu.be/dQw4w9WgXcQ');
  assert.strictEqual(await p.locator('#videoNote').textContent(), '1 link');
  await p.close();
});

test('Check this site: counts while busy, and the last check when idle', async () => {
  const chat = await t.openChat('https://claude.ai/new');
  await chat.evaluate(() => chat.submit());
  await chat.waitForTimeout(300);
  const p = await popup(chat);
  // Clicked by script: a real click would make the popup's tab the active one.
  const check = () => p.evaluate(() => document.getElementById('check').click());
  const row = () => p.locator('tr', { hasText: 'data-is-streaming' }).locator('td').allTextContents();
  await check();
  await p.getByText('Claude: answering').waitFor();
  assert.deepStrictEqual(await row(), ['[data-testid="assistant-message"][data-is-streaming="true"]', '', '1']);
  await chat.evaluate(() => chat.ask());
  await chat.waitForTimeout(700);
  await check();
  await p.getByText('Claude: question for you').waitFor();
  await chat.evaluate(() => { chat.resume(); });
  await chat.waitForTimeout(700);
  await check();
  await p.getByText('Claude: answering').waitFor();
  await chat.evaluate(() => chat.finish());
  await chat.waitForTimeout(1000);
  await check();
  await p.getByText('Claude: answer ready').waitFor();
  assert.deepStrictEqual(await row(), ['[data-testid="assistant-message"][data-is-streaming="true"]', '1', '0']);
  await p.close(); await chat.close();
});

test('Open now shows the card without a reply; elsewhere it says why not', async () => {
  const chat = await t.openChat('https://grok.com/');
  await t.inExtension(() => chrome.storage.sync.clear());
  let p = await popup(chat);
  await p.evaluate(() => document.getElementById('open').click());
  await t.card(chat);
  await chat.close();
  p = await popup();
  await p.click('#open');
  await p.getByText(/^Works on ChatGPT/).waitFor();
  await p.close();
});
