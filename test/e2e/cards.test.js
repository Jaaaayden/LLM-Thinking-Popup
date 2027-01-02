// Every way to import, from the drop area to a reviewed card in a chat page.
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { start } = require('./browser');
const contrast = require('./contrast');

const ANKI = path.join(__dirname, '..', 'fixtures', 'anki');
const ANSWER = `<h2>Cell energy</h2><p>The two <strong>main</strong> molecules:</p>
  <ul><li><p><strong>ATP</strong>: carries energy</p></li><li><p><strong>NADPH</strong>: carries electrons</p></li></ul>
  <p><strong>Glucose</strong> is made last.</p><h3>Yield</h3><p id="yield">About <b>two</b> ATP per electron pair.</p>`;

let t;
let page; // the chat
let cards; // the cards page
before(async () => { t = await start(); t.context.setDefaultTimeout(10000); });
after(() => t.close());
beforeEach(async () => {
  await t.inExtension(async () => {
    await chrome.storage.local.clear();
    await chrome.storage.session.clear();
    await chrome.storage.sync.clear();
    await chrome.storage.sync.set({ startDelay: 0, activity: 'cards' });
  });
});
afterEach(async () => { await page?.close(); await cards?.close(); page = cards = null; });

async function openCards(hash = '') {
  const base = await t.inExtension(() => chrome.runtime.getURL('src/notes/notes.html'));
  cards = await t.context.newPage();
  cards.errors = [];
  cards.on('pageerror', (e) => cards.errors.push(e.message));
  cards.on('console', (m) => { if (m.type() === 'error') cards.errors.push(m.text()); });
  await cards.goto(base + hash);
  await cards.locator('main:not([hidden])').waitFor(); // it reads the decks first
  return cards;
}
async function paste(text) {
  await cards.bringToFront();
  await cards.focus('#paste');
  await cards.evaluate((value) => navigator.clipboard.writeText(value), text);
  await cards.keyboard.press('Control+V');
}
const drop = (name) => cards.setInputFiles('#files', path.join(ANKI, name));
const saveButton = (label) => cards.locator('#save', { hasText: label });
async function openCard() {
  page = await t.openChat('https://claude.ai/');
  await t.send(page);
  const card = await t.card(page);
  await page.waitForTimeout(500); // it slides in, and a click must not miss it
  return card;
}
async function review(card, front, back) {
  await card.locator('.front', { hasText: front }).click();
  await page.keyboard.press('Space');
  await card.locator('.back', { hasText: back }).waitFor();
  await page.keyboard.press('2');
}

test('the cards page in narrow windows: nothing sticks out, and why a card is left out stands below it', async () => {
  await openCards();
  await cards.fill('#paste', 'photosynthesis\thow plants turn light into sugar\nmitosis\tone cell divides into two alike\nmitosis\tone cell divides into two alike');
  await cards.locator('#drafts .card').nth(2).waitFor();
  for (const width of [1280, 860, 700, 520]) {
    await cards.setViewportSize({ width, height: 800 });
    const seen = await cards.evaluate(() => {
      const box = (e) => e.getBoundingClientRect();
      const row = document.querySelectorAll('#drafts .card')[2];
      const [answer, why, head] = [row.querySelectorAll('textarea')[1], row.querySelector('.why'), document.querySelectorAll('.head b')[1]].map(box);
      return {
        out: [...document.querySelectorAll('aside > *, main:not([hidden]) *')].filter((e) => box(e).width && box(e).right > innerWidth + 1).map((e) => e.id || e.className || e.tagName),
        below: why.top >= answer.bottom - 1,
        straight: Math.abs(answer.left - head.left) < 9
      };
    });
    assert.deepStrictEqual(seen, { out: [], below: width <= 860, straight: true }, `${width}`);
  }
});

