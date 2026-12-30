// The cards page and the review card in jsdom: quick, and without a browser.
// The import runs in the page here instead of in a worker.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const storage = require('./helpers/storage')();
const { ROOT } = require('./helpers/load');

const CARDS = 'src/activities/cards';
const IMPORT = ['html', 'zip', 'sqlite', 'anki', 'delimited', 'guess', 'read'].map((f) => `${CARDS}/import/${f}.js`);
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const settle = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

// chrome.storage.session, seeded with what another page left there.
const sessionArea = (session) => ({
  async get(keys) { return Object.fromEntries(keys.filter((k) => k in session).map((k) => [k, session[k]])); },
  async set(values) { Object.assign(session, values); },
  async remove(keys) { for (const k of keys) delete session[k]; }
});

function browser(html, hash = '', session = {}) {
  const { window } = new JSDOM(html, { url: `https://extension.example/notes.html${hash}`, runScripts: 'outside-only' });
  const opened = [];
  Object.assign(window, { TextEncoder, TextDecoder, structuredClone });
  window.chrome = {
    storage: { local: storage, session: sessionArea(session), onChanged: { addListener() {}, removeListener() {} } },
    runtime: { getURL: (p) => p },
    tabs: { create: (tab) => opened.push(tab.url), getCurrent: async () => ({ id: 1, index: 0 }), sendMessage: async () => window.answer }
  };
  return { window, opened, session, run: (...files) => files.forEach((f) => window.eval(read(f))) };
}

async function cardsPage(hash, session) {
  const html = read('src/notes/notes.html');
  const files = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => path.posix.join('src/notes', m[1]));
  const page = browser(html, hash, session);
  page.run(...files.slice(0, -1), ...IMPORT);
  page.window.BrainTease.runImport = async ({ text, options, blocks, name }) => {
    const { importer } = page.window.BrainTease;
    return blocks ? importer.fromBlocks(blocks, name) : importer.fromText(text, options);
  };
  page.run(files.at(-1));
  await settle();
  page.$ = (selector) => page.window.document.querySelector(selector);
  page.$$ = (selector) => [...page.window.document.querySelectorAll(selector)];
  page.type = async (selector, value) => {
    page.$(selector).value = value;
    page.$(selector).dispatchEvent(new page.window.Event('input'));
    await settle(330);
  };
  page.click = async (node) => { (typeof node === 'string' ? page.$(node) : node).click(); await settle(); };
  return page;
}

async function review() {
  const card = browser('<div id="root"></div>');
  card.run('src/shared/dom.js', 'src/activities/registry.js', ...['parse', 'schedule', 'store', 'math', 'make', 'activity'].map((f) => `${CARDS}/${f}.js`));
  const root = card.window.document.getElementById('root');
  const mounted = await card.window.BrainTease.activities[0].mount(root, { sounds: { play() {} }, finished() {} });
  card.press = async (key) => { const used = mounted.onKey({ key }); await settle(10); return used; };
  card.root = root;
  card.text = (selector) => root.querySelector(selector)?.textContent;
  return card;
}

beforeEach(() => storage.clear());

test('page: typed text is previewed, imported, and reviewed in the card', async () => {
  const page = await cardsPage('');
  assert.strictEqual(page.$('#importView').hidden, false); // nothing yet: straight to the import
  await page.type('#paste', 'Speed of light\t\\(3 \\cdot 10^8\\) m/s\nosmosis\twater moving\nosmosis\twater moving');
  assert.strictEqual(page.$('#save').textContent, 'Import 2 cards'); // the repeat is unticked
  await page.type('#setName', 'Physics');
  await page.click('#save');
  assert.strictEqual(page.$('#toast span').textContent, 'Imported 2 cards');
  assert.strictEqual(page.$('#name').value, 'Physics');
  assert.strictEqual(page.$$('#rows .card').length, 2);

  const card = await review();
  assert.deepStrictEqual([card.text('.topic'), card.text('.counts'), card.text('.front')], ['Physics', '0 due · 2 new', 'Speed of light']);
  await card.press(' ');
  assert.strictEqual(card.root.querySelector('.back msup').textContent, '108');
  await card.press('2');
  assert.strictEqual(card.text('.front'), 'osmosis');
});

test('page: a chat draft is shown once, weak guesses unticked, and undo takes the deck away', async () => {
  const blocks = [{ t: 'li', depth: 0, text: '**ATP**: carries energy' }, { t: 'p', text: '**Glucose** is made last.' }];
  const session = { cardDraft: { from: 'answer', site: 'Claude', name: 'Cells', writing: true, blocks } };
  const page = await cardsPage('#draft', session);
  assert.deepStrictEqual(session, {});
  assert.strictEqual(page.$('#chosenName').textContent, 'Last answer in Claude');
  assert.deepStrictEqual(page.$$('#drafts input').map((i) => i.checked), [true, false]);
  assert.match(page.$('#remarks').textContent, /still being written/);
  assert.strictEqual((await storage.get(null)).decks, undefined);
  await page.click('#save');
  assert.strictEqual((await storage.get(null)).decks[0].name, 'Cells');
  await page.click(page.$$('#toast button').find((b) => b.textContent === 'Undo'));
  assert.deepStrictEqual((await storage.get(null)).decks, []);
});

test('page: 1.2 notes open as before and can still be edited', async () => {
  await storage.set({ decks: [{ id: 'n', name: 'Geo', text: 'Capital of Peru :: Lima' }] });
  const page = await cardsPage('');
  assert.strictEqual(page.$('#text').value, 'Capital of Peru :: Lima');
  await page.type('#text', 'Capital of Peru :: Lima\n2+2 :: 4');
  assert.strictEqual(page.$('#count').textContent, '2 cards');
  assert.strictEqual((await storage.get(null)).decks[0].text, 'Capital of Peru :: Lima\n2+2 :: 4');
});

test('card: the links work with the keyboard, and "Make cards" hands over the answer', async () => {
  await storage.set({ decks: [{ id: 'n', name: 'Geo', text: 'Capital of Peru :: Lima' }] });
  const card = await review();
  const make = card.root.querySelector('.card-links button');
  make.focus();
  assert.strictEqual(await card.press(' '), false); // the button gets the key, not the card
  make.click();
  await settle();
  assert.strictEqual(card.text('[role=status]'), 'Reload this tab first.');
  card.window.answer = { blocks: [{ t: 'p', text: 'x' }] };
  make.click();
  await settle();
  assert.deepStrictEqual([card.opened, Object.keys(card.session)], [['src/notes/notes.html#draft'], ['cardDraft']]);
  assert.strictEqual(await card.press(' '), true); // and Space goes on with the card
});
