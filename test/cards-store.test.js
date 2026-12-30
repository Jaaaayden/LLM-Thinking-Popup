const { test, beforeEach } = require('node:test');
const assert = require('node:assert');
const storage = require('./helpers/storage')();
const at = 'src/activities/cards/';
const { decks, schedule, importer, parseNotes } = require('./helpers/load')(
  ...['parse', 'schedule', 'store', 'import/html', 'import/delimited', 'import/guess', 'import/zip', 'import/read'].map((f) => `${at}${f}.js`));

const NOTE = { id: 'n', name: 'Geography', text: '# Peru\nCapital of Peru :: Lima\nCurrency :: Sol' };
const card = (front, back, topic) => ({ front, back, ...(topic ? { topic } : {}) });
const stored = async (key) => (await storage.get([key]))[key];
const faces = (list) => list.map((c) => [c.front, c.back]);
beforeEach(() => storage.clear());

test('decks made by 1.2 work unchanged, and importing keeps their schedule', async () => {
  await storage.set({ decks: [NOTE] });
  const [first] = await decks.cards();
  await decks.grade(first.key, true);
  const before = await stored('cardSchedule');
  const made = await decks.add({ name: 'Spanish' }, [card('hola', 'hello')]);
  assert.deepStrictEqual(await stored('cardSchedule'), before);
  assert.deepStrictEqual((await stored('decks'))[0], NOTE);
  assert.strictEqual(made.added, 1);
  const plan = schedule.plan(await decks.cards(), await decks.schedule(), Date.now());
  assert.deepStrictEqual([plan.fresh, plan.due], [2, 0]);
});

test('importing the same set again adds only what is new, and keeps schedules', async () => {
  const { id } = await decks.add({ name: 'Spanish' }, [card('hola', 'hello'), card('adiós', 'bye')]);
  await decks.grade('hola', true);
  await decks.grade('adiós', true);
  const again = await decks.add({ id }, [card('Hola ', '**Hello**'), card('adiós', 'goodbye'), card('gato', 'cat'), card('gato', 'cat')]);
  assert.deepStrictEqual([again.added, again.updated], [1, 1]);
  assert.deepStrictEqual(faces(await decks.cards()), [['hola', 'hello'], ['adiós', 'goodbye'], ['gato', 'cat']]);
  assert.strictEqual(schedule.plan(await decks.cards(), await decks.schedule(), Date.now()).fresh, 1);
  await decks.undo(again.undo);
  assert.deepStrictEqual(faces(await decks.cards()), [['hola', 'hello'], ['adiós', 'bye']]);
});

test('duplicates: the same card, another answer, and repeats are told apart', async () => {
  await storage.set({ decks: [NOTE] });
  const { id } = await decks.add({ name: 'A' }, [card('bank', 'river side'), card('bank', 'money'), card('one', 'uno')]);
  const list = await decks.all();
  const all = await decks.contents(list);
  const match = (drafts, into) => decks.compare(drafts, all, into).map((m) => m.match);
  const drafts = [card('capital of  PERU?', 'Lima.'), card('one', 'eins'), card('bank', 'tilt'), card('new', 'x'), card('new', 'x')];
  assert.deepStrictEqual(match(drafts, null), ['same', 'other', 'other', undefined, 'repeat']);
  assert.deepStrictEqual(match(drafts, list.find((d) => d.id === id)), ['same', 'update', 'other', undefined, 'repeat']);
  // A file that holds both answers does not overwrite one with the other.
  assert.deepStrictEqual(match([card('one', 'uno'), card('one', 'eins')], list.find((d) => d.id === id)), ['same', 'other']);
});

test('the same question with two answers is two cards with two schedules', async () => {
  await decks.add({ name: 'A' }, [card('bank', 'river side'), card('bank', 'money')]);
  const [a, b] = await decks.cards();
  assert.notStrictEqual(a.key, b.key);
  await decks.grade(a.key, true);
  assert.strictEqual(schedule.plan(await decks.cards(), await decks.schedule(), Date.now()).card.back, 'money');
});

test('off decks are kept but not shown', async () => {
  const { id } = await decks.add({ name: 'A' }, [card('a', 'b')]);
  await decks.change(id, { on: false });
  assert.deepStrictEqual(await decks.cards(), []);
  await decks.change(id, { on: true, name: 'B' });
  assert.deepStrictEqual((await decks.cards()).map((c) => c.deck), ['B']);
});

