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
          board: Math.round(root.querySelector(css)?.getBoundingClientRect().width)
        };
      }, BOARD);
      const what = `${id}: ${JSON.stringify(seen)}`;
      assert.ok(seen.row < 50, what);
      assert.deepStrictEqual(seen.out, [], what);
      assert.deepStrictEqual(seen.cells, [], what);
      if (board) assert.ok(seen.board >= least, what);
    }
    await page.close();
  });
}
