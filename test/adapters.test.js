// The pages come from test/sites.js and follow notes from the live pages.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const load = require('./helpers/load');
const { sites, render } = require('./sites');

const read = (file) => fs.readFileSync(path.join(load.ROOT, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const files = manifest.content_scripts[0].js;
const BT = load(...files.filter((f) => f.startsWith('src/adapters/')));

test('every adapter file is in the manifest', () => {
  const onDisk = fs.readdirSync(path.join(load.ROOT, 'src/adapters')).map((f) => `src/adapters/${f}`);
  assert.deepStrictEqual(onDisk.sort(), files.filter((f) => f.startsWith('src/adapters/')).sort());
});

test('the manifest matches exactly the adapter hosts', () => {
  const hosts = BT.adapters.map((a) => `https://${a.host}/*`).sort();
  for (const entry of manifest.content_scripts) assert.deepStrictEqual([...entry.matches].sort(), hosts);
  for (const entry of manifest.web_accessible_resources) {
    assert.deepStrictEqual([...entry.matches].sort(), hosts);
  }
});

test('every file the manifest names exists', () => {
  const named = [
    ...manifest.content_scripts.flatMap((entry) => entry.js), manifest.background?.service_worker,
    manifest.action.default_popup, manifest.action.default_icon, ...Object.values(manifest.icons),
    ...manifest.web_accessible_resources.flatMap((r) => r.resources).filter((r) => !r.includes('*'))
  ].filter(Boolean);
  for (const file of named) assert.ok(fs.existsSync(path.join(load.ROOT, file)), file);
});

const page = (id, view, text) => new JSDOM(`<body>${render(id, view, text)}</body>`).window.document;
const done = { you: 'Hi', answer: '<p>One.</p>' };
const writing = { you: 'More', answer: '<p>Two', writing: true };

for (const adapter of BT.adapters) {
  test(`${adapter.name}: tells answering from idle, typed and finished`, () => {
    const { id } = adapter;
    assert.strictEqual(BT.isBusy(adapter, page(id, { turns: [done, writing], state: 'answering' })), true);
    for (const view of [{ state: 'idle' }, { turns: [done], state: 'idle' }, { turns: [done], state: 'typed' }]) {
      const doc = page(id, view, view.state === 'typed' ? 'draft' : '');
      assert.strictEqual(BT.isBusy(adapter, doc), false, JSON.stringify(view));
      assert.strictEqual(BT.isAsking(adapter, doc), false);
    }
    assert.strictEqual(BT.lastReply(adapter, page(id, { turns: [done, { ...done, answer: '<p>Last</p>' }] })).textContent.includes('Last'), true);
    assert.ok(BT.checkSelectors(adapter.send, page(id, { state: 'typed' })).some((r) => r.count), 'send button');
  });

  test(`${adapter.name}: every selector is valid, and two signs of answering are independent`, () => {
    const doc = page(adapter.id, { turns: [writing], state: 'answering' });
    for (const { selector, count } of BT.checkSelectors([...adapter.busy, ...adapter.ask, ...adapter.reply, ...adapter.send], doc)) {
      assert.notStrictEqual(count, null, `not valid CSS: ${selector}`);
    }
    // At least one works in any language.
    assert.ok(BT.checkSelectors(adapter.busy, doc).some((r) => r.count && !r.selector.includes('aria-label')));
  });

  test(`${adapter.name}: the chat's id is in its address, and a new chat has none`, () => {
    assert.strictEqual(BT.chatId(adapter, sites[adapter.id].chatUrl('ab-12')), 'ab-12');
    assert.strictEqual(BT.chatId(adapter, new URL(sites[adapter.id].url).pathname), null);
  });
}

test('each sign seen live is enough alone', () => {
  for (const id of ['chatgpt', 'claude', 'gemini', 'grok', 'perplexity']) {
    const adapter = BT.adapters.find((a) => a.id === id);
    const live = adapter.busy.filter((s) => s.seen);
    assert.ok(live.length);
    for (const { count } of BT.checkSelectors(live, page(id, { turns: [{ ...writing, answer: '' }], state: 'answering' }))) assert.strictEqual(count, 1);
  }
});

test('Claude: a question card and a permission prompt are questions', () => {
  const claude = BT.adapterFor('claude.ai');
  for (const card of ['question', 'permission']) {
    assert.strictEqual(BT.isAsking(claude, page('claude', { turns: [writing], state: 'asking', card })), true);
  }
});

test('Claude: a question card is known by its choices A, B, C, and other things with letters are not', () => {
  const claude = BT.adapterFor('claude.ai');
  assert.strictEqual(BT.isAsking(claude, page('claude', { turns: [writing], state: 'asking', card: 'letters' })), true);
  const asking = (html) => BT.isAsking(claude, new JSDOM(`<main><section><div>${html}</div></section></main>`).window.document);
  assert.strictEqual(asking('<div role="option"><b>A</b>One</div><div role="option"><b>B</b>Two</div>'), true);
  for (const html of [
    '<ul><li><b>A</b> is first</li><li><b>B</b> is second</li></ul>', // a list in an answer
    '<button>Add</button><button>Back</button>', '<button>A</button><button>B</button>', '<button><b>A</b>One</button>',
    '<button disabled><b>A</b>One</button><button disabled><b>B</b>Two</button>'
  ]) assert.strictEqual(asking(html), false, html);
});

test('Claude: letters in plain boxes count by their look, letters in text do not', () => {
  // jsdom has no layout, so each element says its own box: left, top, width, height
  const look = (html) => {
    const { document } = new JSDOM(`<main>${html}</main>`).window;
    for (const el of document.querySelectorAll('*')) {
      const [left, top, width, height] = (el.dataset.at || '0 0 600 40').split(' ').map(Number);
      el.getBoundingClientRect = () => ({ left, top, width, height });
    }
    return BT.badges(document).length > 0;
  };
  const row = (letter, at) => `<div><div data-at="${at}"><span data-at="0 0 10 20">${letter}</span></div><p>Yes</p></div>`;
  assert.strictEqual(look(row('A', '20 100 34 34') + row('B', '20 155 34 34')), true);
  assert.strictEqual(look(row('A', '20 100 34 34') + row('B', '90 100 34 34')), false, 'side by side');
  assert.strictEqual(look('<p><b data-at="20 100 10 20">A</b> Yes</p><p><b data-at="20 140 10 20">B</b> No</p>'), false, 'a quiz in an answer');
  assert.strictEqual(look('<p>A</p><p>B</p>'), false);
  assert.strictEqual(look(`<nav>${row('A', '20 100 34 34')}${row('B', '20 155 34 34')}</nav>`), false, 'round pictures of people in a sidebar');
});

test('the report tells how a page is built, and none of its words', () => {
  const { document } = new JSDOM('<nav>My chats</nav><main><div data-testid="assistant-message" data-secret="xyz">My private words</div><div role="option"><b>A</b> Yes</div></main>').window;
  const text = BT.outline(document);
  assert.match(text, /div\[data-testid=assistant-message\]\[data-secret\] 0x0 "16 letters"/);
  assert.match(text, /b 0x0 "A"/);
  assert.ok(!/private|xyz|Yes|chats/.test(text), text);
});

test('Grok: its question card counts while it waits, not once it is answered', () => {
  const grok = BT.adapterFor('grok.com');
  const asking = page('grok', { turns: [writing], state: 'asking' });
  assert.strictEqual(BT.isAsking(grok, asking), true);
  assert.strictEqual(BT.isBusy(grok, asking), false); // it has no stop button then
  assert.strictEqual(BT.isAsking(grok, page('grok', { turns: [{ ...writing, asked: true }], state: 'answering' })), false);
});

test('hidden copies do not count', () => {
  const { document } = new JSDOM('<div hidden><i class="b"></i></div>').window;
  assert.strictEqual(BT.isBusy({ busy: [{ selector: '.b' }] }, document), false);
});

test('one broken selector does not stop the others', () => {
  const { document } = new JSDOM('<i class="b"></i>').window;
  const adapter = { busy: [{ selector: 'button[' }, { selector: '.b' }] };
  assert.strictEqual(BT.isBusy(adapter, document), true);
  assert.deepStrictEqual(BT.checkSelectors(adapter.busy, document).map((r) => r.count), [null, 1]);
});

test('watched attributes come from the selectors', () => {
  assert.deepStrictEqual(BT.watchedAttributes(BT.adapterFor('claude.ai')),
    ['class', 'hidden', 'data-testid', 'data-is-streaming', 'data-ask-user-input-banner', 'data-approval-prompt']);
});
