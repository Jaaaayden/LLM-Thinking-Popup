const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { DatabaseSync } = require('node:sqlite');
const { JSDOM } = require('jsdom');
const zip = require('./helpers/zip');
const load = require('./helpers/load');
globalThis.fzstd = require('../lib/fzstd.min.js');
const at = 'src/activities/cards/';
const BT = load('src/adapters/registry.js', `${at}parse.js`, `${at}math.js`, `${at}page-answer.js`,
  ...['html', 'zip', 'sqlite', 'anki', 'delimited', 'guess', 'read'].map((f) => `${at}import/${f}.js`));

const pairs = (result) => result.drafts.map((d) => [d.front, d.back]);
const text = (value, options) => BT.importer.fromText(value, options);
const file = (name) => {
  const data = new Blob([fs.readFileSync(path.join(__dirname, 'fixtures', 'anki', name))]);
  data.name = name;
  return data;
};
const quick = async (ms, job) => {
  const from = performance.now();
  const value = await job();
  assert.ok(performance.now() - from < ms, `took ${Math.round(performance.now() - from)} ms, at most ${ms}`);
  return value;
};

// ---- separated text ----

test('quizlet: tab and new line, the default export', () => {
  const r = text('hola\thello\nadiós\tgoodbye\n\nWashington, D.C.\tcapital - of the US; since 1800\n');
  assert.deepStrictEqual([r.kind, r.cell, r.row], ['separated', '\t', '\n']);
  assert.deepStrictEqual(pairs(r), [['hola', 'hello'], ['adiós', 'goodbye'], ['Washington, D.C.', 'capital - of the US; since 1800']]);
});

test('quizlet: definitions of several lines stay with their term, and are counted', () => {
  const r = text('mitosis\tcell division\n1. prophase\n2. metaphase\n\nends with two cells\nosmosis\tmovement of water');
  assert.deepStrictEqual(pairs(r), [['mitosis', 'cell division\n1. prophase\n2. metaphase\n\nends with two cells'], ['osmosis', 'movement of water']]);
  assert.match(r.notes.join(), /3 lines without a separator were added/);
});

test('quizlet: other separators are recognised', () => {
  const same = [['a cat', 'un gato'], ['a dog', 'un perro'], ['a bird', 'un pájaro']];
  for (const [cell, row] of [[',', '\n'], [' - ', '\n'], [' – ', '\n'], [': ', '\n'], ['=', '\n'], ['|', '\n'], ['\t', ';'], [',', ';'], [' - ', ';'],
    ['\t', '\n\n'], ['=>', '####'], ['\t', '####'], [',', '@@@']]) {
    const r = text(same.map((p) => p.join(cell)).join(row));
    assert.deepStrictEqual(pairs(r), same, JSON.stringify([cell, row, r.cell, r.row]));
  }
});

test('quizlet: a custom choice wins, and multi-line cards work with it', () => {
  const r = text('one=>first\nline two####two=>second', { as: 'separated', cell: '=>', row: '####' });
  assert.deepStrictEqual(pairs(r), [['one', 'first\nline two'], ['two', 'second']]);
  // The same text read the wrong way is still text, not an error.
  assert.strictEqual(text('one=>first', { as: 'separated', cell: '\t', row: '\n' }).drafts[0].why, 'no answer');
});

test('quizlet: semicolons inside definitions do not split cards', () => {
  const lines = Array.from({ length: 20 }, (_v, i) => `term${i}\tfirst; second ${i}`).join('\n');
  assert.strictEqual(text(lines).drafts.length, 20);
});

test('csv: quotes, doubled quotes, line breaks, a header row and extra columns', () => {
  const r = text('Term,Definition,Note\r\n"Smith, J.","said ""hi""\nand left",x\r\nplain,back,\r\n', { extension: 'csv' });
  assert.deepStrictEqual(pairs(r), [['Smith, J.', 'said "hi"\nand left\nx'], ['plain', 'back']]);
  assert.strictEqual(text('a,"never closed\nb,c', { extension: 'csv' }).drafts.length, 1);
});

