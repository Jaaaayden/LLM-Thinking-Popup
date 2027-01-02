// Looks at the layout itself. A style of one activity once broke another, and
// every test of what the activities do still passed.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { start } = require('./browser');
const contrast = require('./contrast');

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
          raised: ((e) => e.offsetWidth > 8 && e.scrollWidth <= e.clientWidth + 1)(document.querySelector('.raised'))
        };
      });
      assert.deepStrictEqual(seen, { out: [], wrapped: [], past: [], over: false, raised: true }, `${what}: ${JSON.stringify(seen)}`);
    };
    await look('small');
    await page.locator('#braintease-card .view').click();
    for (const [width, height] of [[1280, 800], [800, 600], [700, 700], [620, 420], [600, 360], [700, 380], [700, 400], [900, 380], [1100, 400], [1366, 380], [1366, 400], [1366, 420]]) {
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

// Above the board of a small card: the menu, "now Medium +", the best time, the time and the sound.
for (const [activity, step] of [['sudoku', 'medium2'], ['meander', 'medium2'], ['parcels', 'hard']]) {
  test(`${activity}: long times never squeeze the difficulty menu, and the sound button stays inside`, async () => {
    const setting = `base${activity[0].toUpperCase()}${activity.slice(1)}`;
    const form = (ms) => ({ form: { [activity]: { up: 1, points: 1, helps: 0, at: Date.now(), usual: { [step]: ms }, best: { [step]: ms }, day: null, today: 2 } } });
    await t.settings({ activity, view: 'small', [setting]: 'medium' });
    await t.store({ ...form(754000), cardPlace: { edgeX: 'right', x: 16, edgeY: 'bottom', y: 60, width: 360, height: 520 } });
    const page = await t.openChat(`https://chatgpt.com/c/row-${activity}`);
    await t.send(page);
    const card = await t.card(page);
    await card.locator(BOARD).waitFor();
    await card.locator('.mine', { hasText: 'best 12m 34s' }).waitFor();
    for (const [width, height] of [[280, 360], [320, 460], [360, 520]]) {
      await page.evaluate(([w, h]) => Object.assign(document.getElementById('braintease-card').style, { width: `${w}px`, height: `${h}px` }), [width, height]);
      await page.waitForTimeout(100);
      for (const [now, best] of [['12m 34s', 'best 12m 34s'], ['2m 5s', 'best 1m 35s'], ['21s', 'best 9s']]) {
        const seen = await card.evaluate(([time, mine]) => {
          const at = (s) => document.querySelector(s);
          at('.time').textContent = time;
          at('.mine').textContent = mine;
          const box = (s) => at(s).getBoundingClientRect();
          const [row, caption, menu, clock, sound] = ['.above', '.caption', '.base', '.clock', '.icon'].map(box);
          const inside = (s) => { const b = box(s); return b.left >= clock.left - 1 && b.right <= clock.right + 1 && b.top < clock.bottom - 2; };
          const part = (s) => { const b = box(s); return b.top < clock.bottom - 2 && !inside(s); };
          return {
            menu: menu.right <= caption.right + 1 && at('.base').scrollWidth <= at('.base').clientWidth + 1,
            order: caption.right <= box('.raised').left && box('.raised').right <= clock.left,
            step: at('.raised').scrollWidth <= at('.raised').clientWidth + 1, time: inside('.time'), halfBest: part('.mine'), best: inside('.mine'),
            sound: sound.right <= innerWidth && sound.right <= row.right + 9 && sound.width >= 31
          };
        }, [now, best]);
        const { best: shown, ...rest } = seen;
        assert.deepStrictEqual(rest, { menu: true, order: true, step: true, time: true, halfBest: false, sound: true }, `${width}, ${now}`);
        if (width === 360 && now === '21s') assert.ok(shown, 'there is room for the best time');
      }
    }
    await page.close();
  });
}

test('sudoku and chess: how it was solved is read whole in the small card, and the button under it stays', async () => {
  const full = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
  const given = full.map((n, i) => (i === 15 ? 0 : n));
  await t.settings({ activity: 'sudoku', view: 'small', baseSudoku: 'medium', onReady: 'stay' });
  await t.store({ form: {}, cardPlace: { edgeX: 'right', x: 16, edgeY: 'bottom', y: 60, width: 360, height: 520 } });
  const cut = (card) => card.locator('.status').evaluate((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2);
  const buttons = {};
  for (const [name, slips, hints] of [['solved', 0, 0], ['solved-with', 1, 1]]) {
    await t.seed(`chatgpt/${name}`, { sudoku: { given, grid: given, step: 'medium', base: 'medium', slips, hints, elapsed: 0 } });
    const page = await t.openChat(`https://chatgpt.com/c/${name}`);
    await t.send(page);
    const card = await t.card(page);
    const board = await card.locator('.board-space').boundingBox();
    if (name === 'solved-with') await card.getByRole('button', { name: 'Hint' }).click(); else await card.getByRole('button', { name: '1', exact: true }).click();
    await card.getByText(name === 'solved-with' ? 'Solved with 1 mistake and 2 hints! 3 more in a row for Medium +' : /^Solved!/).first().waitFor();
    await card.locator('.then').waitFor();
    buttons[name] = [];
    for (const [width, height] of [[360, 520], [280, 360]]) {
      await page.evaluate(([w, h]) => Object.assign(document.getElementById('braintease-card').style, { width: `${w}px`, height: `${h}px` }), [width, height]);
      await page.waitForTimeout(100);
      assert.strictEqual(await cut(card), false, `${name}, ${width}`);
      const { y, height: high } = await card.getByRole('button', { name: 'Next sudoku' }).boundingBox();
      const inside = await card.evaluate(() => document.querySelector('.controls').getBoundingClientRect().bottom <= innerHeight);
      const now = await card.locator('.board-space').boundingBox();
      buttons[name].push([y - now.y, high, inside]);
      if (width === 360) assert.strictEqual(now.width, board.width, 'the board keeps its size');
    }
    await page.close();
  }
  assert.deepStrictEqual(buttons['solved-with'], buttons.solved);

  await t.settings({ activity: 'chess' });
  const page = await t.openChat('https://chatgpt.com/c/aided');
  await t.send(page);
  const card = await t.card(page);
  await card.getByText(/find the best move/).waitFor();
  await card.evaluate(() => { const real = window.setTimeout; window.setTimeout = (f, ms, ...rest) => (ms === 1100 ? 0 : real(f, ms, ...rest)); }); // no next one by itself
  await t.click(card, 'a1', 'a7');
  await page.waitForTimeout(600);
  for (let i = 0; i < 2; i++) await card.getByRole('button', { name: 'Hint' }).click();
  await t.click(card, 'a1', 'a8');
  await card.getByText('Solved with 1 mistake and 2 hints!').waitFor();
  assert.strictEqual(await cut(card), false);
  await page.close();
});

// What each puzzle says while it is played, from short to long.
const LINES = {
  chess: ['Good move!', 'White to play: find the best move', 'Where you left off: Black to play', 'Hint: move the piece on a1'],
  sudoku: ['Only 4 fits here', '1 to 6, once each in row, column and block', 'The 12 crossed out are wrong'],
  meander: ['Already filled', 'Draw one path from 1 to 12 through every cell, around the fences', '12 is the end of the path: go back to fill the rest'],
  parcels: ['', 'One parcel per clue, e.g. 6 is six cells. ? is any size, a dashed frame any shape', 'Wants 12 cells, wider than tall. Stretch with the arrows, then Enter',
    'Tap a cell to stretch it to there, or tap it again to take it away', 'The crossed one was wrong. Only 3 × 2 fits the ringed clue']
};
test('nothing below the line moves, whatever it says: all puzzles, in cards and windows of many sizes', async () => {
  await t.settings({ activity: 'chess', view: 'small', baseSudoku: 'hard', baseMeander: 'medium', baseParcels: 'medium' });
  await t.store({ cardPlace: { edgeX: 'right', x: 16, edgeY: 'bottom', y: 60, width: 360, height: 520 } });
  await t.seed('chatgpt/lines', { sudoku: { given: GRID6, grid: GRID6, step: 'hard', base: 'hard', slips: 0, elapsed: 754000 } });
  const page = await t.openChat('https://chatgpt.com/c/lines');
  await t.send(page);
  const card = await t.card(page);
  const look = async (what) => {
    for (const [id, lines] of Object.entries(LINES)) {
      await card.locator(`#tabs [data-id=${id}]`).click();
      await card.locator(`.play[data-game=${id}] :is(${BOARD})`).waitFor();
      await page.waitForTimeout(60);
      const seen = await card.evaluate((texts) => {
        const status = document.querySelector('.status');
        const was = [...status.childNodes];
        const boxes = () => [...document.querySelectorAll('.board-space, .controls, .pad button, .controls > button')].map((e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round).join(); }).join(' ');
        const all = texts.map((text) => {
          status.textContent = text;
          const room = document.querySelector('.says').getBoundingClientRect();
          return { text, boxes: boxes(), cut: status.scrollHeight > status.clientHeight + 2 && room.height > 0 };
        });
        status.replaceChildren(...was);
        return { moved: all.filter((a) => a.boxes !== all[0].boxes).map((a) => a.text), cut: all.filter((a) => a.cut).map((a) => a.text) };
      }, lines);
      assert.deepStrictEqual(seen, { moved: [], cut: [] }, `${id}, ${what}`);
    }
  };
  for (const [width, height] of [[360, 520], [430, 480], [280, 360], [280, 700], [600, 420], [700, 700]]) {
    await page.evaluate(([w, h]) => Object.assign(document.getElementById('braintease-card').style, { width: `${w}px`, height: `${h}px`, left: '20px', top: '20px' }), [width, height]);
    await look(`card of ${width} by ${height}`);
  }
  await page.locator('#braintease-card .view').click();
  for (const [width, height] of [[1920, 1080], [1280, 800], [1100, 700], [1000, 640], [800, 600], [720, 520], [620, 420], [500, 800]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(450);
    await look(`full view of ${width} by ${height}`);
  }
  await page.close();
});

for (const [width, height] of [[1280, 800], [720, 520], [620, 420]]) {
  test(`chess: Hint pressed twice without moving the mouse gives both halves, ${width} by ${height}`, async () => {
    await t.settings({ activity: 'chess', view: 'small' });
    const page = await t.openChat(`https://chatgpt.com/c/twice-${width}`);
    await page.setViewportSize({ width, height });
    await t.send(page);
    const card = await t.card(page);
    await page.locator('#braintease-card .view').click();
    await card.getByText(/find the best move/).waitFor();
    await page.waitForTimeout(450);
    const { x, y, width: w, height: h } = await card.getByRole('button', { name: 'Hint' }).boundingBox();
    await page.mouse.click(x + w / 2, y + h - 4);
    await card.locator('.status', { hasText: /^Hint: move the piece on/ }).waitFor();
    await page.waitForTimeout(200);
    await page.mouse.click(x + w / 2, y + h - 4);
    await card.locator('.status', { hasText: /^Hint: [a-h]\d to [a-h]\d/ }).waitFor({ timeout: 3000 });
    await page.close();
  });
}

test('how far the next step is stands there once: in the panel, or in the line where there is none', async () => {
  const given = [0, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
  await t.settings({ activity: 'sudoku', view: 'small', baseSudoku: 'easy', onReady: 'stay' });
  await t.store({ cardPlace: { edgeX: 'right', x: 16, edgeY: 'bottom', y: 60, width: 360, height: 520 }, form: {} });
  await t.seed('chatgpt/once', { sudoku: { given, grid: given, step: 'easy', base: 'easy', slips: 0, elapsed: 0 } });
  const page = await t.openChat('https://chatgpt.com/c/once');
  await t.send(page);
  const card = await t.card(page);
  await card.getByRole('button', { name: '1', exact: true }).click();
  await card.getByText('Solved! 2 more in a row for Easy +', { exact: true }).waitFor();
  const shown = () => card.evaluate(() => [...document.querySelectorAll('.then, .next')].filter((e) => e.getBoundingClientRect().width > 2).map((e) => e.className));
  assert.deepStrictEqual(await shown(), ['soft then']);
  await page.locator('#braintease-card .view').click();
  for (const [width, height, where] of [[1280, 800, 'next'], [800, 600, 'next'], [600, 360, 'soft then']]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(450);
    assert.deepStrictEqual(await shown(), [where], `${width} by ${height}`);
  }
  await page.close();
});

test('every text in the card can be read, in both themes', async () => {
  await t.settings({ activity: 'chess', view: 'small', baseSudoku: 'easy', onReady: 'stay' });
  const given = GRID.map((n, i) => n || (i === 0 ? 4 : 0));
  await t.seed('chatgpt/read', { sudoku: { given: GRID, grid: given, step: 'easy2', base: 'easy', slips: 0, elapsed: 0 } });
  const page = await t.openChat('https://chatgpt.com/c/read');
  await t.send(page);
  const card = await t.card(page);
  for (const view of ['small', 'full']) {
    for (const id of ['chess', 'cards', 'sudoku', 'meander', 'parcels', 'video']) {
      await card.locator(`#tabs [data-id=${id}]`).click();
      await page.waitForTimeout(250);
      if (id === 'cards') await card.getByText('Show answer').click();
      if (id === 'sudoku') await card.locator('.sudoku button').nth(0).click(); // the user's own 4, among the others
      const { count, low } = await contrast(page, card);
      assert.ok(count > 8, `${id}: ${count}`);
      assert.deepStrictEqual(low, [], `${id}, ${view}`);
    }
    if (view === 'small') await page.locator('#braintease-card .view').click();
  }
  await page.close();
});

test('chess: with a streak, the ELO of the puzzle is read whole in the smallest card', async () => {
  await t.settings({ activity: 'chess', view: 'small' });
  await t.store({ cardPlace: { edgeX: 'right', x: 16, edgeY: 'bottom', y: 60, width: 280, height: 360 } });
  const page = await t.openChat('https://chatgpt.com/c/elo');
  await t.send(page);
  const card = await t.card(page);
  await card.locator('.board').waitFor();
  for (const [time, whole] of [['21s', true], ['12m 34s', false]]) {
    const seen = await card.evaluate((now) => {
      const at = (s) => document.querySelector(s);
      const box = (s) => at(s).getBoundingClientRect();
      at('.chip').hidden = false;
      at('.chip').lastChild.textContent = '5';
      at('.caption').textContent = 'Daily puzzle · ELO: 1400';
      at('.time').textContent = now;
      return {
        whole: at('.caption').scrollWidth <= at('.caption').clientWidth,
        time: box('.time').left >= box('.caption').right && box('.time').right <= box('.icon').left + 1 && box('.time').width > 10,
        sound: box('.icon').right <= innerWidth
      };
    }, time);
    assert.deepStrictEqual([seen.time, seen.sound], [true, true], time);
    if (whole) assert.ok(seen.whole, time);
  }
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

test('sudoku: in the lowest card a hint stands in place of the time, whole, and over nothing', async () => {
  await t.settings({ activity: 'sudoku', view: 'small', baseSudoku: 'easy' });
  await t.store({ cardPlace: { edgeX: 'right', x: 16, edgeY: 'bottom', y: 60, width: 280, height: 360 }, form: { sudoku: { up: 1, points: 0, helps: 0, at: Date.now(), usual: {}, best: { easy2: 754000 }, day: null, today: 0 } } });
  const full = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
  const given = full.map((n, i) => (i % 3 ? n : 0));
  const wrong = given.map((n, i) => (i === 0 ? 2 : i === 3 ? 3 : n));
  await t.seed('chatgpt/low', { sudoku: { given, grid: wrong, step: 'easy2', base: 'easy', slips: 0, elapsed: 754000 } });
  const page = await t.openChat('https://chatgpt.com/c/low');
  await t.send(page);
  const card = await t.card(page);
  await card.locator('.mine', { hasText: 'best 12m' }).waitFor();
  assert.strictEqual(await card.locator('.status').isVisible(), false); // the rule is left out here
  await card.getByRole('button', { name: 'Hint' }).click();
  await card.getByText('The 2 crossed out are wrong').waitFor();
  assert.ok(await card.locator('.status').evaluate((e) => e.scrollWidth <= e.clientWidth));
  for (const what of ['.mine', '.time', '.raised']) assert.strictEqual(await card.locator(what).isVisible(), false, what);
  const [line, menu] = [await card.locator('.says').boundingBox(), await card.getByLabel('Difficulty').boundingBox()];
  assert.ok(line.x >= menu.x + menu.width, JSON.stringify([line, menu]));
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
