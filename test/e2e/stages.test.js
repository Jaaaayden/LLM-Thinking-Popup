// Plays every stage of a wait on the mock page of each site.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert');
const { start } = require('./browser');
const { sites } = require('../sites');

const NAMES = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini', grok: 'Grok', perplexity: 'Perplexity' };
const PUZZLE = { day: null, puzzle: { id: 'p', fen: '6k1/5ppp/8/8/8/8/5PPP/RR4K1 w - - 0 1', moves: ['a1a8'], lead: false, daily: true } };
const QUESTION = '<p>One question first:</p><p>How many hours a day can you study?</p><ul><li>Less than 1</li><li>1 to 2</li></ul>';
const LONG = `<p>${'Plants store the energy of light as sugar. '.repeat(16)}</p>`;

let t;
before(async () => { t = await start(); });
after(() => t.close());
beforeEach(() => t.inExtension(async (puzzle) => {
  await chrome.storage.local.clear();
  await chrome.storage.sync.clear();
  await chrome.storage.sync.set({ startDelay: 0 });
  await chrome.storage.local.set({ daily: { ...puzzle, day: BrainTease.stats.dayKey(new Date()) } });
}, PUZZLE));

const finish = (page, answer) => page.evaluate((a) => chat.finish(a), answer);
const count = (page) => page.locator('#braintease-card').count();
const time = (card) => card.locator('.time').textContent();

for (const [id, site] of Object.entries(sites)) {
  test(`${NAMES[id]}: answering, question, answering again, ready, closed`, async () => {
    const page = await t.openChat(site.url);
    await t.send(page);
    const card = await t.card(page);
    await t.says(page, `BrainTease|${NAMES[id]} is answering`);
    assert.notStrictEqual(new URL(page.url()).pathname, new URL(site.url).pathname, 'the new chat has its address');
    await card.locator('[data-square=a1]').click();

    // The question is a reply in plain text.
    await finish(page, QUESTION);
    await t.says(page, 'Question for you|Your puzzle is paused');
    await card.getByText('Your place is kept').waitFor();
    const paused = await time(card);
    await page.waitForTimeout(2500);
    assert.strictEqual(await time(card), paused);
    assert.strictEqual(await count(page), 1);

    // The user answers; the AI goes on, and so does the same puzzle.
    await t.send(page, 'About 2');
    await t.says(page, `BrainTease|${NAMES[id]} is answering`);
    assert.strictEqual(await card.locator('#paused').isVisible(), false);
    await card.locator('[data-square=a8]').waitFor();
    assert.strictEqual(await card.locator('.square.picked').count(), 1, 'the picked piece is still picked');

    // An offer at the end is not a question.
    await finish(page, `${LONG}<p>Want me to add examples?</p>`);
    await t.says(page, 'Answer ready|Closes after this puzzle');
    await card.locator('[data-square=a8]').click();
    await t.closed(page);
    assert.deepStrictEqual(page.warnings.filter((w) => /BrainTease|error/i.test(w)), []);
    await page.close();
  });

  test(`${NAMES[id]}: leaving for another chat in the middle, and a reply too short to show`, async () => {
    await t.settings({ startDelay: 3 });
    const page = await t.openChat(site.url);
    await t.send(page);
    await page.waitForTimeout(1500);
    await finish(page, '<p>Yes.</p>');
    await page.waitForTimeout(2500);
    assert.strictEqual(await count(page), 0);

    await t.settings({ startDelay: 0 });
    await t.send(page);
    const card = await t.card(page);
    await card.locator('[data-square=a1]').click();
    await page.evaluate(() => chat.open('another'));
    await t.closed(page); // it waits in its own chat, see chats.test.js
    await page.waitForTimeout(1500);
    assert.strictEqual(await count(page), 0);
    assert.strictEqual(await t.pill(page).count(), 0);
    await page.close();
  });

  test(`${NAMES[id]}: with every known mark gone it still opens, and says so once`, async () => {
    const page = await t.openChat(site.url);
    await page.evaluate(() => { window.renamed = true; });
    await t.send(page);
    await t.card(page);
    await page.waitForTimeout(9500);
    assert.strictEqual(page.warnings.filter((w) => w.includes('adapter stale')).length, 1);
    assert.strictEqual(await count(page), 1);
    await finish(page);
    await t.closed(page, 10000);
    await page.close();
  });
}

