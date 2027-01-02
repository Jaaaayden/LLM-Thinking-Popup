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
const send = () => t.send(page);
const endReply = () => page.evaluate(() => window.endReply());
const box = () => page.locator('#braintease-card').boundingBox();
const status = (card) => card.locator('.status').textContent();

test('waits for the start delay', async () => {
  await t.settings({ startDelay: 3 });
  await send();
  await page.waitForTimeout(2200);
  assert.strictEqual(await cards(), 0);
  await t.card(page);
});

test('leaves the answer and the message box usable', async () => {
  await send();
  await t.card(page);
  await page.keyboard.type('next question'); // the card took no focus
  assert.strictEqual(await page.locator('.box').textContent(), 'next question');
  const { width, height } = await box();
  assert.ok(width * height < 1280 * 800 * 0.25);
});

test('click-to-move solves, saves the time and marks the day', async () => {
  await send();
  const card = await t.card(page);
  await t.click(card, 'a1', 'a8');
  await card.getByText(/^Solved/).waitFor();
  await page.waitForTimeout(100);
  const stats = await t.stored('statsV2');
  assert.strictEqual(stats.solved, 1);
  assert.ok(stats.timeMs < 5000);
  assert.strictEqual(stats.streak, 1);
  // Closing and the end of the reply add nothing.
  await t.shut(page);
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
  await card.getByText(/^Solved/).waitFor();
});

test('a wrong move is taken back', async () => {
  await send();
  const card = await t.card(page);
  await t.click(card, 'a1', 'a7');
  assert.match(await status(card), /Try again/);
  await page.waitForTimeout(700);
  await t.click(card, 'a1', 'a8');
  await card.getByText(/^Solved/).waitFor();
});

