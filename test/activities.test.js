const { test } = require('node:test');
const assert = require('node:assert');
const { parseNotes, schedule, sudoku, videos } = require('./helpers/load')(
  'src/activities/cards/parse.js', 'src/activities/cards/schedule.js',
  'src/activities/sudoku/puzzle.js', 'src/activities/video/links.js');

const faces = (text) => parseNotes(text).map((c) => [c.topic, c.front, c.back]);

test('notes: question :: answer lines, with or without bullets', () => {
  assert.deepStrictEqual(faces('Capital of Peru :: Lima\r\n- 2 + 2 :: 4\n3. a :: b :: c'), [
    ['', 'Capital of Peru', 'Lima'], ['', '2 + 2', '4'], ['', 'a', 'b :: c']
  ]);
});

test('notes: bold terms, in the usual spellings', () => {
  assert.deepStrictEqual(faces('- **Slope**: rise over run\n**Limit:** the value approached\n* **Root** — where f is 0'), [
    ['', 'Slope', 'rise over run'], ['', 'Limit', 'the value approached'], ['', 'Root', 'where f is 0']
  ]);
});

test('notes: a heading with text is a card, under its parent headings', () => {
  const text = '# Calculus\n\n## Chain rule\nOutside first.\n\n- then inside\n\n## Limits\n**Limit**: the value approached\nMore text.\n\n# Empty\n';
  assert.deepStrictEqual(faces(text), [
    ['Calculus', 'Chain rule', 'Outside first.\n\n- then inside'],
    ['Calculus › Limits', 'Limit', 'the value approached']
  ]);
});

test('notes: code and front matter are not cards', () => {
  const text = '---\ntitle :: x\n---\n# C++\nUse std::vector.\n```\n# not a heading\na :: b\n```\n';
  assert.deepStrictEqual(faces(text), [['', 'C++', 'Use std::vector.\n```\n# not a heading\na :: b\n```']]);
});

test('notes: a repeated question is kept once, and an edited answer keeps its key', () => {
  assert.strictEqual(parseNotes('a :: b\nA :: c').length, 1);
  assert.strictEqual(parseNotes('a :: b')[0].key, parseNotes('a :: new')[0].key);
});

const NOW = new Date(2026, 5, 15, 21, 30).getTime();
const midnight = (day) => new Date(2026, 5, day).getTime();

test('schedule: each success waits longer, a failure starts again', () => {
  let entry;
  const dues = [];
  for (let i = 0; i < 3; i++) { entry = schedule.grade(entry, true, NOW); dues.push(entry.due); }
  assert.deepStrictEqual(dues, [midnight(16), midnight(18), midnight(22)]);
  entry = schedule.grade(entry, false, NOW);
  assert.strictEqual(entry.due, NOW + 60000);
  assert.strictEqual(schedule.grade(entry, true, NOW).due, midnight(16));
  for (let i = 0; i < 20; i++) entry = schedule.grade(entry, true, NOW);
  assert.strictEqual(entry.box, schedule.DAYS.length - 1);
});

test('schedule: overdue first, then new, then failed ones that are nearly due', () => {
  const cards = ['new', 'late', 'later', 'failed', 'future'].map((key) => ({ key }));
  const state = {
    late: { box: 0, due: NOW - 5 }, later: { box: 0, due: NOW - 50 },
    failed: { box: -1, due: NOW + 60000 }, future: { box: 2, due: NOW + 9e8 }
  };
  const order = [];
  for (;;) {
    const { card } = schedule.plan(cards, state, NOW);
    if (!card || order.length > 9) break;
    order.push(card.key);
    state[card.key] = schedule.grade(state[card.key], true, NOW);
  }
  assert.deepStrictEqual(order, ['later', 'late', 'new', 'failed']);
  assert.strictEqual(schedule.plan(cards, state, NOW).nextDue, midnight(16));
});

test('sudoku: generated grids have one solution', () => {
  for (let i = 0; i < 200; i++) {
    const grid = sudoku.generate();
    assert.strictEqual(sudoku.count(grid, 5), 1);
    assert.ok(grid.filter(Boolean).length <= 8);
    assert.deepStrictEqual(sudoku.clashes(grid), []);
  }
});

test('sudoku: finds clashes and knows when it is solved', () => {
  const full = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
  assert.strictEqual(sudoku.solved(full), true);
  assert.strictEqual(sudoku.solved([0, ...full.slice(1)]), false);
  assert.deepStrictEqual(sudoku.clashes([1, 1, ...Array(14).fill(0)]), [0, 1]);
  assert.strictEqual(sudoku.solved([2, ...full.slice(1)]), false);
});

test('videos: every kind of YouTube link', () => {
  const id = 'dQw4w9WgXcQ';
  for (const link of [
    `https://www.youtube.com/watch?v=${id}&t=10s`, `youtu.be/${id}?si=x`, `https://youtube.com/shorts/${id}`,
    `m.youtube.com/watch?v=${id}`, `https://www.youtube.com/live/${id}`
  ]) assert.deepStrictEqual(videos.parseLink(link), { video: id }, link);
  const list = 'PLabcdefghijklmnop';
  assert.deepStrictEqual(videos.parseLink(`https://www.youtube.com/playlist?list=${list}`), { list });
  assert.match(videos.embedUrl({ list }), /embed\/videoseries\?.*list=PLabc/);
  assert.match(videos.embedUrl({ video: id }), /embed\/dQw4w9WgXcQ\?/);
});

test('videos: anything else is reported, not embedded', () => {
  const { links, bad } = videos.parseLinks('https://vimeo.com/1\n\nhttps://www.youtube.com/playlist?list=WL\nnot a link\nhttps://evil.com/?v=dQw4w9WgXcQ\nyoutu.be/dQw4w9WgXcQ');
  assert.strictEqual(links.length, 1);
  assert.strictEqual(bad.length, 4);
});
