// The fixtures are hand-written mocks. They prove that the selectors parse and
// tell a busy page from an idle one, not that they match today's live sites.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const load = require('./helpers/load');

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
  assert.deepStrictEqual([...manifest.content_scripts[0].matches].sort(), hosts);
  for (const entry of manifest.web_accessible_resources) {
    assert.deepStrictEqual([...entry.matches].sort(), hosts);
  }
});

test('every file the manifest names exists', () => {
  const named = [
    ...files, ...(manifest.content_scripts[0].css || []), manifest.background?.service_worker,
    manifest.action.default_popup, manifest.action.default_icon, ...Object.values(manifest.icons),
    ...manifest.web_accessible_resources.flatMap((r) => r.resources).filter((r) => !r.includes('*'))
  ].filter(Boolean);
  for (const file of named) assert.ok(fs.existsSync(path.join(load.ROOT, file)), file);
});

for (const adapter of BT.adapters) {
  test(`${adapter.name}: busy and idle pages`, () => {
    const page = (state) => new JSDOM(read(`test/fixtures/${adapter.id}-${state}.html`)).window.document;
    assert.strictEqual(BT.isBusy(adapter, page('busy')), true);
    assert.strictEqual(BT.isBusy(adapter, page('idle')), false);
    for (const { selector, count } of BT.checkSelectors([...adapter.busy, ...adapter.send], page('idle'))) {
      assert.notStrictEqual(count, null, `not valid CSS: ${selector}`);
    }
  });
}

test('one broken selector does not stop the others', () => {
  const { document } = new JSDOM('<i class="b"></i>').window;
  const adapter = { busy: [{ selector: 'button[' }, { selector: '.b' }] };
  assert.strictEqual(BT.isBusy(adapter, document), true);
  assert.deepStrictEqual(BT.checkSelectors(adapter.busy, document).map((r) => r.count), [null, 1]);
});

test('watched attributes come from the selectors', () => {
  assert.deepStrictEqual(BT.watchedAttributes(BT.adapterFor('claude.ai')),
    ['class', 'data-is-streaming', 'data-testid', 'aria-label']);
});