test('the Import button is whole at every width, with pasted notes and a deck to add to; and all can be read', async () => {
  await t.inExtension(() => BrainTease.decks.add({ name: 'A deck with quite a long name', source: 'separated' }, [{ front: 'a', back: 'b' }]));
  await openCards('#import');
  await cards.fill('#paste', '## Topic one\n**term**: meaning\nCapital of Peru :: Lima');
  await cards.locator('#result').waitFor();
  for (const width of [1280, 1000, 861, 860, 700, 420]) {
    await cards.setViewportSize({ width, height: 800 });
    const out = await cards.evaluate(() => [...document.querySelectorAll('.save, .save > *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.id || e.className));
    assert.deepStrictEqual(out, [], `${width}`);
  }
  const read = async () => { const { count, low } = await contrast(cards); assert.ok(count > 8); assert.deepStrictEqual(low, []); };
  await read();
  await cards.locator('#list button').first().click();
  await cards.locator('#rows .card').first().waitFor();
  await read();
});

test('quizlet: paste, preview, edit, untick, import, review', async () => {
  await openCards();
  await paste('mitosis\tcell division\nin two steps\nosmosis\twater moving\ngato\tcat');
  await saveButton('Import 3 cards').waitFor();
  assert.strictEqual(await cards.locator('#chosenKind').textContent(), 'Term and definition · 3 cards');
  await cards.locator('#drafts .card').nth(2).getByLabel('Question').fill('el gato');
  await cards.locator('#drafts .card').nth(1).getByRole('checkbox').uncheck();
  await cards.fill('#setName', 'Biology');
  await saveButton('Import 2 cards').click();
  await cards.getByText('Imported 2 cards').waitFor();
  assert.deepStrictEqual((await t.stored('decks')).map((d) => [d.name, d.count, d.on]), [['Biology', 2, true]]);
  assert.deepStrictEqual(cards.errors, []);

  const card = await openCard();
  await card.locator('.topic', { hasText: 'Biology' }).waitFor();
  await review(card, 'mitosis', 'cell division\nin two steps');
  await review(card, 'el gato', 'cat');
  await card.getByText('All done for now.').waitFor();
  assert.deepStrictEqual(Object.keys(await t.stored('cardSchedule')).sort(), ['el gato', 'mitosis']);

  // The same set once more: known cards are marked and left out.
  await cards.click('#import');
  await paste('mitosis\tcell division\nin two steps\nosmosis\twater moving');
  await saveButton('Import 1 card').waitFor();
  assert.strictEqual(await cards.locator('#drafts .why').first().textContent(), 'already in Biology');
  await cards.locator('#target').selectOption({ label: 'Add to Biology' });
  await saveButton('Import 1 card').click();
  await card.getByText('osmosis').waitFor(); // the open card follows, and the others stay scheduled
  await card.getByText('0 due · 1 new').waitFor();
});

test('quizlet: custom separators can be typed in', async () => {
  await openCards('#import');
  await paste('one ~ first, a\nline\n\ntwo ~ second');
  await cards.locator('#result').waitFor();
  await cards.locator('#cell').selectOption('other');
  await cards.fill('#cellOther', ' ~ ');
  await cards.keyboard.press('Enter');
  await cards.locator('#row').selectOption('\n\n');
  await saveButton('Import 2 cards').waitFor();
  assert.strictEqual(await cards.locator('#drafts .card').first().getByLabel('Answer').inputValue(), 'first, a\nline');
  await cards.click('#swap');
  assert.strictEqual(await cards.locator('#drafts .card').nth(1).getByLabel('Question').inputValue(), 'second');
});

for (const name of ['old.apkg', 'new.apkg', 'new.colpkg']) {
  test(`anki: ${name} becomes decks, and a card with maths is reviewed`, async () => {
    t.requests.length = 0;
    await openCards('#import');
    await drop(name);
    await saveButton('Import 9 cards').waitFor();
    assert.match(await cards.locator('#remarks').textContent(), /3 images, 1 audio clip.*Here every card starts as new/);
    await cards.locator('#show').selectOption('look');
    assert.strictEqual(await cards.locator('#drafts .why').textContent(), 'only an image');
    await saveButton('Import 9 cards').click();
    await cards.getByText('Imported 9 cards').waitFor();
    const decks = await t.stored('decks');
    assert.deepStrictEqual(decks.map((d) => [d.name, d.count]), [['Spanish', 7], ['Maths', 2]]);
    assert.strictEqual(await t.stored('cardSchedule'), undefined);
    // Only the maths deck stays on.
    await cards.getByLabel('Use Spanish').uncheck();
    const card = await openCard();
    await card.locator('.front math mfrac').waitFor();
    await card.locator('.flashcard').click();
    await page.keyboard.press('Space');
    await card.locator('.back math msup').waitFor();
    await page.keyboard.press('2');
    await review(card, '2 + 2', '4');
    // Nothing in the hostile card ran or loaded.
    assert.deepStrictEqual(t.requests.filter((r) => !r.url.startsWith('https://claude.ai/')), []);
    assert.deepStrictEqual(cards.errors, []);
  });
}

test('anki: hostile fields stay text in the preview, the deck and the card', async () => {
  t.requests.length = 0;
  await openCards('#import');
  const evil = '<img src=https://evil.example/a.png onerror=alert(1)><script>alert(2)</script>&lt;img src=x onerror=alert(3)&gt;';
  cards.on('dialog', () => assert.fail('a script ran'));
  await cards.setInputFiles('#files', { name: 'evil.txt', mimeType: 'text/plain', buffer: Buffer.from(`#separator:tab\n#html:true\n${evil}\t${evil}\n`) });
  await saveButton('Import 1 card').click();
  await cards.getByText('Imported 1 card').waitFor();
  const card = await openCard();
  await review(card, '[image] <img src=x onerror=alert(3)>', '<img src=x onerror=alert(3)>');
  assert.strictEqual(await card.locator('#root img, #root script').count(), 0);
  assert.strictEqual(await cards.locator('main img, main script').count(), 0);
  assert.deepStrictEqual(t.requests.filter((r) => r.url.includes('evil')), []);
});

test('chat: "Make cards" opens a preview of the last answer, weak guesses unticked', async () => {
  const card = await openCard();
  await page.evaluate((html) => chat.finish(html), ANSWER);
  const opened = t.context.waitForEvent('page');
  await card.getByText('Make cards from this answer').click();
  cards = await opened;
  await saveButton('Import 3 cards').waitFor();
  assert.strictEqual(await cards.locator('#chosenName').textContent(), 'Last answer in Claude');
  const rows = await cards.locator('#drafts .card').evaluateAll((all) => all.map((r) => [r.querySelector('input').checked, ...[...r.querySelectorAll('textarea')].map((x) => x.value)]));
  assert.deepStrictEqual(rows, [[true, 'ATP', 'carries energy'], [true, 'NADPH', 'carries electrons'], [false, 'Glucose', 'Glucose is made last.'], [true, 'Yield', 'About **two** ATP per electron pair.']]);
  assert.strictEqual(await t.stored('decks'), undefined); // nothing is saved before the button
  await cards.fill('#setName', 'Cells');
  await saveButton('Import 3 cards').click();
  await cards.getByRole('button', { name: 'Back to chat' }).waitFor();
  await page.bringToFront();
  await review(card, 'ATP', 'carries energy');
  // The answer is ready, so this was the last card: it closes and does not pull on.
  await t.closed(page);
});

test('chat: a selection is used instead of the whole answer', async () => {
  const card = await openCard();
  await page.evaluate((html) => {
    chat.finish(html);
    getSelection().selectAllChildren(document.querySelectorAll('main li')[1]);
  }, ANSWER);
  const opened = t.context.waitForEvent('page');
  await card.getByText('Make cards from this answer').click();
  cards = await opened;
  await saveButton('Import 1 card').waitFor();
  assert.strictEqual(await cards.locator('#chosenName').textContent(), 'Selected text in Claude');
});

test('chat: with no answer found, it says what to do', async () => {
  const card = await openCard();
  await page.evaluate(() => chat.finish(' '));
  await card.getByText('Make cards from this answer').click();
  await card.getByText('Select the text, then press again.').waitFor();
});

test('a slow or broken file is stopped with a message', async () => {
  await openCards('#import');
  const stopped = await cards.evaluate(() => BrainTease.runImport({ text: 'a\tb\n'.repeat(500000), maxMs: 1 }).catch((e) => e.message));
  assert.match(stopped, /took too long/);
  await cards.setInputFiles('#files', { name: 'x.apkg', mimeType: 'application/zip', buffer: Buffer.from('PK\x03\x04 broken') });
  await cards.getByText('Not a complete Anki file').waitFor();
});

test('decks: rename, turn off, merge, delete and undo, export', async () => {
  await t.store({
    decks: [{ id: 'n', name: 'Notes', text: 'Capital of Peru :: Lima' }, { id: 'a', name: 'Animals', on: true, count: 2 }],
    'deck:a': [{ key: 'gato', front: 'gato', back: 'cat' }, { key: 'perro', front: 'perro', back: 'dog' }], cardSchedule: { gato: { box: 2, due: 1 } }
  });
  await openCards();
  await cards.locator('#text').waitFor();
  await cards.locator('#list').getByRole('button', { name: 'Animals' }).click();
  await cards.fill('#name', 'Pets');
  await cards.locator('#rows .card').first().getByLabel('Answer').fill('a cat');
  await cards.waitForTimeout(700);
  assert.strictEqual((await t.stored('deck:a'))[0].back, 'a cat');
  const [file] = await Promise.all([cards.waitForEvent('download'), cards.click('#export')]);
  assert.strictEqual(file.suggestedFilename(), 'Pets.txt');
  assert.strictEqual(fs.readFileSync(await file.path(), 'utf8'), '#separator:tab\n#html:false\ngato\ta cat\nperro\tdog\n');

  await cards.click('#remove');
  await cards.getByText('Deleted Pets').waitFor();
  assert.deepStrictEqual([(await t.stored('decks')).length, await t.stored('cardSchedule')], [1, {}]);
  await cards.getByRole('button', { name: 'Undo' }).click();
  await cards.locator('#rows .card').first().waitFor();
  assert.deepStrictEqual(await t.stored('cardSchedule'), { gato: { box: 2, due: 1 } });

  await cards.locator('#merge').selectOption({ label: 'Notes' });
  await cards.getByText('Merged into Notes').waitFor();
  assert.deepStrictEqual((await t.stored('decks')).map((d) => [d.name, d.count]), [['Notes', 3]]);
  await cards.getByRole('button', { name: 'Undo' }).click();
  await cards.locator('#list .entry').nth(1).waitFor();
  assert.strictEqual((await t.stored('decks'))[0].text, 'Capital of Peru :: Lima');
  assert.deepStrictEqual(cards.errors, []);
});

test('5,000 cards: import, open and grade without slowing the card down', async () => {
  await openCards('#import');
  const text = Array.from({ length: 5000 }, (_v, i) => `question number ${i} about something\tthe answer to number ${i}, a sentence of the usual length`).join('\n');
  let from = Date.now();
  await cards.setInputFiles('#files', { name: 'big.txt', mimeType: 'text/plain', buffer: Buffer.from(text) });
  await saveButton('Import 5,000 cards').click();
  await cards.getByText('Imported 5,000 cards').waitFor();
  const imported = Date.now() - from;
  // Half of it already in review, the worst case for the schedule.
  await t.inExtension(async () => {
    const cardSchedule = Object.fromEntries(Array.from({ length: 2500 }, (_v, i) => [`question number ${i} about something`, { box: 1, due: 1 + i }]));
    await chrome.storage.local.set({ cardSchedule });
  });
  page = await t.openChat('https://claude.ai/');
  from = Date.now();
  await t.send(page);
  const card = await t.card(page);
  await card.getByText('2,500 due · 2,500 new').waitFor();
  const opened = Date.now() - from;
  const grade = [];
  for (let i = 0; i < 5; i++) {
    grade.push(await card.evaluate(async () => {
      const front = document.querySelector('.front').textContent;
      document.querySelector('.actions .primary').click(); // Show answer
      const started = performance.now();
      document.querySelector('.actions .primary').click(); // Got it
      while (document.querySelector('.front').textContent === front && performance.now() - started < 5000) await new Promise((r) => setTimeout(r, 4));
      return Math.round(performance.now() - started);
    }));
  }
  console.log(`# 5,000 cards: import ${imported} ms, card open ${opened} ms, next card after ${grade.join(', ')} ms`);
  assert.ok(opened < 2500 && Math.max(...grade) < 400);
});