test('separated text with tags in it is cleaned', () => {
  const r = text('H<sub>2</sub>O\t<b>water</b><br>liquid<img src=x onerror=alert(1)>');
  assert.deepStrictEqual(pairs(r), [['H₂O', '**water**\nliquid [image]']]);
  assert.match(r.notes.join(), /1 image/);
});

test('bad input gives an empty or flagged result, never an error', () => {
  for (const value of ['', '   \n\n ', '\t', '\t\t\n\t', ',,,,', '::', '#', '"', '#separator:tab\n', '#separator:\n', '|', '| a |\n|--|', '```', '\uFEFF', 'x']) {
    const r = text(value);
    assert.ok(r.drafts.every((d) => !d.ok), JSON.stringify([value, r.drafts]));
  }
});

test('huge input is refused, and awkward input is quick', async () => {
  assert.throws(() => text('x'.repeat(9e6)), /8 MB/);
  await quick(3000, () => text('a\t"'.repeat(200000)));
  await quick(3000, () => text('"a""'.repeat(200000), { extension: 'csv' }));
  await quick(3000, () => text(','.repeat(400000)));
  await quick(3000, () => text('a::'.repeat(100000)));
  await quick(3000, () => BT.htmlToText('<a href="'.repeat(60000)));
  await quick(3000, () => BT.htmlToText('<div>'.repeat(60000)));
  await quick(3000, () => BT.htmlToText('[$]\\('.repeat(60000)));
  await quick(3000, () => BT.htmlToText('<script>'.repeat(60000)));
  await quick(3000, () => BT.htmlToText(`<b>${' '.repeat(50000)}`));
});

test('text: 5,000 cards in well under a second or two', async () => {
  const lines = Array.from({ length: 5000 }, (_v, i) => `word ${i}\tthe meaning of word ${i}, with <i>style</i>`).join('\n');
  assert.strictEqual((await quick(2500, () => text(lines))).drafts.length, 5000);
});

// ---- Anki ----

const ANKI = [
  ['Capital of **Peru**', 'Lima\non the coast\nsince 1535'], ['hello', 'hola [image]'], ['[image]', 'Peru'], ['Safe [image]', 'link'],
  ['to eat', 'comer'], ['comer', 'to eat'],
  ['**[...]** is the capital of Peru', '**Lima** is the capital of Peru\nExtra note'],
  ['Lima is the capital of **[country]**', 'Lima is the capital of **Peru**\nExtra note'],
  ['Mean: \\(\\frac{a+b}{2}\\)', '\\(x^2 \\le \\alpha\\)'], ['2 + 2', '4']
];
for (const name of ['old.apkg', 'new.apkg', 'old.colpkg', 'new.colpkg']) {
  test(`anki: ${name}, written by Anki itself`, async () => {
    const r = await BT.importer.fromFile(file(name));
    assert.strictEqual(r.kind, 'anki');
    assert.deepStrictEqual(pairs(r), ANKI);
    assert.deepStrictEqual([...new Set(r.drafts.map((d) => `${d.deck}/${d.topic}`))], ['Spanish/', 'Spanish/Verbs', 'Maths/']);
    assert.deepStrictEqual(r.drafts.map((d) => d.ok), [true, true, false, true, true, true, true, true, true, true]);
    assert.strictEqual(r.drafts[2].why, 'only an image');
    assert.match(r.notes[0], /3 images, 1 audio clip/);
    assert.match(r.notes[1], /review history for 1 card\. Here every card starts as new/);
  });
}

test('anki: its text export gives the same cards, cloze and reversed ones included', () => {
  const r = text(fs.readFileSync(path.join(__dirname, 'fixtures', 'anki', 'notes.txt'), 'utf8'));
  assert.deepStrictEqual(pairs(r).map((p) => p[0]), ANKI.map((p) => p[0]));
  assert.deepStrictEqual(pairs(r)[6], ANKI[6]);
  assert.deepStrictEqual(r.drafts[4], { front: 'to eat', back: 'comer', topic: 'Verbs', deck: 'Spanish', ok: true, why: '' });
});