test('a question card pauses in the middle of a reply, a choice goes on', async () => {
  for (const [id, kind] of [['claude', 'question'], ['claude', 'permission'], ['grok', 'question']]) {
    const page = await t.openChat(sites[id].url);
    await t.send(page);
    const card = await t.card(page);
    await card.locator('[data-square=a1]').click();
    await page.evaluate((k) => chat.ask(k), kind);
    await t.says(page, 'Question for you|Your puzzle is paused');
    await page.locator('[role=option], [data-approval-prompt] button').first().click();
    await t.says(page, `BrainTease|${NAMES[id]} is answering`);
    await page.close();
  }
});

test('Esc asks, then closes the card, and never reaches the site, where it could stop the answer', async () => {
  const page = await t.openChat(sites.perplexity.url);
  await t.send(page);
  await t.card(page);
  const keys = () => page.evaluate(() => window.keysSeen.filter((k) => k.startsWith('Escape')));
  // With the focus on the page, outside the message box.
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Escape');
  await t.says(page, 'Close it?|Esc again closes');
  await page.locator('#braintease-card').getByText('Keep playing').click();
  await t.says(page, 'BrainTease|Perplexity is answering');
  await page.keyboard.press('Escape');
  await t.says(page, 'Close it?|Esc again closes');
  await t.says(page, 'BrainTease|Perplexity is answering', 7000); // no answer means no
  await t.escape(page);
  await t.closed(page);
  assert.deepStrictEqual(await keys(), []);

  // Held down in the card: the page gets the focus back, but not the key.
  await page.evaluate(() => chat.finish());
  await page.waitForTimeout(1000);
  await t.send(page);
  await t.card(page).then((c) => c.locator('.status').click());
  await page.keyboard.down('Escape');
  for (let i = 0; i < 5; i++) await page.keyboard.down('Escape'); // held down is one press
  await page.waitForTimeout(300);
  assert.strictEqual(await count(page), 1);
  await page.keyboard.up('Escape');
  await page.keyboard.down('Escape');
  await t.closed(page);
  await page.keyboard.down('Escape'); // repeats
  await page.keyboard.up('Escape');
  assert.deepStrictEqual(await keys(), []);
  assert.strictEqual(await page.evaluate(() => state), 'answering');
  // The next one is the site's again.
  await page.keyboard.press('Escape');
  assert.deepStrictEqual(await keys(), ['Escape', 'Escape up']);
  await page.close();
});

test('a question while the card is closed: nothing opens until the AI goes on', async () => {
  const page = await t.openChat(sites.claude.url);
  await t.send(page);
  await t.card(page);
  await page.evaluate(() => chat.ask());
  await t.says(page, 'Question for you|Your puzzle is paused');
  await t.shut(page);
  await t.closed(page);
  await page.waitForTimeout(1000);
  assert.strictEqual(await count(page), 0);
  await page.evaluate(() => chat.resume());
  await t.card(page);
  // Closed while it writes: it stays away for that reply, also after a card.
  await t.shut(page);
  await page.evaluate(() => chat.ask());
  await page.waitForTimeout(600);
  await page.evaluate(() => chat.resume());
  await page.waitForTimeout(1200);
  assert.strictEqual(await count(page), 0);
  await page.close();
});

test('a wrong "question" can be waved away', async () => {
  const page = await t.openChat(sites.chatgpt.url);
  await t.send(page);
  const card = await t.card(page);
  await finish(page, QUESTION);
  await t.says(page, 'Question for you|Your puzzle is paused');
  await card.getByText('Carry on anyway').click();
  await t.click(card, 'a1', 'a8');
  await card.getByText(/^Solved in/).waitFor();
  await page.close();
});

test('a video pauses for a question, and the card closes when it ends', async () => {
  await t.settings({ activity: 'video' });
  await t.store({ videoLinks: 'https://youtu.be/aaaaaaaaaaa\nhttps://youtu.be/bbbbbbbbbbb' });
  const page = await t.openChat(sites.claude.url);
  await t.send(page);
  const card = await t.card(page);
  const player = async () => {
    for (;;) {
      const f = page.frames().find((frame) => frame.url().includes('youtube.com/embed'));
      if (f && await f.evaluate(() => !!window.video).catch(() => false)) return f;
      await page.waitForTimeout(50);
    }
  };
  const state = async () => (await player()).evaluate(() => video.state);
  await player();
  await page.waitForTimeout(500);
  await page.evaluate(() => chat.ask());
  await t.says(page, 'Question for you|Your video is paused');
  assert.strictEqual(await state(), 2);
  await page.evaluate(() => chat.resume());
  await t.says(page, 'BrainTease|Claude is answering');
  assert.strictEqual(await state(), 1);

  // One that ends during the wait makes room for the next.
  const first = await card.locator('.video-text').textContent();
  await (await player()).evaluate(() => video.end());
  await page.waitForTimeout(600);
  assert.notStrictEqual(await card.locator('.video-text').textContent(), first);
  await page.evaluate(() => chat.finish());
  await t.says(page, 'Answer ready|Closes after this video');
  await (await player()).evaluate(() => video.end());
  await t.says(page, 'Answer ready|Closing');
  await t.closed(page);
  await page.close();
});

