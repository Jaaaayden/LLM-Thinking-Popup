// Meander and Parcels, played with a real mouse and real keys.
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const { start } = require('./browser');

let t;
let page;
let card;
before(async () => { t = await start(); });
after(() => t.close());
beforeEach(async () => {
  await t.inExtension(async () => {
    await chrome.storage.local.clear();
    await chrome.storage.sync.clear();
  });
});
afterEach(async () => {
  assert.deepStrictEqual(page.warnings.filter((w) => w.startsWith('error')), []);
  await page.close();
});

// Asks something. The helper comes with the pause and finish hooks.
const send = () => (t.send ? t.send(page) : page.click('#send'));
const base = async (step) => {
  await card.locator('select.base').selectOption(step);
  for (let i = 0; i < 100; i++) {
    const { meander, parcels } = (await t.place()).states;
    const store = meander || parcels;
    if (store.step === step && store.boards[step]) return;
    await page.waitForTimeout(50);
  }
};
const settled = () => page.waitForTimeout(400); // the card has finished opening
async function open(activity) {
  await t.settings({ startDelay: 0, activity });
  page = await t.openChat();
  await send();
  card = await t.card(page);
  await card.locator('.level-board').waitFor();
  await settled();
}
// The board as saved: { level, drawn, hints, ... }.
async function saved(game) {
  await page.waitForTimeout(100);
  const store = await t.saved(game);
  return store.boards[store.step];
}
async function middle(size, cell) {
  const { x, y, width } = await card.locator('.level-board').boundingBox();
  const step = width / size;
  return [x + (cell % size + 0.5) * step, y + (Math.floor(cell / size) + 0.5) * step];
}
async function drag(size, cells, steps = 4) {
  await page.mouse.move(...await middle(size, cells[0]));
  await page.mouse.down();
  for (const cell of cells.slice(1)) await page.mouse.move(...await middle(size, cell), { steps });
  await page.mouse.up();
}
const press = async (...keys) => { for (const key of keys) await page.keyboard.press(key); };
const arrow = (size, from, to) => ({ 1: 'ArrowRight', [-1]: 'ArrowLeft', [size]: 'ArrowDown', [-size]: 'ArrowUp' })[to - from];
const corners = (size, [left, top, w, h]) => [top * size + left, (top + h - 1) * size + left + w - 1];

test('meander: drag, drag back, undo, and solve with one long stroke', async () => {
  await open('meander');
  const { level: { size, path } } = await saved('meander');
  await drag(size, path.slice(0, 7));
  assert.deepStrictEqual((await saved('meander')).drawn, path.slice(0, 7));
  await drag(size, path.slice(3, 7).reverse()); // back along the path: erases
  assert.deepStrictEqual((await saved('meander')).drawn, path.slice(0, 4));
  await card.getByRole('button', { name: 'Undo' }).click(); // the whole stroke at once
  assert.deepStrictEqual((await saved('meander')).drawn, path.slice(0, 7));
  await page.mouse.click(...await middle(size, path[2])); // a tap on the path goes back too
  assert.deepStrictEqual((await saved('meander')).drawn, path.slice(0, 3));
  await card.getByRole('button', { name: 'Clear' }).click();
  assert.deepStrictEqual((await saved('meander')).drawn, [path[0]]);

  await drag(size, [...path, ...path.slice(0, -1).reverse()], 1); // fast: one mouse event per cell, and on after the end
  await page.mouse.click(...await middle(size, path[3]));
  assert.match(await card.locator('.status').textContent(), /^Solved/);
  const stats = await t.stored('statsV2');
  assert.deepStrictEqual([stats.solved, stats.streak], [1, 1]);
  await card.getByText('Next level').click();
  const next = await saved('meander');
  assert.notDeepStrictEqual(next.level.path, path);
  assert.deepStrictEqual(next.drawn, [next.level.path[0]]);
  await drag(next.level.size, next.level.path.slice(0, 5)); // a new board takes strokes too
  assert.deepStrictEqual((await saved('meander')).drawn, next.level.path.slice(0, 5));
  await base('medium');
  const medium = await saved('meander');
  await drag(medium.level.size, medium.level.path.slice(0, 9));
  assert.deepStrictEqual((await saved('meander')).drawn, medium.level.path.slice(0, 9));
});