test('anki: templates with conditions, hints and nested cloze', () => {
  const type = { templates: [{ front: '{{#Hint}}({{Hint}}) {{/Hint}}{{Word}}{{^Hint}}!{{/Hint}}', back: '{{FrontSide}}<hr id="answer">{{hint:Meaning}} {{Missing}}' }] };
  assert.deepStrictEqual(BT.anki.render(type, 0, { Word: 'w', Hint: '', Meaning: 'm' }), { front: 'w!', back: 'm ' });
  assert.deepStrictEqual(BT.anki.render({ ...type }, 0, { Word: 'w', Hint: 'h', Meaning: 'm' }).front, '(h) w');
  assert.strictEqual(BT.anki.render(type, 7, {}), null);
  assert.strictEqual(BT.anki.cloze('{{c1::a {{c2::b}} c}} d }}', 1, false), '<b>[...]</b> d }}');
  assert.strictEqual(BT.anki.cloze('{{c1::a {{c2::b}} c}} d', 2, true), 'a <b>b</b> c d');
  assert.strictEqual(BT.anki.cloze('{{c1,3::a}} {{c2::b', 3, false), '<b>[...]</b> b');
});

test('sqlite: agrees with the real SQLite on many rows, long text and big numbers', () => {
  const name = path.join(require('node:os').tmpdir(), `bt-${process.pid}.db`);
  const db = new DatabaseSync(name);
  db.exec('pragma page_size = 1024; create table t (id integer primary key, a text, b real, -- note, with a comma\n c integer, d blob); create table w (k integer, o integer, v text, primary key (k, o)) without rowid');
  const insert = db.prepare('insert into t values (?, ?, ?, ?, ?)');
  const other = db.prepare('insert into w values (?, ?, ?)');
  db.exec('begin');
  for (let i = 0; i < 3000; i++) {
    insert.run(1.7e12 + i * 7, 'é'.repeat((i * 37) % 5000), i / 7, [0, 1, -1, 127, -129, 70000, -(2 ** 31), 2 ** 40, null][i % 9], new Uint8Array(i % 40));
    other.run(i % 50, i, `v${'x'.repeat(i % 900)}`);
  }
  db.exec('commit');
  const mine = BT.sqlite.open(new Uint8Array(fs.readFileSync(name)));
  const read = (table, columns) => { const rows = []; mine.each(table, columns, (r) => rows.push(r)); return rows; };
  const plain = (rows) => rows.map((r) => ({ ...r }));
  assert.deepStrictEqual(read('t', ['id', 'a', 'b', 'c', 'd']), plain(db.prepare('select id, a, b, c, d from t order by id').all()));
  assert.deepStrictEqual(read('w', ['k', 'o', 'v']), plain(db.prepare('select k, o, v from w order by k, o').all()));
  db.close();
  fs.rmSync(name);
});

const named = (blob, name) => Object.assign(blob, { name });
const refuses = (blob, pattern) => assert.rejects(() => BT.importer.fromFile(blob), (e) => e instanceof BT.ImportError && pattern.test(e.message));