// Where every piece is, in squares.
const pieces = (card) => card.evaluate(() => {
  const board = document.querySelector('.board').getBoundingClientRect();
  return [...document.querySelectorAll('.piece')].map((p) => {
    const at = p.getBoundingClientRect();
    return [(at.left - board.left) / board.width, (at.top - board.top) / board.height].map((n) => (n * 8).toFixed(1)).join(',');
  }).sort();
});
async function drag(card, from, to, ms = 0) {
  const middle = async (square) => {
    const b = await card.locator(`[data-square=${square}]`).boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  await page.mouse.move(...await middle(from));
  await page.mouse.down();
  await page.mouse.move(...await middle(to), { steps: 4 });
  if (ms) await page.waitForTimeout(ms);
  await page.mouse.up();
}
const errors = () => page.warnings.filter((w) => w.startsWith('error'));

test('wrong moves go back, whatever is grabbed meanwhile', async () => {
  await send();
  const card = await t.card(page);
  await page.waitForTimeout(300);
  const first = await pieces(card);
  const back = async (what) => {
    await page.waitForTimeout(900);
    assert.deepStrictEqual(await pieces(card), first, what);
  };
  await drag(card, 'a1', 'a7');
  await back('dragged');
  await drag(card, 'a1', 'a7');
  await drag(card, 'a7', 'a6', 600); // the wrong piece, held until after it went back
  await back('grabbed while it goes back');
  await drag(card, 'a1', 'a7');
  await drag(card, 'b1', 'b5', 600); // another piece at once
  await back('another piece at once');
  await t.click(card, 'a1', 'a7');
  await card.getByRole('button', { name: 'Hint' }).click();
  await back('a hint at once');
  assert.deepStrictEqual(errors(), []);
});

test('a wrong move goes back even when saving fails, as after an update of the extension', async () => {
  await send();
  const card = await t.card(page);
  await page.waitForTimeout(300);
  const first = await pieces(card);
  await card.evaluate(() => {
    const fail = () => { throw new Error('Extension context invalidated.'); };
    for (const name of ['set', 'get', 'remove']) Object.defineProperty(chrome.storage.local, name, { value: fail });
  });
  await drag(card, 'a1', 'a7');
  await page.waitForTimeout(900);
  assert.deepStrictEqual(await pieces(card), first);
  await card.getByText('BrainTease was updated. Reload this tab to keep saving.').waitFor();
  await t.click(card, 'a1', 'a8');
  await card.getByText(/^Solved/).waitFor();
});

test('one mistake or hint ends the streak, and the mark counts them', async () => {
  const day = await t.inExtension(() => BrainTease.stats.dayKey(new Date()));
  const clean = { how: 'clean', ms: 9000, game: 'chess', label: 900 };
  await t.store({ run: { streak: 2, best: 2, day, strict: true, marks: [clean, clean] } });
  await t.settings({ view: 'full', onReady: 'stay' });
  await send();
  let card = await t.card(page);
  await card.getByText(/find the best move/).waitFor();
  const last = () => card.locator('.marks li').last().innerText();
  await t.click(card, 'a1', 'a7');
  await card.locator('.marks li:nth-child(3)').waitFor();
  assert.deepStrictEqual([await card.locator('.count').innerText(), await last()], ['0', '1400\n1 wrong']);
  await page.waitForTimeout(600); // the piece is back
  for (let i = 0; i < 3; i++) await card.getByRole('button', { name: 'Hint' }).click(); // the third shows nothing new

  // Closed and opened again, it is still the same puzzle with the same mark.
  await t.shut(page);
  await t.closed(page);
  await t.pill(page).click();
  card = await t.card(page);
  await card.getByText(/find the best move/).waitFor();
  await endReply();
  await t.says(page, 'Answer ready|Stays open');
  await t.click(card, 'a1', 'a8');
  await card.getByText('Solved with 1 mistake and 2 hints!').waitFor();
  await page.waitForTimeout(300);
  assert.deepStrictEqual([await card.locator('.marks li').count(), await last()], [3, '1400\n1 wrong\n2 hints']);
  assert.match(await card.locator('.marks li').last().getAttribute('title'), /^Solved in \d+s · ELO: 1400 · 1 mistake · 2 hints$/);
  // With the answer there, the next one waits for a press.
  await page.waitForTimeout(1300);
  await card.getByText('Next puzzle').click();
  await card.getByText(/find the best move/).waitFor();
  assert.strictEqual(await card.getByText('Next puzzle').count(), 0);
});

test('speed and a streak move the next puzzle, and it says so', async () => {
  const day = await t.inExtension(() => BrainTease.stats.dayKey(new Date()));
  await t.store({ run: { streak: 3, best: 3, day, strict: true, marks: [] }, form: { chess: { pace: 0, usual: 60000 } } });
  await t.settings({ view: 'full', onReady: 'stay' });
  await send();
  const card = await t.card(page);
  await card.getByText('Next: your usual +20 for the streak', { exact: true }).waitFor();
  await endReply();
  await t.says(page, 'Answer ready|Stays open');
  await t.click(card, 'a1', 'a8');
  await card.getByText('Solved quickly! Next +40 ELO.').waitFor();
  await card.getByText('Next: your usual +40 for the streak, +40 for speed').waitFor();
  assert.strictEqual((await t.stored('form')).chess.pace, 1);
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
  await card.getByText(/^Solved/).waitFor();
  assert.deepStrictEqual(await page.evaluate(() => window.keysSeen), []);
  assert.strictEqual(await page.locator('.box').textContent(), '');
});

test('answer ready mid-puzzle: finish it, then it closes', async () => {
  await send();
  const card = await t.card(page);
  await t.says(page, 'BrainTease|ChatGPT is answering');
  await card.locator('[data-square=a1]').click();
  await endReply();
  await t.says(page, 'Answer ready|Closes after this puzzle');
  await page.waitForTimeout(4000);
  assert.strictEqual(await cards(), 1);
  await card.locator('[data-square=a8]').click();
  await card.getByText(/^Solved/).waitFor();
  await t.says(page, 'Answer ready|Closing');
  await t.closed(page, 2500);
});

test('nothing begun: the card closes soon after the answer', async () => {
  await send();
  await t.card(page);
  await endReply();
  await t.says(page, 'Answer ready|Closing');
  await t.closed(page, 3500);
});

test('solved by clicks, and the next one left alone: the card closes', async () => {
  await send();
  const card = await t.card(page);
  await t.click(card, 'a1', 'a8');
  await card.getByText(/^Solved/).waitFor();
  await card.getByText(/find the best move/).waitFor();
  await endReply();
  await t.says(page, 'Answer ready|Closing');
  await t.closed(page, 3500);
});

test('an answer that comes while "Solved" is on show brings no new puzzle; Enter does', async () => {
  await t.settings({ onReady: 'stay' });
  await send();
  const card = await t.card(page);
  await t.click(card, 'a1', 'a8');
  await card.getByText(/^Solved/).waitFor();
  await endReply();
  await card.getByText('Next puzzle').waitFor();
  await page.waitForTimeout(1500);
  assert.strictEqual(await card.getByText(/^Solved/).count(), 1);
  await card.locator('.board').press('Enter');
  await card.getByText(/find the best move/).waitFor();
});

test('sound switched off in another tab is off in an open card at once', async () => {
  await send();
  const card = await t.card(page);
  await card.getByRole('button', { name: 'Sound on' }).waitFor();
  await t.settings({ sound: false });
  await card.getByRole('button', { name: 'Sound off' }).waitFor();
});

test('Close now keeps the puzzle for the next wait, and one more puzzle is allowed', async () => {
  await send();
  let card = await t.card(page);
  await card.locator('[data-square=a1]').click();
  await endReply();
  await page.locator('#braintease-card').getByText('Close now').click();
  await t.closed(page);
  await send();
  card = await t.card(page);
  await t.click(card, 'a1', 'a8');
  await card.getByText(/^Solved/).waitFor();
  assert.strictEqual(await card.getByText('Next puzzle').count(), 0); // it comes by itself
  await card.getByText(/find the best move/).waitFor();
  await card.locator('.piece').first().waitFor();
  await card.locator('.board').click();
  await endReply();
  await t.says(page, 'Answer ready|Closes after this puzzle');
});

test('the next prompt takes "Answer ready" away at once and keeps the card', async () => {
  await t.settings({ startDelay: 3 });
  await send();
  const card = await t.card(page);
  await card.locator('[data-square=a1]').click();
  await endReply();
  await t.says(page, 'Answer ready|Closes after this puzzle');
  await send();
  await t.says(page, 'BrainTease|ChatGPT is answering', 1000);
  await endReply(); // a short reply this time
  await t.says(page, 'Answer ready|Closes after this puzzle');
});

test('"Stay open" stays', async () => {
  await t.settings({ onReady: 'stay' });
  await send();
  await t.card(page);
  await endReply();
  await t.says(page, 'Answer ready|Stays open');
  await page.waitForTimeout(4000);
  assert.strictEqual(await cards(), 1);
});

test('Close, and Esc twice, close, and the card stays away for that reply', async () => {
  await send();
  await t.shut(page); // before the frame has loaded
  await page.waitForTimeout(1200);
  assert.strictEqual(await cards(), 0);
  await endReply();
  await page.waitForTimeout(1000);

  await send();
  let card = await t.card(page);
  await card.locator('.status').click();
  await t.escape(page);
  await page.waitForTimeout(400);
  assert.strictEqual(await cards(), 0);
  await endReply();
  await page.waitForTimeout(1000);

  // In the message box, Esc is the site's.
  await send();
  card = await t.card(page);
  await page.click('.box');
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
  await t.shut(page);
  await endReply();
  await page.waitForTimeout(1000);
  await setPuzzle(DAILY);
  await send(); // in the same chat
  card = await t.card(page);
  assert.match(await status(card), /Where you left off/);
  assert.match(await card.locator('.time').textContent(), /^[2-9]s/);
  await t.click(card, 'h6', 'f7');
  await card.getByText(/^Solved/).waitFor();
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
  const { seen } = await t.stored('chessHistory');
  assert.strictEqual(new Set(seen).size, 2);
});

test('the daily puzzle is fetched on the side and comes next', async () => {
  await t.inExtension(() => chrome.storage.local.remove(['daily']));
  await send();
  const card = await t.card(page);
  await card.getByText(/^Puzzle · ELO:/).waitFor();
  await page.waitForTimeout(300);
  await card.getByText('Skip').click();
  await card.getByText('Daily puzzle · ELO: 1400').waitFor();
  await card.getByText('Skip').click();
  await card.getByText(/^Puzzle · ELO:/).waitFor();
});

test('the video plays in a frame that sends YouTube a referrer', async () => {
  await t.settings({ activity: 'video' });
  await send();
  await t.card(page);
  await page.waitForTimeout(500);
  const request = t.requests.find((r) => r.url.startsWith('https://www.youtube.com/embed/'));
  assert.strictEqual(request.headers.referer, 'https://chatgpt.com/');
  await t.shut(page);
  await page.waitForTimeout(400);
  assert.ok(!page.frames().some((f) => f.url().includes('youtube')));
});
