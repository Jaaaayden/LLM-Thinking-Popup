const { test } = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');
const examples = require('./question-examples');
const { sites, render } = require('./sites');
const load = require('./helpers/load');
const BT = load('src/adapters/registry.js', ...Object.keys(sites).map((id) => `src/adapters/${id}.js`),
  'src/content/question-rule.js', 'src/content/reply-text.js');

const score = (list) => {
  const wrong = list.filter((e) => BT.isQuestion(e.text) !== e.ask);
  return {
    right: list.length - wrong.length, of: list.length,
    falseAlarms: wrong.filter((e) => !e.ask).map((e) => e.text), missed: wrong.filter((e) => e.ask).length
  };
};

test('the labelled endings: no false alarm, and few misses', (t) => {
  const tuned = score(examples.filter((e) => !e.held && !e.live));
  const live = score(examples.filter((e) => e.live));
  const held = score(examples.filter((e) => e.held));
  t.diagnostic(`tuned on: ${tuned.right} of ${tuned.of}. Held back: ${held.right} of ${held.of}. Live: ${live.right} of ${live.of}.`);
  assert.strictEqual(held.of, 12);
  assert.deepStrictEqual([...tuned.falseAlarms, ...held.falseAlarms], []);
  assert.strictEqual(live.right, live.of);
  assert.ok(tuned.missed + held.missed <= 2);
});

test('choices do not make a question long, an explanation does', () => {
  const choices = 'ABCD'.split('').map((l) => `${l}) Leave a free hour at the end of each day so that you can catch up on a hard topic later`).join('\n');
  assert.strictEqual(BT.isQuestion(`Which approach fits you best?\n${choices}\nReply with a letter.`), true);
  assert.strictEqual(BT.isQuestion(`${'Plants store light as sugar. '.repeat(16)}\nWhich part is hard?\n${choices}`), false);
  assert.strictEqual(BT.isQuestion(`Which approach is best?\n${choices.repeat(4)}`), false); // an answer of its own
});

const text = (html) => BT.replyText(new JSDOM(`<div id="r">${html}</div>`).window.document.getElementById('r'));

test('a message becomes one line per paragraph and list item', () => {
  assert.strictEqual(text('<h2>Plan</h2><p>First <b>one</b>\n thing:</p><ol><li><p>Read</p><p>twice</p></li><li>Write</li></ol><ul><li>x</li></ul>'),
    'Plan\nFirst one thing:\n1. Read\ntwice\n2. Write\n- x');
  assert.strictEqual(text('a<br>b<pre>c()\nd()</pre><blockquote><p>Is it?</p></blockquote>'), 'a\nb\n> c() d()\n> Is it?');
});

test('buttons, hidden text and status lines are not part of a message', () => {
  assert.strictEqual(text('<span class="sr-only">Claude responded: hi</span><p>Hi.</p><button>Was this helpful?</button><div role="status">Done?</div>'), 'Hi.');
});

test('a very long message is not read to the end', () => {
  assert.ok(text('<p>word word</p>'.repeat(5000)).length < 2000);
});

test('on each site, the last reply is read and judged', () => {
  const ask = '<p>One question first:</p><p>How many hours a day can you study?</p><ul><li>1</li><li>2</li></ul>';
  const offer = `<p>${'Plants store light as sugar. '.repeat(20)}</p><p>Want me to add examples?</p>`;
  for (const adapter of BT.adapters) {
    const judge = (answer) => {
      const { document } = new JSDOM(`<body>${render(adapter.id, { turns: [{ you: 'a', answer: '<p>Which one?</p>' }, { you: 'b', answer }] })}</body>`).window;
      return BT.isQuestion(BT.replyText(BT.lastReply(adapter, document)));
    };
    assert.strictEqual(judge(ask), true, adapter.id);
    assert.strictEqual(judge(offer), false, adapter.id);
  }
});
