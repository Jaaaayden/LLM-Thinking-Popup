const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { start } = require('./browser');
const contrast = require('./contrast');

let t;
before(async () => { t = await start(); });
after(() => t.close());

// Opens the popup as a page while the chat stays the active tab, as it is
// under the real popup.
async function popup(chat, tab = 'General') {
  const url = await t.inExtension(() => location.href);
  const page = await t.context.newPage();
  await page.goto(url);
  await page.locator('#sites input').first().waitFor({ state: 'attached' });
  await page.getByRole('tab', { name: tab }).click(); // it opens on the last one used
  await chat?.bringToFront();
  return page;
}

test('settings are saved, and the page follows at once', async () => {
  const chat = await t.openChat('https://claude.ai/new');
  const p = await popup();
  await p.getByLabel('Right away').check();
  await p.getByLabel('Grok').uncheck();
  await p.getByRole('tab', { name: 'Activities' }).click();
  await p.locator('[data-setting=activity]').selectOption('sudoku');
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
  const p = await popup(null, 'Activities');
  await p.locator('[data-activity=video] summary').click();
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

test('Activities: each one has its settings, whichever is shown while waiting', async () => {
  await t.inExtension(async () => {
    await chrome.storage.sync.clear();
    await chrome.storage.sync.set({ activity: 'meander' });
  });
  const p = await popup(null, 'Activities');
  const open = () => p.locator('[data-activity][open]').evaluateAll((l) => l.map((e) => e.dataset.activity));
  assert.deepStrictEqual(await open(), ['meander']);
  // A row for everything that can be picked, except Nothing.
  const ids = await p.locator('[data-setting=activity] option').evaluateAll((l) => l.map((o) => o.value));
  assert.deepStrictEqual(await p.locator('[data-activity]').evaluateAll((l) => l.map((e) => e.dataset.activity)), ids.filter((id) => id !== 'off'));
  const state = (id) => p.locator(`[data-activity=${id}] .state`);
  for (const id of ids.slice(0, -1)) assert.ok(await state(id).textContent(), id);
  // Changed without switching to it.
  await p.locator('[data-activity=parcels] summary').click();
  assert.deepStrictEqual(await open(), ['parcels']);
  await p.locator('[name=baseParcels][value=medium]').check();
  await p.locator('[data-activity=parcels] .state', { hasText: 'Medium' }).waitFor();
  await p.locator('[data-activity=feed] summary').click();
  await p.locator('[data-setting=feedSite]').selectOption('instagram');
  assert.strictEqual(await state('feed').textContent(), 'Instagram Reels');
  await p.locator('[data-activity=chess] summary').click();
  await p.locator('[data-setting=puzzleDifficulty]').selectOption('hardest');
  assert.strictEqual(await state('chess').textContent(), 'Hardest');
  assert.deepStrictEqual(await p.evaluate(() => chrome.storage.sync.get(['activity', 'baseParcels', 'feedSite', 'puzzleDifficulty'])),
    { activity: 'meander', baseParcels: 'medium', feedSite: 'instagram', puzzleDifficulty: 'hardest' });
  // Picking one opens its row; Nothing closes them all.
  await p.locator('[data-setting=activity]').selectOption('cards');
  assert.deepStrictEqual(await open(), ['cards']);
  await p.locator('[data-setting=activity]').selectOption('off');
  assert.deepStrictEqual(await open(), []);
  await p.close();
});

test('no label wraps, and everything that is on or off is the same switch', async () => {
  await t.inExtension(() => chrome.storage.sync.clear());
  const p = await popup();
  await p.setViewportSize({ width: 340, height: 600 });
  const look = () => p.evaluate(() => [...document.querySelectorAll('.field, .sites label, summary, legend')].flatMap((row) => [...row.querySelectorAll('*'), row]
    .flatMap((e) => [...e.childNodes]).filter((n) => n.nodeType === 3 && n.data.trim() && !n.parentNode.closest('select, .help, #level'))
    .filter((n) => { const r = document.createRange(); r.selectNodeContents(n); return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size > 1; }).map((n) => n.data.trim())));
  assert.deepStrictEqual(await look(), []);
  await p.getByRole('tab', { name: 'Activities' }).click();
  for (const id of ['cards', 'sudoku', 'meander', 'parcels', 'video', 'feed', 'chess']) {
    await p.locator(`[data-activity=${id}] summary`).click();
    assert.deepStrictEqual(await look(), [], id);
  }
  assert.strictEqual(await p.locator('input[type=checkbox]:not(.switch[role=switch])').count(), 0);
  await p.close();
});

test('the popup fits: General in one look, and the first question with its button', async () => {
  await t.inExtension(async () => { await chrome.storage.sync.clear(); await chrome.storage.local.remove(['agreed']); });
  const p = await popup();
  await p.setViewportSize({ width: 340, height: 600 }); // Chrome gives a popup no more than that
  const bottom = (selector) => p.locator(selector).evaluate((e) => Math.round(e.getBoundingClientRect().bottom));
  assert.ok(await bottom('#agree') < 300, `${await bottom('#agree')}`);
  await p.click('#agree');
  await p.locator('#consent').waitFor({ state: 'hidden' });
  const height = await p.evaluate(() => document.body.scrollHeight);
  assert.ok(height <= 530, `${height}`);
  await p.close();
});

test('every text in the popup can be read, in both themes', async () => {
  await t.inExtension(async () => { await chrome.storage.sync.clear(); await chrome.storage.sync.set({ activity: 'chess', feedMix: 'always' }); });
  const p = await popup();
  for (const tab of ['General', 'Activities', 'Stats']) {
    await p.getByRole('tab', { name: tab }).click();
    for (const row of tab === 'Activities' ? ['cards', 'sudoku', 'video', 'feed', 'chess'] : ['']) {
      if (row) await p.locator(`[data-activity=${row}] summary`).click();
      await p.mouse.move(2, 2);
      const { count, low } = await contrast(p);
      assert.ok(count > 8, `${tab}: ${count}`);
      assert.deepStrictEqual(low, [], `${tab} ${row}`);
    }
  }
  await p.close();
});

test('Activities: the base for each game, and what the streak makes of it', async () => {
  await t.inExtension(async () => {
    await chrome.storage.sync.clear();
    await chrome.storage.sync.set({ startDelay: 0, activity: 'sudoku' });
    await chrome.storage.local.set({ form: { sudoku: { lift: 1.2, at: Date.now(), usual: {} } } });
  });
  const p = await popup(null, 'Activities');
  assert.strictEqual(await p.locator('#general').isVisible(), false);
  await p.getByText('Now at Easy +, 3 more in a row for Medium').waitFor();
  await p.getByLabel('Harder when it goes well').uncheck();
  await p.getByText('Now at Easy +').waitFor({ state: 'hidden' });
  await p.getByLabel('Harder when it goes well').check();
  await p.locator('[name=baseSudoku][value=hard]').check();
  await p.getByText('Now at').first().waitFor({ state: 'hidden' }); // starts at the new base
  const chat = await t.openChat('https://claude.ai/new');
  await t.send(chat);
  const card = await t.card(chat);
  await card.getByText('1 to 6, once each').waitFor();
  assert.strictEqual((await t.saved('sudoku')).step, 'hard');
  assert.strictEqual(await card.locator('.raised:visible').count(), 0);
  // It opens where it was closed.
  await p.reload();
  await p.locator('[data-activity=sudoku][open]').waitFor();
  await p.getByRole('tab', { name: 'General' }).click();
  for (const tab of ['General', 'Activities', 'Stats']) {
    await p.getByRole('tab', { name: tab }).click();
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tab} scrolls sideways`);
  }
  await p.close(); await chat.close();
});

test('an activity picked in the popup is used in a chat that had another one', async () => {
  await t.inExtension(async () => {
    await chrome.storage.sync.clear();
    await chrome.storage.sync.set({ startDelay: 0, activity: 'chess' });
  });
  const chat = await t.openChat('https://claude.ai/chat/one');
  await t.send(chat);
  await (await t.card(chat)).locator('.board').waitFor();
  await chat.evaluate(() => chat.finish());
  await t.closed(chat);
  const p = await popup(null, 'Activities');
  await p.locator('[data-setting=activity]').selectOption('meander');
  await chat.bringToFront();
  await chat.waitForTimeout(1000);
  await t.send(chat);
  await (await t.card(chat)).locator('.level-board').waitFor();
  await p.close(); await chat.close();
});
