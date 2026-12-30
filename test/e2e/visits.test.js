// What is left of a card when the page, the chat, the tab or the extension
// changes under it. Each of these once went wrong.
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const { start } = require('./browser');

let t;
let page;
before(async () => { t = await start(); });
after(() => t.close());
beforeEach(async () => {
  await t.inExtension(async () => {
    await chrome.storage.local.clear();
    await chrome.storage.sync.clear();
    await chrome.storage.sync.set({ startDelay: 0, activity: 'sudoku', daily: false });
  });
  page = await t.openChat('https://claude.ai/chat/a');
});
afterEach(async () => {
  assert.deepStrictEqual(page.warnings.filter((w) => w.startsWith('error')), []);
  await page.close();
});

const wait = (ms) => page.waitForTimeout(ms);
const go = (chat) => page.evaluate((c) => chat.open(c), chat);
const finish = () => page.evaluate(() => chat.finish());
const cards = (on = page) => on.locator('#braintease-card').count();
const button = (text) => t.pill(page).getByText(text).waitFor({ timeout: 5000 });
// Asks something and puts a number into the first empty cell.
async function begin() {
  await t.send(page);
  const card = await t.card(page);
  await card.locator('.sudoku button:not(.given)').first().click();
  await page.keyboard.press('1');
  await wait(200);
}

test('a second prompt with the puzzle still on: it is begun all the same', async () => {
  await begin();
  await finish();
  await t.says(page, 'Answer ready|Closes after this sudoku');
  await t.send(page);
  await wait(800);
  await page.reload();
  await t.card(page);
  await wait(600);
  await finish();
  await t.says(page, 'Answer ready|Closes after this sudoku');
  await wait(3000); // a fresh one would close by now
  assert.strictEqual(await cards(), 1);
  await page.reload();
  await button('Resume sudoku');
});

test('loaded again in another chat: this one still knows what was going on', async () => {
  await begin();
  await t.shut(page);
  await go('b');
  await wait(500);
  await page.reload();
  await wait(1200);
  await go('a');
  await button('Reopen');
  assert.strictEqual(await cards(), 0);
  await finish();
  await wait(1200);
  await go('b');
  await wait(500);
  await page.reload();
  await wait(1200);
  await go('a');
  await button('Resume sudoku');
});

for (const closed of [true, false]) {
  test(`loaded again, and the answer goes on only after a while: ${closed ? 'closed stays closed' : 'the card is back'}`, async () => {
    await begin();
    if (closed) await t.shut(page);
    await page.evaluate(() => { clearInterval(timer); last().writing = false; state = 'idle'; });
    await page.reload();
    await wait(3000);
    assert.strictEqual(await cards(), 0);
    await page.evaluate(() => chat.resume());
    if (closed) {
      await button('Reopen');
      await wait(1500);
      assert.strictEqual(await cards(), 0);
      return;
    }
    await t.card(page);
    await finish();
    await t.says(page, 'Answer ready|Closes after this sudoku');
  });
}

// The AI waits for the user when the page is loaded again, or on return.
for (const [closed, kind, how] of [[false, 'letters', 'reload'], [true, 'letters', 'reload'], [false, 'question', 'reload'], [true, 'question', 'return'], [false, 'letters', 'return']]) {
  test(`waiting for an answer to its question (${kind}), ${how}: ${closed ? 'Reopen is there' : 'the card is back'}`, async () => {
    await begin();
    await page.evaluate((k) => { last().answer = '<p>Round 3: 30 seconds, then a popup.</p>'; chat.ask(k); }, kind);
    await t.says(page, 'Question for you|Your sudoku is paused');
    if (closed) await t.shut(page);
    if (how === 'reload') await page.reload();
    else {
      await go('b');
      await wait(1500);
      assert.strictEqual(await cards(), 0);
      await go('a');
    }
    await page.evaluate((k) => setTimeout(() => chat.ask(k), 700), kind);
    if (closed) {
      await button('Reopen');
      await wait(7000); // no hurry: it is there for as long as the question
      assert.deepStrictEqual([await cards(), await t.pill(page).count()], [0, 1]);
      await page.evaluate(() => chat.resume());
      await wait(1500);
      assert.deepStrictEqual([await cards(), await t.pill(page).count()], [0, 1]);
      await t.pill(page).click();
    }
    const card = await t.card(page);
    if (!closed) {
      await t.says(page, 'Question for you|Your sudoku is paused');
      await page.evaluate(() => chat.resume());
    }
    await t.says(page, 'BrainTease|Claude is answering');
    assert.ok(await card.locator('.sudoku').count());
    await finish();
    await t.says(page, 'Answer ready|Closes after this sudoku');
  });
}

test('a question card made of plain boxes is seen, and the card is back after a reload', async () => {
  await begin();
  await page.evaluate(() => { last().answer = '<p>Round 3.</p>'; chat.ask('plain'); });
  await t.says(page, 'Question for you|Your sudoku is paused');
  await page.reload();
  await page.evaluate(() => setTimeout(() => chat.ask('plain'), 700));
  await t.card(page);
  await t.says(page, 'Question for you|Your sudoku is paused');
});

// Nothing is being written while a question waits, also when the page is loaded again.
const waiting = () => page.evaluate(() => { clearInterval(timer); last().writing = false; state = 'idle'; return location.href; });