test('hostile files: bombs, loops, lies and rubbish are refused quickly', async () => {
  const bomb = Buffer.alloc(300 * 1024 * 1024);
  await quick(20000, async () => {
    await refuses(named(zip([{ name: 'collection.anki2', data: bomb }]), 'a.apkg'), /Too large/);
    await refuses(named(zip([{ name: 'collection.anki21b', data: zlib.zstdCompressSync(bomb), method: 0 }]), 'a.apkg'), /Too large/);
  });
  // A small Zstandard file that asks for 1.9 GB before it says anything.
  await refuses(named(zip([{ name: 'collection.anki21b', data: Buffer.from([0x28, 0xb5, 0x2f, 0xfd, 0x00, 0xa8, 1, 0, 0]), method: 0 }]), 'a.apkg'), /Too large|Damaged/);
  await refuses(named(zip([{ name: 'readme.txt', data: Buffer.from('x') }]), 'a.apkg'), /No Anki cards/);
  await refuses(named(new Blob(['PK\x03\x04 cut off']), 'a.apkg'), /Not a complete/);
  await refuses(named(new Blob(['plain text']), 'a.apkg'), /Not a complete/);
  await refuses(named(new Blob([new Uint8Array(500)]), 'a.txt'), /Not a file with cards/);

  // Every byte range of a real collection damaged in turn: an error or fewer cards, never a hang.
  const good = zlib.zstdDecompressSync(await (await BT.zip.open(file('new.apkg'))).read('collection.anki21b', 1e8));
  await quick(20000, async () => {
    for (let i = 0; i < 120; i++) {
      const data = Buffer.from(good);
      for (let n = 0; n < 40; n++) data[(i * 7919 + n * 104729) % (i % 2 ? data.length : 8192)] = (i * 31 + n * 17) & 255;
      const blob = named(zip([{ name: 'collection.anki21', data }]), 'a.apkg');
      try { await BT.importer.fromFile(blob); } catch (e) { if (!(e instanceof BT.ImportError)) assert.ok(e instanceof RangeError || e instanceof TypeError, e.stack); }
    }
  });
  // A table whose page points at itself.
  const loop = Buffer.from(good);
  loop[100] = 5; loop.writeUInt16BE(1, 103); loop.writeUInt32BE(1, 108); loop.writeUInt16BE(200, 112); loop.writeUInt32BE(1, 200);
  await refuses(named(zip([{ name: 'collection.anki2', data: loop }]), 'a.apkg'), /Damaged/);
});

// ---- cleaning HTML ----

test('hostile HTML becomes harmless text', () => {
  const cases = [
    ['<script>alert(1)</script>a', 'a'], ['<SCRIPT SRC=//evil.example/x.js></SCRIPT>a', 'a'], ['<script>never closed', ''],
    ['<img src="https://evil.example/t.gif" onerror="alert(1)">', '[image]'], ['<svg onload=alert(1)><text>x</text></svg>a', 'a'],
    ['<iframe src="javascript:alert(1)"></iframe>a', 'a'], ['<a href="javascript:alert(1)">b</a>', 'b'], ['<style>@import url(//evil.example)</style>a', 'a'],
    ['<!-- <b> --><!doctype html>a', 'a'], ['<div title="a > b" onclick=\'x("<p>")\'>c</div>', 'c'], ['<b', '<b'], ['a < b and c > d', 'a < b and c > d'],
    ['&lt;script&gt;alert(1)&lt;/script&gt;', '<script>alert(1)</script>'], ['&#x3C;img src=x&#62;', '<img src=x>'], ['&#0;&#1;&#xD800;&#99999999;a', 'a'],
    ['<template><b>x</b></template>a', 'a'], ['<object data=x></object><embed src=x>a', 'a'], ['\x01\x02<b>a</b>\x02', '**a**']
  ];
  for (const [html, expected] of cases) assert.strictEqual(BT.htmlToText(html), expected, html);
});

test('html: lines, lists, tables, small numbers, accents and maths stay readable', () => {
  const cases = [
    ['a<div><br></div><div>b</div>', 'a\n\nb'], ['<ul><li>one</li><li>two <b> bold </b>x</li></ul>', '• one\n• two **bold** x'],
    ['x<sup>2</sup> + y<sup>10</sup> + a<sub>ij</sub>', 'x² + y¹⁰ + a_(ij)'], ['&eacute;&ntilde;&uuml; &alpha;&rarr;&beta;', 'éñü α→β'],
    ['<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>', 'a · b\nc · d'],
    ['<pre>if x:\n  y</pre>', 'if x:\n  y'], ['use <code>map()</code>', 'use `map()`'],
    ['<anki-mathjax>a &lt; b</anki-mathjax>', '\\(a < b\\)'], ['[latex]$x^2$[/latex]', '\\[x^2\\]'], ['[$$]\\frac{1}{2}[/$$]', '\\[\\frac{1}{2}\\]'],
    ['a\n  b&nbsp;&nbsp;c', 'a b c']
  ];
  for (const [html, expected] of cases) assert.strictEqual(BT.htmlToText(html), expected, html);
});

