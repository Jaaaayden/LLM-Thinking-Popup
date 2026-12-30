// Going between chats, closing by accident, and what goes on from where it was.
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
const count = () => page.locator('#braintease-card').count();
const grid = (card) => card.locator('.sudoku button').allTextContents().then((l) => l.join(','));
// Puts a number into the first empty cell.
async function begin(card) {
  await card.locator('.sudoku button').first().waitFor();
  await card.locator('.sudoku button:not(.given)').first().click();
  await page.keyboard.press('1');
  return grid(card);
}
const go = (chat) => page.evaluate((c) => chat.open(c), chat);

test('two chats, two puzzles: each card goes and comes with its chat', async () => {
  await t.send(page);
  const inA = await begin(await t.card(page));
  await go('b');
  await t.closed(page, 1500);
  assert.strictEqual(await t.pill(page).count(), 0); // it was not closed by accident

  await t.send(page);
  let card = await t.card(page);
  const inB = await begin(card);
  assert.notStrictEqual(inA, inB);

  // Back in A, which still answers: its own puzzle, without the start delay.
  await t.settings({ startDelay: 10 });
  await go('a');
  await t.closed(page, 1500);
  card = await t.card(page);
  await card.getByText(/^1 to \d, once each/).waitFor();
  assert.strictEqual(await grid(card), inA);
  assert.strictEqual(await count(), 1);
  // It is in the middle of something, so the end of the answer waits for it.
  await page.evaluate(() => chat.finish());
  await t.says(page, 'Answer ready|Closes after this sudoku');

  await go('b');
  await t.closed(page, 1500);
  card = await t.card(page);
  assert.strictEqual(await grid(card), inB);
});

test('a chat whose answer is there already: nothing in the way, only an offer to go on', async () => {
  await t.send(page);
  const inA = await begin(await t.card(page));
  await page.evaluate(() => chat.finish());
  await t.says(page, 'Answer ready|Closes after this sudoku');
  await go('b');
  await t.closed(page, 1500);
  await page.waitForTimeout(1500);
  assert.strictEqual(await count(), 0);
  await go('a');
  await t.pill(page).getByText('Resume sudoku').waitFor({ timeout: 4000 });
  assert.strictEqual(await count(), 0);
  await t.pill(page).click();
  assert.strictEqual(await grid(await t.card(page)), inA);
});

test('a new chat that gets its address keeps its card and its puzzle', async () => {
  await page.close();
  page = await t.openChat('https://claude.ai/new');
  await t.send(page);
  const card = await t.card(page);
  const was = await begin(card);
  await page.waitForTimeout(2500);
  assert.match(page.url(), /\/chat\/chat-1$/);
  assert.strictEqual(await count(), 1);
  assert.strictEqual(await grid(card), was);
  const { places, ...all } = await t.inExtension(() => chrome.storage.local.get(null));
  assert.deepStrictEqual(places.map(([name]) => name), ['claude/chat-1']);
  assert.deepStrictEqual(Object.keys(all).filter((k) => k.startsWith('place:')), ['place:claude/chat-1']);
});