test('just before midnight a card you knew waits until tomorrow, and a missed one still comes back', () => {
  const late = new Date(2026, 11, 29, 23, 55).getTime();
  const cards = [{ key: 'a' }];
  assert.strictEqual(schedule.plan(cards, { a: schedule.grade(null, true, late) }, late).card, null);
  assert.strictEqual(schedule.plan(cards, { a: schedule.grade(null, false, late) }, late).card, cards[0]);
});

test('deleting forgets the schedule, and undo brings all of it back in place', async () => {
  await storage.set({ decks: [NOTE] });
  const { id } = await decks.add({ name: 'A' }, [card('a', 'b'), card('capital', 'x')]);
  await decks.add({ name: 'Z' }, [card('z', 'z')]);
  await decks.grade('a', true);
  await decks.grade('peru › capital of peru', true);
  const before = JSON.stringify(await storage.get(null));
  const { before: undo, forgotten } = await decks.remove(id);
  assert.deepStrictEqual(Object.keys(await stored('cardSchedule')), ['peru › capital of peru']);
  assert.strictEqual(await stored(`deck:${id}`), undefined);
  await decks.undo(undo, forgotten);
  assert.deepStrictEqual(await storage.get(null), JSON.parse(before));
});

test('merging a note and a list keeps every card, its key and its schedule', async () => {
  await storage.set({ decks: [NOTE] });
  const { id } = await decks.add({ name: 'A' }, [card('Currency', 'Sol'), card('Food', 'Ceviche')]);
  const before = JSON.stringify(await storage.get(null));
  const keys = parseNotes(NOTE.text).map((c) => c.key);
  await decks.grade(keys[0], true);
  const done = await decks.merge(id, 'n');
  assert.strictEqual(done.left, 1); // "Currency :: Sol" is in both
  const [deck, ...none] = await decks.all();
  assert.deepStrictEqual([deck.name, deck.count, deck.text, none.length], ['Geography', 3, undefined, 0]);
  assert.deepStrictEqual((await decks.cards()).slice(0, 2).map((c) => c.key), keys);
  assert.strictEqual(schedule.plan(await decks.cards(), await decks.schedule(), Date.now()).fresh, 2);
  await decks.undo(done.before);
  await storage.remove(['cardSchedule']);
  assert.deepStrictEqual(await storage.get(null), JSON.parse(before));
});

test('export is read back exactly, line breaks and quotes included', async () => {
  const cards = [card('a "quoted" word', 'one\ntwo\tthree'), card('#tag', '<b>not a tag</b>'), card('plain', 'back')];
  const text = decks.exportText({ name: 'A' }, cards);
  assert.deepStrictEqual(faces(importer.fromText(text).drafts), faces(cards));
  assert.strictEqual(decks.exportText(NOTE, []), NOTE.text);
});

test('5,000 cards: import, load, plan and grade stay quick, and grading leaves the deck alone', async () => {
  const drafts = Array.from({ length: 5000 }, (_v, i) => card(`question number ${i} about something`, `the answer to ${i}, in a sentence of the usual length`));
  const { id } = await decks.add({ name: 'Big' }, drafts);
  await decks.grade('question number 1 about something', true);
  const started = performance.now();
  const cards = await decks.cards();
  const plan = schedule.plan(cards, await decks.schedule(), Date.now());
  await decks.grade(plan.card.key, true);
  const took = performance.now() - started;
  assert.strictEqual(cards.length, 5000);
  assert.ok(took < 500, `took ${Math.round(took)} ms`);
  const again = await decks.add({ id }, drafts);
  assert.strictEqual(again.added, 0);
});

test('too many cards for the storage are refused with a plain message, and nothing changes', async () => {
  await decks.add({ name: 'A' }, [card('a', 'b')]);
  const before = JSON.stringify(await storage.get(null));
  const huge = Array.from({ length: 6000 }, (_v, i) => card(`q${i}`, 'é'.repeat(1000)));
  await assert.rejects(() => decks.add({ name: 'Huge' }, huge), /10 MB in total/);
  assert.strictEqual(JSON.stringify(await storage.get(null)), before);
});

test('two changes at once both happen', async () => {
  await Promise.all([decks.add({ name: 'A' }, [card('a', '1')]), decks.add({ name: 'B' }, [card('b', '2')]), decks.grade('x', true), decks.grade('y', true)]);
  assert.strictEqual((await decks.all()).length, 2);
  assert.deepStrictEqual(Object.keys(await stored('cardSchedule')).sort(), ['x', 'y']);
});