test('maths: known TeX becomes a tree, unknown TeX is left alone', () => {
  const flat = (node) => (Array.isArray(node) ? node.slice(2).map(flat).join('') : node);
  assert.deepStrictEqual(BT.math.parse('\\frac{a}{b}'), ['mfrac', {}, ['mi', {}, 'a'], ['mi', {}, 'b']]);
  assert.deepStrictEqual(BT.math.parse('x_1^2'), ['msubsup', {}, ['mi', {}, 'x'], ['mn', {}, '1'], ['mn', {}, '2']]);
  assert.strictEqual(flat(BT.math.parse('\\sum_{i=1}^{n} \\mathbb{R} \\le \\left( 3.14 \\right) \\text{ if } f\'')), '∑i=1nℝ≤(3.14) if f′');
  assert.strictEqual(flat(BT.math.parse('\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}')), '(1234)');
  for (const bad of ['\\ce{H2O}', '\\frac{a}', '{', 'a^b^c', '\\begin{foo}\\end{foo}', '{'.repeat(500), '\\sqrt[3']) assert.strictEqual(BT.math.parse(bad), null, bad);
  assert.deepStrictEqual(BT.math.split('a \\(x\\) b \\[y\\] \\(open'), ['a ', { tex: 'x', block: false }, ' b ', { tex: 'y', block: true }, ' \\(open']);
});

// ---- chat answers ----

const chat = (value) => text(value, { as: 'chat' });
const ticked = (r) => r.drafts.filter((d) => d.ok).map((d) => [d.front, d.back]);

test('chat: terms, questions, tables and headings are found', () => {
  assert.deepStrictEqual(ticked(chat('Here are the key terms:\n\n- **Osmosis**: water moving\n- **Diffusion** — particles spreading\n  - needs no energy\n\nHope this helps!')),
    [['Osmosis', 'water moving'], ['Diffusion', 'particles spreading\n• needs no energy']]);
  assert.deepStrictEqual(ticked(chat('1. ATP: energy carrier\n2. NADPH: electron carrier\n3. RuBP: holds CO2')), [['ATP', 'energy carrier'], ['NADPH', 'electron carrier'], ['RuBP', 'holds CO2']]);
  assert.deepStrictEqual(ticked(chat('**Q1:** What is 2+2?\n**A:** 4\n\nQ: Capital of Peru?\n\nA: Lima\nIt is on the coast.')), [['What is 2+2?', '4'], ['Capital of Peru?', 'Lima\nIt is on the coast.']]);
  assert.deepStrictEqual(ticked(chat('| Term | Meaning |\n|---|:--|\n| **mv** | mass times speed |\n| F | force |')), [['mv', 'mass times speed'], ['F', 'force']]);
  assert.deepStrictEqual(ticked(chat('# Biology\n\n## 1. Mitosis\nOne cell becomes two.\n\n## Summary\nCells divide.')), [['Mitosis', 'One cell becomes two.']]);
  assert.deepStrictEqual(ticked(chat('**What is entropy?**\n\nA measure of disorder.')), [['What is entropy?', 'A measure of disorder.']]);
  assert.deepStrictEqual(ticked(chat('```\nCapital of Peru :: Lima\nCapital of Chile :: Santiago\n```')), [['Capital of Peru', 'Lima'], ['Capital of Chile', 'Santiago']]);
});

