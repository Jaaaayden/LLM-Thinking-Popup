// The first question to a new user: nothing on the page is read before the answer.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert');
const { start } = require('./browser');

let t;
before(async () => { t = await start(); });
after(() => t.close());
beforeEach(() => t.inExtension(async () => {
  await chrome.storage.local.clear();
  await chrome.storage.sync.clear();
  await chrome.storage.sync.set({ startDelay: 0, activity: 'sudoku', daily: false });
}));
const fresh = (url = 'https://claude.ai/chat/a') => t.openChat(url, { agreed: false });
const notice = (page) => page.locator('#braintease-notice');

test('a new user is asked first, and only then a card shows, in every open tab', async () => {
  const page = await fresh();
  const other = await fresh('https://chatgpt.com/');
  await notice(page).getByText('to see when Claude is answering').waitFor();
  await t.send(page);
  await page.waitForTimeout(1500);
  assert.strictEqual(await page.locator('#braintease-card').count(), 0);
  assert.strictEqual(await notice(page).getByText('Privacy').getAttribute('href'), 'https://jaydenle.com/braintease/privacy');
  await notice(page).getByText('Agree and start').click();
  await t.card(page); // that answer is still being written
  assert.strictEqual(await notice(page).count(), 0);
  await other.waitForTimeout(300);
  assert.strictEqual(await notice(other).count(), 0);
  await t.send(other);
  await t.card(other);
  await page.close();
  const again = await fresh();
  assert.strictEqual(await notice(again).count(), 0, 'asked once');
  await again.close(); await other.close();
});

test('"Not now": nothing runs, and it asks again on the next visit', async () => {
  const page = await fresh();
  await notice(page).getByText('Not now').click();
  await t.send(page);
  await page.waitForTimeout(1500);
  assert.deepStrictEqual([await notice(page).count(), await page.locator('#braintease-card').count(), await t.pill(page).count()], [0, 0, 0]);
  assert.ok(!t.requests.some((r) => /lichess/.test(r.url)));
  await page.reload();
  await notice(page).waitFor();
  await page.close();
});

test('a site that is switched off is not asked on, and the popup can be agreed in', async () => {
  await t.settings({ sitesOff: ['claude'] });
  const off = await fresh();
  assert.strictEqual(await notice(off).count(), 0);
  const page = await fresh('https://chatgpt.com/');
  await notice(page).waitFor();
  const popup = await t.context.newPage();
  await popup.goto(await t.inExtension(() => location.href));
  await popup.getByText('Agree and start').click();
  assert.strictEqual(await popup.locator('#consent').isVisible(), false);
  await notice(page).waitFor({ state: 'detached' });
  await t.send(page);
  await t.card(page);
  await popup.close(); await page.close(); await off.close();
});

test('as it looks', async () => {
  const page = await fresh();
  await notice(page).waitFor();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/notice.png` });
  const box = await notice(page).locator('section').boundingBox();
  assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 800);
  await page.close();
});