test('meander: every cell is heard while the pointer moves, and going back too', async () => {
  await open('meander');
  const { level: { size, path } } = await saved('meander');
  await card.evaluate(() => {
    window.heard = [];
    const { start } = BrainTease.Sounds.prototype;
    BrainTease.Sounds.prototype.start = function (name, note) { heard.push([name, note, this.audio.state]); return start.call(this, name, note); };
  });
  const heard = () => card.evaluate(() => heard);
  await page.mouse.move(...await middle(size, path[0]));
  await page.mouse.down();
  for (const cell of path.slice(1, 9)) await page.mouse.move(...await middle(size, cell), { steps: 4 });
  const drawing = await heard(); // the button is still down
  assert.strictEqual(drawing.length, 8);
  assert.ok(drawing.every(([name, , state]) => /^meander\/(cell|number)$/.test(name) && state === 'running'), JSON.stringify(drawing));
  assert.ok(drawing.at(-1)[1] > drawing[0][1]); // the notes climb
  await page.mouse.move(...await middle(size, path[7]), { steps: 4 });
  await page.mouse.up();
  assert.strictEqual((await heard()).at(-1)[0], 'meander/back');
});

test('nothing moves by itself when the user asked for less motion', async () => {
  await open('meander');
  const { level: { size, path } } = await saved('meander');
  const moving = () => card.evaluate(() => document.getAnimations().length);
  await drag(size, path.slice(0, 5), 1);
  await card.getByRole('button', { name: 'Hint' }).click();
  assert.ok(await moving() > 0); // the ring breathes
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await drag(size, path.slice(4, 8), 1);
  await card.getByRole('button', { name: 'Hint' }).click();
  assert.strictEqual(await card.locator('.ring').count(), 1);
  assert.strictEqual(await moving(), 0);
});

test('meander: a fence and a number out of turn stop the path', async () => {
  await open('meander');
  // 0 1 2 / 3 4 5 / 6 7 8 with a fence between 0 and 3; 3 is at the bottom left.
  const level = { size: 3, stones: [0, 2, 6, 8], walls: [[0, 3]], path: [0, 1, 2, 5, 4, 3, 6, 7, 8] };
  await t.shut(page);
  await page.waitForTimeout(300);
  await t.inExtension(async (l) => {
    const { places } = await chrome.storage.local.get(['places']);
    const key = `place:${places.at(-1)[0]}`;
    const { [key]: place } = await chrome.storage.local.get([key]);
    place.states.meander.boards.easy = { level: l, drawn: [0], undo: [], hints: 0, elapsed: 0 };
    await chrome.storage.local.set({ [key]: place });
  }, level);
  await page.evaluate(() => window.endReply());
  await page.waitForTimeout(1200);
  await send();
  card = await t.card(page);
  await card.locator('.wall').waitFor();
  await settled();
  await drag(3, [0, 3]);
  assert.deepStrictEqual((await saved('meander')).drawn, [0]);
  assert.strictEqual(await card.locator('.status').textContent(), 'A fence is in the way');
  await drag(3, [0, 1, 4, 3, 6]);
  assert.deepStrictEqual((await saved('meander')).drawn, [0, 1, 4, 3]);
  assert.strictEqual(await card.locator('.status').textContent(), '2 comes before 3');

  await card.getByRole('button', { name: 'Hint' }).click(); // it went wrong at 4
  assert.deepStrictEqual((await saved('meander')).drawn, [0, 1]);
  assert.strictEqual(await card.locator('.cross').count(), 1);
  assert.strictEqual(await card.locator('.ring').count(), 1);
  await press('u');
  assert.deepStrictEqual((await saved('meander')).drawn, [0, 1, 4, 3]);
});

