// Looks at the layout itself. A style of one activity once broke another, and
// every test of what the activities do still passed.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { start } = require('./browser');

let t;
before(async () => {
  t = await start();
  await t.settings({ startDelay: 0 });
  await t.store({ decks: [{ id: '1', name: 'n', text: 'Capital of Peru :: Lima' }] });
});
after(() => t.close());

// The first row and the third are empty.
const GRID = [0, 0, 0, 0, 1, 3, 0, 0, 0, 0, 0, 0, 2, 0, 4, 1];

// The same at 6 by 6, with more buttons.
const GRID6 = Array.from({ length: 36 }, (_, i) => [1, 2, 3, 4, 5, 6][i] || 0);

const BOARD = '.board, .sudoku, .level-board';

for (const [width, height, least] of [[360, 520, 270], [430, 480, 230], [280, 360, 120]]) {
  test(`card of ${width} by ${height}: rows are one line, nothing sticks out, the board gets the room`, async () => {
    await t.store({ cardPlace: { edgeX: 'right', x: 16, edgeY: 'bottom', y: 60, width, height } });
    await t.seed('chatgpt/one', { sudoku: { given: GRID, grid: GRID, step: 'easy', elapsed: 0 } });
    const page = await t.openChat('https://chatgpt.com/c/one');
    await t.send(page);
    const card = await t.card(page);
    for (const id of ['chess', 'cards', 'sudoku', 'meander', 'parcels', 'video']) {
      await card.locator(`#tabs [data-id=${id}]`).click();
      const board = !['cards', 'video'].includes(id);
      if (board) await card.locator(BOARD).waitFor(); else await page.waitForTimeout(200);
      const seen = await card.evaluate((css) => {
        const root = document.getElementById('root');
        const box = (e) => e.getBoundingClientRect();
        const area = box(root);
        return {
          row: Math.max(...[...root.querySelectorAll('.row')].map((e) => box(e).height)),
          out: [...root.querySelectorAll('.row > *, .status, .board-space > *')].filter((e) => {
            const b = box(e);
            return b.width && (b.left < area.left - 1 || b.right > area.right + 1 || b.bottom > innerHeight);
          }).map((e) => e.className || e.textContent),
          // Cells of one size, also in a row with no number in it.
          cells: [...root.querySelectorAll('.sudoku button')].map((e) => Math.round(box(e).height - box(e).width)).filter((d) => Math.abs(d) > 4),
          board: Math.round(root.querySelector(css)?.getBoundingClientRect().width),
          // Everything to press, except the cells of a board, is high enough for a finger.
          low: [...document.querySelectorAll('button, select')].filter((e) => !e.closest('.board-space') && box(e).height && box(e).height < 31.5).map((e) => `${e.textContent.slice(0, 20)} ${box(e).height}`)
        };
      }, BOARD);
      const what = `${id}: ${JSON.stringify(seen)}`;
      assert.ok(seen.row < 50, what);
      assert.deepStrictEqual(seen.out, [], what);
      assert.deepStrictEqual(seen.cells, [], what);
      assert.deepStrictEqual(seen.low, [], what);
      if (board) assert.ok(seen.board >= least, what);
    }
    await page.close();
  });
}

// Long times and "now Medium +" beside the board, in windows from large to low.
for (const [activity, grid] of [['sudoku', GRID], ['sudoku', GRID6], ['parcels']]) {
  test(`${activity}${grid ? `, ${grid.length} cells` : ''}: long times fit, small and full, down to a low window`, async () => {
    const minutes = { medium: 754000, medium2: 754000, hard: 754000 };
    await t.settings({ activity, view: 'small', baseSudoku: 'medium', baseParcels: 'medium' }); // the test before left it full
    await t.store({ form: { [activity]: { up: 1, points: 2, at: Date.now(), usual: minutes, best: minutes, day: null, today: 12 } }, cardPlace: { edgeX: 'right', x: 16, edgeY: 'bottom', y: 60, width: 360, height: 520 } });
    if (activity === 'sudoku') {
      await t.seed('chatgpt/times', { sudoku: { given: grid, grid: grid.map((n, i) => n || (i === grid.indexOf(0) ? 2 : 0)), step: 'medium2', base: 'medium', elapsed: 754000 } });
    }
    const page = await t.openChat('https://chatgpt.com/c/times');
    await t.send(page);
    const card = await t.card(page);
    await card.locator(BOARD).waitFor();
    await card.locator('.raised', { hasText: /^now (Medium \+|Hard)$/ }).waitFor();
    const look = async (what) => {
      await page.waitForTimeout(450);
      const seen = await card.evaluate(() => {
        const box = (e) => e.getBoundingClientRect();
        const shown = [...document.querySelectorAll('.above > *, .times, .times dd, .controls button, .says')].filter((e) => box(e).width);
        const [times, controls] = ['.times', '.controls'].map((s) => box(document.querySelector(s)));
        return {
          out: shown.filter((e) => box(e).right > innerWidth + 1 || box(e).bottom > innerHeight + 1).map((e) => e.className || e.textContent),
          wrapped: shown.filter((e) => e.matches('dd') && box(e).height > parseFloat(getComputedStyle(e).fontSize) * 1.6).map((e) => e.textContent),
          past: shown.filter((e) => e.matches('dd') && box(e).left + e.scrollWidth > times.right).map((e) => e.textContent),
          over: times.width > 0 && times.bottom > controls.top + 1,
          raised: document.querySelector('.raised').offsetWidth > 8
        };
      });
      assert.deepStrictEqual(seen, { out: [], wrapped: [], past: [], over: false, raised: true }, `${what}: ${JSON.stringify(seen)}`);
    };
    await look('small');
    await page.locator('#braintease-card .view').click();
    for (const [width, height] of [[1280, 800], [800, 600], [700, 700], [620, 420], [600, 360]]) {
      await page.setViewportSize({ width, height });
      await look(`full ${width} by ${height}`);
    }
    await page.close();
  });
}