test('a new chat that asks before it writes, and one left by a link before its answer began', async () => {
  await page.close();
  page = await t.openChat('https://claude.ai/new');
  await t.send(page);
  await page.evaluate(() => { document.querySelector('[data-mock]')?.remove(); chat.ask(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => chat.resume());
  await t.card(page);
  await page.waitForTimeout(1800);
  assert.strictEqual(await count(), 1);
  await page.evaluate(() => {
    const link = document.createElement('a');
    link.href = '/chat/b';
    link.textContent = 'b';
    link.style.cssText = 'position:fixed;top:4px;left:4px';
    link.onclick = (e) => { e.preventDefault(); chat.open('b'); };
    document.body.append(link);
  });
  await page.locator('a[href="/chat/b"]').click();
  await t.closed(page, 1000);
  await page.waitForTimeout(1500);
  assert.strictEqual(await count(), 0);

  // "New chat", pressed before the answer has begun.
  await t.send(page);
  await t.card(page);
  await page.evaluate(() => {
    chat.finish('<p></p>');
    document.querySelectorAll('[data-testid="assistant-message"]').forEach((e) => e.remove());
    history.pushState({}, '', '/new');
  });
  await t.closed(page, 1000);
});

test('a new chat whose answer is done at once is not taken for another chat', async () => {
  await t.settings({ onReady: 'stay' });
  await page.close();
  page = await t.openChat('https://claude.ai/new');
  for (const wait of [250, 700]) {
    await t.send(page);
    await page.waitForTimeout(wait);
    await page.evaluate(() => chat.finish());
    await t.says(page, 'Answer ready|Stays open');
    await page.waitForTimeout(1800);
    assert.strictEqual(await count(), 1);
    await t.shut(page);
    await page.close();
    page = await t.openChat('https://claude.ai/new');
  }
});

test('closed before the new chat had its address: the puzzle is still its own', async () => {
  await page.close();
  page = await t.openChat('https://claude.ai/new');
  await t.send(page);
  const was = await begin(await t.card(page));
  await t.shut(page);
  await t.closed(page);
  await page.waitForTimeout(2000);
  await t.pill(page).click();
  assert.strictEqual(await grid(await t.card(page)), was);
  assert.deepStrictEqual((await t.stored('places')).map(([name]) => name), ['claude/chat-1']);
});

test('closed by accident: a small button by the top right buttons brings it back, then fades', async () => {
  await page.evaluate(() => {
    const share = document.createElement('button');
    share.id = 'share';
    share.textContent = 'Share';
    share.style.cssText = 'position:fixed;top:10px;right:16px;width:90px;height:36px;display:block;font-size:14px!important';
    document.body.append(share);
  });
  await t.send(page);
  const was = await begin(await t.card(page));
  await t.shut(page);
  await t.closed(page);
  const pill = t.pill(page);
  assert.strictEqual(await pill.textContent(), 'ClosedReopen');
  const [at, share] = [await pill.boundingBox(), await page.locator('#share').boundingBox()];
  assert.ok(at.x + at.width <= share.x && at.x > 900 && Math.abs(at.y + at.height / 2 - share.y - share.height / 2) < 3, JSON.stringify([at, share]));
  await pill.click();
  const card = await t.card(page);
  assert.strictEqual(await grid(card), was);
  assert.strictEqual(await pill.count(), 0);

  await t.shut(page);
  await pill.waitFor();
  await pill.waitFor({ state: 'detached', timeout: 8000 });
  assert.strictEqual(await count(), 0);
  // Closing it because the answer is there leaves nothing behind.
  await page.evaluate(() => chat.finish());
  await page.waitForTimeout(1000);
  await t.send(page);
  await t.card(page);
  await page.evaluate(() => chat.finish());
  await t.closed(page);
  await page.waitForTimeout(300);
  assert.strictEqual(await pill.count(), 0);
});

test('closed by hand in one chat: it stays away there, also after a look at another', async () => {
  await t.send(page);
  await t.card(page);
  await t.shut(page);
  await go('b');
  await page.waitForTimeout(700);
  assert.strictEqual(await t.pill(page).count(), 0);
  await go('a');
  await page.waitForTimeout(3000);
  assert.strictEqual(await count(), 0);
  await page.evaluate(() => chat.finish());
  await page.waitForTimeout(1200);
  await t.send(page); // the next answer is another matter
  await t.card(page);
});

const reload = () => page.reload();
const away = async () => { await go('b'); await page.waitForTimeout(600); await go('a'); };
for (const [name, leave] of [['the page loaded again', reload], ['back from another chat', away]]) {
  test(`${name}, still answering: a closed card is offered until the answer is there`, async () => {
    await t.settings({ startDelay: 10 }); // it does not wait for that
    await t.send(page);
    await page.waitForTimeout(300);
    await t.inExtension(() => chrome.storage.sync.set({ startDelay: 0 }));
    await page.evaluate(() => chat.finish());
    await page.waitForTimeout(1000);
    await t.send(page);
    const was = await begin(await t.card(page));
    await t.settings({ startDelay: 10 });
    await t.shut(page);
    await leave();
    const pill = t.pill(page);
    await pill.getByText('Reopen').waitFor({ timeout: 4000 });
    assert.strictEqual(await pill.textContent(), 'Your sudokuReopen');
    assert.strictEqual(await count(), 0);
    await page.waitForTimeout(7000); // longer than the few seconds it has otherwise
    assert.strictEqual(await pill.count(), 1);
    await pill.click();
    assert.strictEqual(await grid(await t.card(page)), was);

    await t.shut(page);
    await leave();
    await pill.getByText('Reopen').waitFor({ timeout: 4000 });
    await page.evaluate(() => chat.finish());
    await pill.waitFor({ state: 'detached', timeout: 2500 });
    assert.strictEqual(await count(), 0);
  });

  test(`${name}, still answering: a card that was open comes back by itself`, async () => {
    await t.send(page);
    const was = await begin(await t.card(page));
    await t.settings({ startDelay: 10 });
    await leave();
    await page.waitForTimeout(700); // the old card has gone
    const card = await t.card(page);
    await card.locator('.sudoku button').first().waitFor();
    assert.strictEqual(await grid(card), was);
    assert.strictEqual(await t.pill(page).count(), 0);
  });

  test(`${name}, answer there: what was begun is offered for a few seconds, open or closed`, async () => {
    for (const closed of [false, true]) {
      await t.send(page);
      const was = await begin(await t.card(page));
      if (closed) await t.shut(page);
      await page.evaluate(() => chat.finish());
      await page.waitForTimeout(1200);
      await leave();
      const pill = t.pill(page);
      await pill.getByText('Resume sudoku').waitFor({ timeout: 5000 });
      assert.strictEqual(await count(), 0);
      await pill.waitFor({ state: 'detached', timeout: 8000 });
      await leave(); // missed it: there is another chance
      await pill.getByText('Resume sudoku').click({ timeout: 5000 });
      const card = await t.card(page);
      assert.strictEqual(await grid(card), was);
      await t.shut(page);
      await t.closed(page);
      await page.evaluate(() => { document.querySelector('#braintease-pill')?.remove(); });
    }
  });
}

test('loaded again: nothing begun is not offered, and a new prompt gets its card', async () => {
  await t.send(page);
  await t.card(page);
  await t.shut(page);
  await page.evaluate(() => chat.finish());
  await page.waitForTimeout(1000);
  await reload();
  await page.waitForTimeout(3000);
  assert.strictEqual(await t.pill(page).count(), 0);
  await t.send(page);
  await t.card(page);
  assert.strictEqual(await t.pill(page).count(), 0);
});

const player = async (on = page) => {
  for (let i = 0; i < 200; i++) {
    const f = on.frames().find((frame) => frame.url().includes('youtube.com/embed') && !frame.isDetached());
    if (f && await f.evaluate(() => window.video?.state === 1).catch(() => false)) return f;
    await on.waitForTimeout(50);
  }
  throw new Error('no video plays');
};
const watching = (frame) => new URL(frame.url()).pathname.split('/').pop();

test('a video goes on where it was: after another tab of the card, in another chat, in another browser tab', async () => {
  await t.settings({ activity: 'video' });
  await t.store({ videoLinks: 'https://youtu.be/aaaaaaaaaaa\nhttps://youtu.be/bbbbbbbbbbb\nhttps://youtu.be/ccccccccccc' });
  await t.send(page);
  let card = await t.card(page);
  let video = await player();
  const id = watching(video);
  await video.evaluate(() => { window.postMessage('{}', '*'); video.seek(95); });
  await page.waitForTimeout(600);
  await card.locator('#tabs [data-id=chess]').click();
  await card.locator('.board').waitFor();
  await card.locator('#tabs [data-id=video]').click();
  const near = async (frame, from, what) => {
    assert.strictEqual(watching(frame), id, what);
    const start = Number(new URL(frame.url()).searchParams.get('start'));
    assert.ok(start >= from - 5 && start <= from + 3, `${what}: ${start}`);
  };
  video = await player();
  await near(video, 95, 'another tab of the card');
  await card.getByText(/from 1:3\d/).waitFor();

  await video.evaluate(() => video.seek(120));
  await page.waitForTimeout(600);
  await go('b');
  await t.closed(page, 1500);
  await t.send(page);
  card = await t.card(page);
  await near(await player(), 120, 'another chat');

  await page.waitForTimeout(500);
  await t.shut(page);
  const other = await t.openChat('https://gemini.google.com/app');
  await t.send(other);
  await t.card(other);
  await near(await player(other), 120, 'another browser tab');
  // The end is the end: the next one starts from 0.
  await (await player(other)).evaluate(() => video.end());
  for (let i = 0; i < 60; i++) {
    const f = other.frames().find((frame) => frame.url().includes('youtube.com/embed'));
    if (f && watching(f) !== id) break;
    await other.waitForTimeout(50);
  }
  const next = await player(other);
  assert.notStrictEqual(watching(next), id);
  assert.strictEqual(new URL(next.url()).searchParams.get('start'), null);
  await other.close();
});

test('the video stays between the tabs and its title, small and full', async () => {
  await t.settings({ activity: 'video' });
  await t.send(page);
  const card = await t.card(page);
  await player();
  const check = async (what) => {
    await page.waitForTimeout(500);
    const app = await page.locator('#braintease-card iframe.app').boundingBox();
    const stage = await page.locator('#braintease-card iframe.stage').boundingBox();
    // Boxes of the frame are in page pixels already.
    const tabs = await card.locator('#tabs').boundingBox();
    const text = await card.locator('.video-text').boundingBox();
    const seen = JSON.stringify({ app, stage, tabs, text });
    assert.ok(stage.y >= tabs.y + tabs.height && stage.y + stage.height <= text.y + 1, `${what}: ${seen}`);
    assert.ok(stage.x >= app.x && stage.x + stage.width <= app.x + app.width, `${what}: ${seen}`);
    assert.ok(stage.width >= app.width * 0.75 || stage.height >= app.height * 0.65, `${what}: ${seen}`);
    assert.ok(Math.abs(stage.width / stage.height - 16 / 9) < 0.03, `${what}: ${seen}`);
  };
  await check('small');
  await page.locator('#braintease-card .view').click();
  await check('full');
  await card.locator('#tabs [data-id=sudoku]').click(); // the tabs can be reached
  await card.locator('.sudoku').waitFor();
});

test('sudoku: times instead of a streak, and quick clean solves make the next grid harder', async () => {
  await page.close();
  const full = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
  const given = full.map((n, i) => (i === 15 ? 0 : n));
  await t.store({ run: { streak: 2, best: 2, day: '', marks: [] }, form: { sudoku: { up: 0, points: 1, at: Date.now(), usual: { easy: 60000 }, best: { easy: 40000 } } } });
  await t.seed('claude/a', { sudoku: { given, grid: given, step: 'easy', elapsed: 3000 } });
  page = await t.openChat('https://claude.ai/chat/a');
  await t.send(page);
  const card = await t.card(page);
  await card.locator('.mine', { hasText: 'best 40s' }).waitFor();
  assert.strictEqual(await card.locator('.chip:visible, .flame:visible').count(), 0);
  await card.getByRole('button', { name: '1', exact: true }).click();
  await card.getByText(/^Solved/).waitFor();
  await card.locator('.mine', { hasText: /best [3-9]s/ }).waitFor();
  await page.waitForTimeout(200);
  await page.keyboard.press('Enter');
  await card.locator('.raised', { hasText: 'now Easy +' }).waitFor();
  assert.strictEqual((await t.saved('sudoku')).step, 'easy2');
  assert.strictEqual((await t.stored('run')).streak, 2); // chess only
  assert.strictEqual((await t.stored('form')).sudoku.today, 1);
});