test('cards: with the answer ready, the card at hand is the last one', async () => {
  await t.settings({ activity: 'cards' });
  await t.store({ decks: [{ id: '1', name: 'n', text: 'a :: b\nc :: d' }] });
  const page = await t.openChat(sites.claude.url);
  await t.send(page);
  const card = await t.card(page);
  await card.getByText('Show answer').click();
  await finish(page);
  await t.says(page, 'Answer ready|Closes after this card');
  await card.getByText('Got it').click();
  await card.getByText('Card done.').waitFor();
  await t.closed(page);
  await page.close();
});

test('another activity picked with the answer ready: named in the header, and the card waits for it', async () => {
  const page = await t.openChat(sites.claude.url);
  await t.send(page);
  const card = await t.card(page);
  await card.locator('[data-square=a1]').click();
  await finish(page);
  await t.says(page, 'Answer ready|Closes after this puzzle');
  for (const [id, unit] of [['sudoku', 'sudoku'], ['meander', 'level'], ['chess', 'puzzle'], ['sudoku', 'sudoku']]) {
    await card.locator(`#tabs [data-id=${id}]`).click();
    await t.says(page, `Answer ready|Closes after this ${unit}`);
  }
  await page.waitForTimeout(3000);
  assert.strictEqual(await count(page), 1, 'it does not close on the one just picked');
  // No cards to learn: nothing to wait for.
  await card.locator('#tabs [data-id=cards]').click();
  await t.says(page, 'Answer ready|Closing');
  await t.closed(page);
  await page.close();
});

test('full screen and back: same puzzle, same stage, always a way out', async () => {
  const page = await t.openChat(sites.claude.url);
  await t.send(page);
  let card = await t.card(page);
  await card.locator('[data-square=a1]').click();
  const box = () => page.locator('#braintease-card').evaluate((e) => [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight]);
  const small = await box();
  const view = page.locator('#braintease-card .view');
  await view.click();
  assert.deepStrictEqual(await box(), [0, 0, 1280, 800]);
  assert.strictEqual(await card.locator('.square.picked').count(), 1);
  assert.strictEqual(await t.inExtension(async () => (await chrome.storage.sync.get(['view'])).view), 'full');

  // A question: "Answer it" makes room without changing the setting.
  await page.evaluate(() => chat.ask());
  await t.says(page, 'Question for you|Your puzzle is paused');
  await page.waitForTimeout(400);
  await page.locator('#braintease-card').getByText('Answer it').click();
  await page.waitForTimeout(400);
  assert.deepStrictEqual(await box(), small);
  await page.locator('[role=option]').first().click();
  await t.says(page, 'BrainTease|Claude is answering');
  assert.deepStrictEqual(await box(), [0, 0, 1280, 800]);
  assert.strictEqual(await card.locator('.square.picked').count(), 1);

  await page.evaluate(() => chat.finish());
  await t.says(page, 'Answer ready|Closes after this puzzle');
  await page.keyboard.press('Escape'); // drops the picked piece
  await t.escape(page);
  await t.closed(page);

  // The next one opens full screen, and shrinks for good.
  await t.send(page);
  card = await t.card(page);
  assert.deepStrictEqual(await box(), [0, 0, 1280, 800]);
  await page.waitForTimeout(400);
  await view.click();
  await page.waitForTimeout(400);
  assert.deepStrictEqual(await box(), small);
  assert.strictEqual(await t.inExtension(async () => (await chrome.storage.sync.get(['view'])).view), 'small');
  await page.close();
});

test('an activity frame that never comes is explained, and can be closed', async () => {
  const page = await t.openChat(sites.claude.url);
  await page.evaluate(() => new MutationObserver(() => {
    document.getElementById('braintease-card')?.shadowRoot.querySelector('.app')?.remove();
  }).observe(document.documentElement, { childList: true }));
  await t.send(page);
  await page.locator('#braintease-card').getByText(/could not load/).waitFor({ timeout: 8000 });
  await finish(page);
  await t.says(page, 'Answer ready|Closing');
  await t.closed(page);
  await page.close();
});