test('chess: the buttons stay where they are when a mark, a longer line or the end of a streak comes', async () => {
  const day = await t.inExtension(() => BrainTease.stats.dayKey(new Date()));
  const mark = { how: 'clean', ms: 9000, game: 'chess', label: 900 };
  await t.settings({ activity: 'chess', view: 'small' });
  await t.store({ run: { streak: 6, best: 6, day, strict: true, marks: Array(6).fill(mark) } });
  const page = await t.openChat('https://chatgpt.com/c/still');
  await t.send(page);
  const card = await t.card(page);
  await page.locator('#braintease-card .view').click();
  await card.getByText('Next: your usual +80 for the streak').waitFor();
  await page.waitForTimeout(450);
  const hint = card.getByRole('button', { name: 'Hint' });
  const before = await hint.boundingBox();
  await hint.click();
  await card.locator('.marks li:nth-child(7)').waitFor();
  await card.getByText('Next: your usual').waitFor({ state: 'hidden' });
  assert.deepStrictEqual(await hint.boundingBox(), before);
  await page.close();
});

test('chess: a hint is shown whole in the smallest card', async () => {
  await t.settings({ activity: 'chess', view: 'small' });
  await t.store({ cardPlace: { edgeX: 'right', x: 16, edgeY: 'bottom', y: 60, width: 280, height: 360 } });
  const page = await t.openChat('https://chatgpt.com/c/tiny');
  await t.send(page);
  const card = await t.card(page);
  await card.getByText(/find the best move/).waitFor();
  for (const text of [/find the best move/, /^Hint: move the piece on/, /^Hint: [a-h]\d to [a-h]\d/]) {
    await card.locator('.status', { hasText: text }).waitFor();
    assert.ok(await card.locator('.status').evaluate((e) => e.scrollWidth <= e.clientWidth), String(text));
    await card.getByRole('button', { name: 'Hint' }).click();
  }
  await page.close();
});

test('cards: under a long question the answer is in sight', async () => {
  const long = 'why does this keep going on and on '.repeat(12);
  await t.settings({ activity: 'cards', view: 'small' });
  await t.store({ decks: [{ id: '2', name: 'n', text: `${long} :: because it can` }], cardPlace: { edgeX: 'right', x: 16, edgeY: 'bottom', y: 60, width: 280, height: 360 } });
  const page = await t.openChat('https://chatgpt.com/c/long');
  await t.send(page);
  const card = await t.card(page);
  await card.getByText('Show answer').click();
  const [box, back] = [await card.locator('.flashcard').boundingBox(), await card.locator('.back').boundingBox()];
  assert.ok(back.y >= box.y && back.y + back.height <= box.y + box.height, JSON.stringify([box, back]));
  await page.close();
});

test('the boards have no lines of the icons: tiles, paths and numbers are plain', async () => {
  await t.settings({ activity: 'meander' });
  const page = await t.openChat('https://chatgpt.com/c/plain');
  await t.send(page);
  const card = await t.card(page);
  for (const id of ['meander', 'parcels']) {
    await card.locator(`#tabs [data-id=${id}]`).click();
    await card.locator(`.level-board.${id}`).waitFor();
    const lines = await card.evaluate(() => [...new Set([...document.querySelectorAll('.level-board .tile, .level-board text')].map((e) => getComputedStyle(e).stroke))]);
    assert.deepStrictEqual(lines, ['none'], id);
  }
  assert.notStrictEqual(await card.evaluate(() => getComputedStyle(document.querySelector('.icon svg path')).stroke), 'none');
  await page.close();
});
