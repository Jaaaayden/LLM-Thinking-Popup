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

// As saved by 1.8.1: no hints, and nothing kept.
const OLD = { given: [0, 2, 3, 4, 3, 0, 1, 2, 2, 1, 0, 3, 4, 3, 2, 0], grid: [0, 2, 3, 4, 3, 0, 1, 2, 2, 1, 0, 3, 4, 3, 2, 0], step: 'easy', base: 'easy', slips: 0, elapsed: 4000 };
async function openSudoku(chat, state = OLD) {
  await t.settings({ activity: 'sudoku', onReady: 'stay' });
  await t.seed(`chatgpt/${chat}`, { sudoku: state });
  await page.close();
  page = await t.openChat(`https://chatgpt.com/c/${chat}`);
  await send();
  const card = await t.card(page);
  await card.locator('.sudoku button').first().waitFor();
  return card;
}

test('sudoku: hints cross out what is wrong, then fill a cell, and count', async () => {
  const card = await openSudoku('hints');
  const cell = (i) => card.locator('.sudoku button').nth(i);
  await card.getByRole('button', { name: '4', exact: true }).click(); // wrong in the first cell, and it clashes
  await cell(5).click();
  await card.getByRole('button', { name: 'Hint' }).click();
  await card.getByText('The crossed out 4 is wrong').waitFor();
  assert.deepStrictEqual(await card.locator('.sudoku .wrong').evaluateAll((l) => l.map((e) => e.ariaLabel)), ['row 1, column 1: 4, wrong']);
  await page.keyboard.press('h'); // the same again costs nothing
  assert.strictEqual((await t.saved('sudoku')).hints, 1);
  await card.getByRole('button', { name: 'Erase' }).click();
  await page.keyboard.press('h');
  await card.getByText('Only 1 fits here').waitFor();
  assert.strictEqual(await cell(0).textContent(), '1');
  for (const [i, n] of [[5, '4'], [10, '4'], [15, '1']]) { await cell(i).click(); await page.keyboard.press(n); }
  await card.getByText('Solved with 1 mistake and 2 hints! 3 more in a row for Easy +', { exact: true }).waitFor();
  assert.strictEqual((await t.stored('form')).sudoku.helps, 1);
  assert.strictEqual(await card.locator('.raised:visible').count(), 0);
  await page.keyboard.press('Enter');
  await card.getByRole('button', { name: 'Skip' }).waitFor();
});

test('sudoku: skip costs nothing, and the difficulty menu is the setting and loses no grid', async () => {
  const card = await openSudoku('menu');
  const numbers = () => card.locator('.sudoku button').allTextContents();
  const old = await numbers();
  await card.getByRole('button', { name: 'Skip' }).click();
  await page.waitForTimeout(200);
  const begun = await numbers();
  assert.notDeepStrictEqual(begun, old);
  assert.strictEqual(await t.stored('form'), undefined);
  assert.strictEqual(await t.stored('statsV2'), undefined);

  await page.keyboard.press('h');
  const mine = await numbers();
  // With the mouse: it is pressed, and a choice follows.
  await card.getByLabel('Difficulty').dispatchEvent('pointerdown');
  await card.getByLabel('Difficulty').focus();
  await card.getByLabel('Difficulty').selectOption('hard');
  await card.getByText('1 to 6, once each').waitFor();
  assert.strictEqual(await t.inExtension(async () => (await chrome.storage.sync.get(['baseSudoku'])).baseSudoku), 'hard');
  await page.keyboard.press('h'); // the keys go to the grid again, not to the menu
  await card.locator('.status', { hasText: /^(Only|This one is) \d/ }).waitFor();
  assert.strictEqual(await card.getByLabel('Difficulty').inputValue(), 'hard');
  await t.shut(page);
  await page.waitForTimeout(300);
  await t.pill(page).click();
  const again = await t.card(page);
  await again.getByLabel('Difficulty').selectOption('easy');
  await again.getByText('1 to 4, once each').waitFor();
  assert.deepStrictEqual(await again.locator('.sudoku button').allTextContents(), mine);
});

test('sudoku: in the difficulty menu the keys stay there, and move nothing on the grid', async () => {
  const card = await openSudoku('keys');
  const menu = card.getByLabel('Difficulty');
  const picked = () => card.locator('.sudoku .at').evaluate((e) => [...e.parentNode.children].indexOf(e));
  await menu.focus();
  await page.keyboard.press('ArrowDown');
  await card.getByText('1 to 4, once each').waitFor();
  await page.waitForTimeout(200);
  assert.deepStrictEqual([await menu.inputValue(), await menu.evaluate((e) => e === document.activeElement)], ['medium', true]);
  const at = await picked();
  await page.keyboard.press('ArrowDown');
  await card.getByText('1 to 6, once each').waitFor();
  assert.deepStrictEqual([await menu.inputValue(), await menu.evaluate((e) => e === document.activeElement)], ['hard', true]);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await card.getByText('1 to 4, once each').waitFor();
  await page.waitForTimeout(200);
  assert.deepStrictEqual([await menu.inputValue(), typeof at], ['easy', 'number']);
});

test('after a look in the difficulty menu with the mouse the next key is the puzzle\'s', async () => {
  const card = await openSudoku('look');
  const menu = card.getByLabel('Difficulty');
  for (const close of ['Escape', 'Enter']) { // closed, or the same one picked
    await menu.click();
    await page.waitForTimeout(250);
    await page.keyboard.press(close);
    await page.waitForTimeout(250);
    await page.keyboard.press('h');
    await card.locator('.status', { hasText: /^(Only|This one is) \d/ }).waitFor({ timeout: 3000 });
    assert.deepStrictEqual([await menu.inputValue(), await card.locator('.sudoku button').count()], ['easy', 16]);
    await page.keyboard.press('ArrowDown');
    assert.strictEqual(await menu.inputValue(), 'easy');
    await card.locator('.sudoku button').nth(0).click();
    await page.keyboard.press('Backspace');
  }
  // Another letter that an entry begins with, in a level game.
  await card.getByRole('tab', { name: 'Meander' }).click();
  await card.locator('.level-board').waitFor();
  await menu.click();
  await page.waitForTimeout(250);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  await page.keyboard.press('m');
  await page.waitForTimeout(250);
  assert.strictEqual(await menu.inputValue(), 'easy');
  assert.strictEqual(await t.inExtension(async () => (await chrome.storage.sync.get(['baseMeander'])).baseMeander), undefined);
});

test('sudoku: a start set in the popup is what the menu shows when the card is back', async () => {
  const card = await openSudoku('popup', { ...OLD, grid: [1, ...OLD.grid.slice(1)] });
  await t.settings({ baseSudoku: 'hard' });
  await t.shut(page);
  await page.waitForTimeout(300);
  await t.pill(page).click();
  const again = await t.card(page);
  await again.locator('.raised', { hasText: 'now Easy' }).waitFor();
  assert.deepStrictEqual([await again.getByLabel('Difficulty').inputValue(), await again.locator('.sudoku button').count()], ['hard', 16]);
  assert.notStrictEqual(again, card);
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