test('meander: solved with the keyboard, after closing the card halfway', async () => {
  await open('meander');
  const { level: { size, path } } = await saved('meander');
  const keys = path.slice(1).map((cell, i) => arrow(size, path[i], cell));
  await card.locator('.level-board').focus();
  await press(...keys.slice(0, 10));
  const back = { ArrowUp: 'ArrowDown', ArrowDown: 'ArrowUp', ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft' };
  await press(back[keys[9]]); // the way it came: one cell back
  assert.deepStrictEqual((await saved('meander')).drawn, path.slice(0, 10));
  await press(keys[9]);

  await t.shut(page);
  await page.evaluate(() => window.endReply());
  await page.waitForTimeout(1200);
  await send();
  card = await t.card(page);
  await card.getByText('Where you left off').waitFor();
  const again = await saved('meander');
  assert.deepStrictEqual([again.level.path, again.drawn], [path, path.slice(0, 11)]);
  await card.locator('.level-board').focus();
  await press(...keys.slice(10));
  await card.getByText(/^Solved/).waitFor();
  await press('Enter');
  await card.getByText(/^Draw one path/).waitFor();
});

test('parcels: drag, take away, refuse, and solve', async () => {
  await open('parcels');
  const { level } = await saved('parcels');
  const { size, parcels } = level;
  await drag(size, corners(size, parcels[0]));
  assert.deepStrictEqual((await saved('parcels')).drawn, [parcels[0]]);
  const tap = async () => page.mouse.click(...await middle(size, corners(size, parcels[0])[0]));
  await tap(); // picks it
  assert.deepStrictEqual((await saved('parcels')).drawn, [parcels[0]]);
  await tap();
  assert.deepStrictEqual((await saved('parcels')).drawn, []);
  await drag(size, [0, size * size - 1]);
  assert.strictEqual(await card.locator('.status').textContent(), 'More than one clue in it. Drag on, or tap it to clear');
  assert.deepStrictEqual((await saved('parcels')).drawn, []);
  await press('u'); // the draft
  assert.strictEqual(await card.locator('.plan').count(), 0);
  await press('u');
  assert.deepStrictEqual((await saved('parcels')).drawn, [parcels[0]]);

  // From the other corner, and by two taps.
  for (const cell of corners(size, parcels[2])) await page.mouse.click(...await middle(size, cell));
  await drag(size, corners(size, parcels[1]).reverse());
  assert.deepStrictEqual((await saved('parcels')).drawn, [parcels[0], parcels[2], parcels[1]]);
  for (const rect of parcels.slice(3)) await drag(size, corners(size, rect));
  await card.getByText(/^Solved/).waitFor();
  assert.strictEqual((await t.stored('statsV2')).solved, 1);
});

test('parcels: every parcel from a middle cell to one side and then the other', async () => {
  await open('parcels');
  const { level: { size, parcels } } = await saved('parcels');
  for (const [i, [left, top, w, h]] of parcels.entries()) {
    const cell = (x, y) => (top + y) * size + left + x;
    const middle = cell(Math.floor((w - 1) / 2), Math.floor((h - 1) / 2));
    const path = [middle, cell(0, 0), middle, cell(w - 1, h - 1)];
    if (i % 2 || w * h === 1) {
      await drag(size, w * h === 1 ? [middle] : path);
      if (w * h === 1) await drag(size, [middle]); // two taps
    } else { // let go in between
      await drag(size, path.slice(0, 2));
      await drag(size, path.slice(2));
    }
    if (i < parcels.length - 1) assert.deepStrictEqual((await saved('parcels')).drawn.at(-1), parcels[i], `${i}: ${parcels[i]}`);
  }
  await card.getByText(/^Solved/).waitFor();
});

test('parcels: solved with the keyboard and one hint', async () => {
  await open('parcels');
  const { level: { size, clues, parcels } } = await saved('parcels');
  await card.getByRole('button', { name: 'Hint' }).click();
  assert.strictEqual(await card.locator('.ring').count(), 1);
  let at = clues[0].cell;
  const go = async (to) => {
    const dx = to % size - at % size;
    const dy = Math.floor(to / size) - Math.floor(at / size);
    await press(...Array(Math.abs(dx)).fill(dx > 0 ? 'ArrowRight' : 'ArrowLeft'), ...Array(Math.abs(dy)).fill(dy > 0 ? 'ArrowDown' : 'ArrowUp'));
    at = to;
  };
  for (const rect of parcels) {
    const [from, to] = corners(size, rect);
    await go(from);
    await press('Enter');
    await go(to);
    await press('Enter');
  }
  // The line grows a moment later by how far the next step is, so wait for all of it.
  await card.getByText('Solved with 1 hint! 3 more in a row for Medium', { exact: true }).waitFor();
});

test('each difficulty keeps its own board, and the next level is there at once', async () => {
  await open('parcels');
  const { level: easy } = await saved('parcels');
  await drag(easy.size, corners(easy.size, easy.parcels[0]));
  await base('hard');
  await card.locator('.level-board').waitFor();
  assert.strictEqual((await saved('parcels')).level.difficulty, 'hard');
  await base('easy');
  assert.deepStrictEqual((await saved('parcels')).drawn, [easy.parcels[0]]);
  await base('hard');
  for (let i = 0; i < 50 && !(await t.stored('shared:parcels')).ahead.hard; i++) await page.waitForTimeout(100); // made meanwhile
  const ms = await card.evaluate(async () => {
    const start = performance.now();
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Skip').click();
    while (!document.querySelector('.level-board')) await new Promise(requestAnimationFrame);
    return performance.now() - start;
  });
  assert.ok(ms < 100, `${ms} ms`);
});