for (const closed of [false, true]) {
  test(`a question left waiting for hours, ${closed ? 'closed: Reopen is there' : 'not closed: the card is back'}`, async () => {
    await begin();
    await page.evaluate(() => chat.ask('letters'));
    await t.says(page, 'Question for you|Your sudoku is paused');
    if (closed) await t.shut(page);
    const url = await waiting();
    await page.goto('about:blank'); // the tab is closed for hours
    await t.inExtension(async () => {
      const all = await chrome.storage.local.get(null);
      for (const [key, v] of Object.entries(all)) if (key.startsWith('visit:')) await chrome.storage.local.set({ [key]: { ...v, at: v.at - 5 * 36e5 } });
    });
    await page.goto(url);
    await page.evaluate(() => setTimeout(() => chat.ask('letters'), 700));
    if (closed) return button('Reopen');
    await t.card(page);
    await t.says(page, 'Question for you|Your sudoku is paused');
  });
}

test('a question in a chat BrainTease had no card in: a button offers one, and is gone once that is over', async () => {
  await t.send(page);
  await t.shut(page);
  await waiting();
  await t.inExtension(async () => { await chrome.storage.local.clear(); await chrome.storage.local.set({ agreed: 1 }); });
  await page.reload();
  await page.evaluate(() => setTimeout(() => chat.ask('letters'), 700));
  await button('Question for you');
  await wait(7000);
  assert.deepStrictEqual([await cards(), await t.pill(page).count()], [0, 1]);
  await finish();
  await wait(4000); // three seconds, in case the card is only being redrawn
  assert.strictEqual(await t.pill(page).count(), 0);
});

test('a question that comes before the card does: the button is there, and the card comes with the rest of the answer', async () => {
  await t.settings({ startDelay: 3 });
  await t.send(page);
  await wait(500);
  await page.evaluate(() => chat.ask('letters'));
  await button('Question for you');
  assert.strictEqual(await cards(), 0);
  await page.evaluate(() => chat.resume());
  await t.card(page);
  assert.strictEqual(await t.pill(page).count(), 0);
});

test('a site that was switched off shows nothing, whatever was going on', async () => {
  for (const onReady of ['close', 'stay']) {
    await t.settings({ onReady, sitesOff: [] });
    await begin();
    await finish();
    await wait(900);
    await t.settings({ sitesOff: ['claude'] });
    await page.reload();
    await wait(3500);
    assert.deepStrictEqual([await cards(), await t.pill(page).count()], [0, 0], onReady);
  }
});

test('a second tab with the same chat does not close it in the first', async () => {
  await begin();
  const other = await t.openChat('https://claude.ai/chat/a');
  await other.evaluate(() => { turns = [{ you: 'q', answer: '<p>An older answer that is long enough.</p>' }]; draw(); });
  await other.waitForTimeout(3000);
  assert.strictEqual(await cards(other), 0);
  await other.close();
  await page.reload();
  await t.card(page);
});

test('closed, opened again from the popup and left open: it comes back by itself', async () => {
  await begin();
  await t.shut(page);
  await t.closed(page);
  await t.inExtension(async () => { for (const tab of await chrome.tabs.query({})) chrome.tabs.sendMessage(tab.id, { type: 'open' }).catch(() => {}); });
  await t.card(page);
  await go('b');
  await t.closed(page, 1500);
  await go('a');
  await t.card(page);
});

test('a second prompt and at once the Back button: no card and no puzzle of the one chat in the other', async () => {
  await t.store({ 'place:claude/b': { activity: 'sudoku', at: 1, states: { mark: 'of b' } } });
  await go('b');
  await wait(300);
  await go('a');
  await wait(1300);
  await t.send(page);
  await page.evaluate(() => { clearInterval(timer); last().answer = ''; draw(); });
  await t.card(page);
  await page.evaluate(() => {
    addEventListener('popstate', () => { state = 'idle'; turns = [{ you: 'x', answer: '<p>An older answer of the chat b.</p>' }]; draw(); }, { once: true });
    history.back();
  });
  await t.closed(page, 1500);
  await wait(1800);
  assert.strictEqual(await cards(), 0);
  assert.strictEqual((await t.stored('place:claude/b')).states.mark, 'of b');
});

test('an answer that ends with a question takes the button away', async () => {
  await begin();
  await t.shut(page);
  await page.reload();
  await button('Reopen');
  await page.evaluate(() => chat.finish('<p>Which subject should I explain to you?</p>'));
  await t.pill(page).waitFor({ state: 'detached', timeout: 3000 });
});

test('a page that throws the card out gets it back, with its puzzle', async () => {
  await begin();
  const numbers = async () => (await t.card(page)).locator('.sudoku button').allTextContents();
  const was = await numbers();
  await page.evaluate(() => document.getElementById('braintease-card').remove());
  await wait(1500);
  assert.deepStrictEqual(await numbers(), was);
  // Also when it goes before its frame is there.
  await page.reload();
  await page.locator('#braintease-card').waitFor({ state: 'attached' });
  await page.evaluate(() => document.getElementById('braintease-card').remove());
  await wait(1500);
  assert.deepStrictEqual(await numbers(), was);
  await finish();
  await t.says(page, 'Answer ready|Closes after this sudoku'); // it still counts as begun
});

test('closed, and the answer is there: a new one gets its card, however it was asked for', async () => {
  await begin();
  await t.shut(page);
  await go('b');
  await wait(300);
  await page.evaluate(() => { kept.a.at(-1).writing = false; });
  await go('a');
  await button('Resume sudoku');
  await wait(8500);
  await page.evaluate(() => chat.submit('asked with a button')); // not from the message box
  await t.card(page);
});

test('the extension was updated: the button says so and loads the page again', async () => {
  await begin();
  await t.shut(page);
  await go('b');
  await wait(600);
  await go('a');
  await button('Reopen');
  await t.inExtension(() => { setTimeout(() => chrome.runtime.reload(), 50); });
  await wait(1500);
  await t.pill(page).click();
  await button('Reload page');
  await Promise.all([page.waitForNavigation(), t.pill(page).last().click()]); // the first one is fading
});