test('chat: weak guesses are kept but not ticked, and say why', () => {
  const r = chat('# Overview\nA text.\n\nNote: read this twice.\n\n**Entropy** always grows.\n\nThe reason is simple: heat spreads.\n\n| a | b | c |\n|--|--|--|\n| 1 | 2 | 3 |');
  assert.deepStrictEqual(ticked(r), []);
  assert.ok(r.drafts.length >= 3);
  assert.ok(r.drafts.every((d) => d.why));
  assert.deepStrictEqual(chat('Sure, I can help with that.\n\nHave a nice day!').drafts, []);
});

test('text from a chat is recognised without being told', () => {
  assert.strictEqual(text('Here you go:\n\nCapital of Peru :: Lima\n2+2 :: 4').kind, 'notes');
  assert.strictEqual(text('## Osmosis\nWater moves, slowly.\n\n- **Salt**: a mineral, mostly').kind, 'chat');
});

const HTML = `<div data-testid="assistant-message" data-is-streaming="false"><div><p>Older</p></div></div>
<div data-testid="assistant-message" data-is-streaming="false"><span>Claude responded: Light reactions run in...</span><div class="x"><div><h2>Light reactions</h2>
<p>They run in the <strong>thylakoid</strong>:</p>
<ul><li><p><strong>ATP</strong>: energy <em>carrier</em></p><ul><li>made by ATP synthase</li></ul></li>
<li><strong>NADPH</strong>: carries <span class="katex"><span class="katex-mathml"><math><semantics><annotation encoding="application/x-tex">2e^-</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">2e</span></span></li></ul>
<div><table><thead><tr><th>Part</th><th>Job</th></tr></thead><tbody><tr><td>Stroma</td><td>Calvin cycle</td></tr></tbody></table></div>
<pre><div><button>Copy</button></div><code>a :: b</code></pre>
<h3>Oxygen</h3><p>Released when water splits.</p></div></div><button>Copy</button></div>
<div data-testid="assistant-message" data-is-streaming="true"><span>Claude responded: </span><div></div></div>`;

test('chat page: the last answer that has text becomes cards', () => {
  const { document } = new JSDOM(`<title>Photosynthesis - Claude</title>${HTML}`).window;
  const read = BT.pageAnswer.read({ id: 'claude', name: 'Claude', busy: [] }, document);
  assert.deepStrictEqual([read.from, read.name, read.writing], ['answer', 'Photosynthesis', false]);
  assert.deepStrictEqual(ticked(BT.importer.fromBlocks(read.blocks)), [
    ['ATP', 'energy carrier\n• made by ATP synthase'], ['NADPH', 'carries \\(2e^-\\)'], ['Stroma', 'Calvin cycle'], ['a', 'b'], ['Oxygen', 'Released when water splits.']
  ]);
});

test('chat page: each site has its own answer element', () => {
  for (const [id, html] of [['chatgpt', '<div data-chatgpt-assistant-response><b>a</b>: b</div>'], ['gemini', '<model-response><message-content><p>a: b</p></message-content></model-response>'],
    ['grok', '<div data-testid="assistant-message"><div data-response-markdown><p>a: b</p></div></div><div data-testid="assistant-message"><div data-response-markdown>Grok Thinking</div></div>']]) {
    const { document } = new JSDOM(html).window;
    assert.match(BT.pageAnswer.lastAnswer({ id }, document)[0].text, /: b$/, id);
  }
  const { document } = new JSDOM('<div class="own">x</div>').window;
  assert.strictEqual(BT.pageAnswer.lastAnswer({ id: 'claude', answer: [{ selector: '.own' }] }, document)[0].text, 'x');
});

test('chat page: a selection is used instead, even inside a table', () => {
  const { document } = new JSDOM(HTML).window;
  const range = document.createRange();
  range.selectNodeContents(document.querySelector('tbody'));
  document.getSelection().addRange(range);
  const read = BT.pageAnswer.read({ id: 'claude', name: 'Claude', busy: [] }, document);
  assert.strictEqual(read.from, 'selection');
  assert.deepStrictEqual(read.blocks, [{ t: 'table', head: false, rows: [['Stroma', 'Calvin cycle']] }]);
});
