// One test per bug found in the 2026-12-26 review. Each fails on d5ad949, except
// "closing twice", which that commit had already fixed (it fails on 23d3860):
//   git archive d5ad949 | tar -x -C <dir> && BT_ROOT=<dir> npm test
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { createClock } = require('./helpers/clock');

const ROOT = process.env.BT_ROOT || path.join(__dirname, '..');

// White: Ra1-a8 is mate, and so is Rb1-b8.
const TWO_MATES = { id: 'mates', pgn: null, fen: '6k1/5ppp/8/8/8/8/5PPP/RR4K1 w - - 0 1', solution: ['a1a8'] };
const PROMOTION = { id: 'promo', fen: '8/P5k1/8/8/8/8/6K1/8 w - - 0 1', solution: ['a7a8q'] };

// Loads the content scripts the manifest lists into a fake page.
async function open({ url = 'https://chatgpt.com/', puzzles = [], sync = {}, local = {}, now } = {}) {
  const clock = createClock(now);
  const dom = new JSDOM('<!doctype html><body></body>', { url, runScripts: 'outside-only' });
  const { window } = dom;
  const store = { local: { ...local }, sync: { chessEnabled: true, videoEnabled: false, startDelay: 0, ...sync } };
  const listeners = [];
  const area = (name) => ({
    get: async (keys) => Object.fromEntries(keys.filter((k) => k in store[name]).map((k) => [k, store[name][k]])),
    set: async (values) => {
      Object.assign(store[name], structuredClone(values));
      listeners.forEach((fn) => fn({}, name));
    },
    remove: async (keys) => { for (const k of keys) delete store[name][k]; }
  });
  const RealDate = window.Date;
  window.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [clock.now()])); }
    static now() { return clock.now(); }
  };
  Object.assign(window, {
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
    setInterval: clock.setInterval, clearInterval: clock.clearInterval,
    requestAnimationFrame: (fn) => clock.setTimeout(fn, 16),
    Audio: class { load() {} play() { return Promise.resolve(); } },
    MutationObserver: class { observe() {} disconnect() {} },
    structuredClone,
    chrome: {
      storage: { local: area('local'), sync: area('sync'), onChanged: { addListener: (fn) => listeners.push(fn) } },
      runtime: {
        getURL: (p) => p,
        sendMessage: async () => {
          const next = puzzles.shift();
          if (next === 'hang') return new Promise(() => {});
          if (!next) return { success: false };
          return { success: true, data: { game: { pgn: '' }, puzzle: next } };
        }
      }
    }
  });
  window.console = { log() {}, error() {}, warn() {} };
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const code = manifest.content_scripts[0].js.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n;\n');
  // The review's puzzles are given as positions, so skip the PGN replay.
  window.eval(`${code}
    ;PuzzleService.prototype.pgnToFen = () => window.__fens.shift();
    window.__get = (name) => eval(name);`);
  window.__fens = puzzles.filter((p) => p && p.fen).map((p) => p.fen);

  await clock.tick(0); // the scripts read their settings first

  const $ = (id) => window.document.getElementById(id);
  return {
    window, clock, store, $,
    overlay: window.overlayManager,
    settings: (values) => window.chrome.storage.sync.set(values),
    mode: () => window.overlayManager.activeMode,
    busy(on) {
      const old = window.document.querySelector('[data-testid="stop-button"]');
      if (on && !old) window.document.body.insertAdjacentHTML('beforeend', '<button data-testid="stop-button"></button>');
      if (!on && old) old.remove();
    },
    saved() {
      const v2 = store.local.statsV2;
      if (v2) return { solved: v2.solved, average: v2.timeMs / v2.solved };
      return { solved: store.local.totalPuzzlesSolved, average: store.local.avgTimePerPuzzle };
    },
    streak: () => (store.local.statsV2 || store.local).streak
  };
}

test('average time counts solving, not waiting, and is saved once', async () => {
  const t = await open({ puzzles: [{ ...TWO_MATES }, { ...PROMOTION }] });
  t.busy(true);
  await t.clock.tick(500);
  await t.clock.tick(10000);
  t.mode().onDrop('a1', 'a8');
  await t.clock.tick(20000);
  t.window.document.querySelector('.bt-close-btn').click();
  await t.clock.tick(60000);
  t.busy(false);
  await t.clock.tick(1000);
  const { solved, average } = t.saved();
  assert.strictEqual(solved, 1);
  assert.ok(average >= 9000 && average <= 11500, `average was ${average} ms`);
});

test('closing twice does not save the session twice', async () => {
  const t = await open({ puzzles: [{ ...TWO_MATES }, { ...PROMOTION }] });
  t.overlay.show('chess');
  await t.clock.tick(1000);
  t.mode().onDrop('a1', 'a8');
  await t.clock.tick(1000);
  t.overlay.hide();
  t.overlay.hide();
  await t.clock.tick(1000);
  assert.strictEqual(t.saved().solved, 1);
});

test('the overlay survives a stop button that vanishes for 200 ms', async () => {
  const t = await open({ puzzles: [{ ...TWO_MATES }, { ...TWO_MATES }] });
  t.overlay.show('chess');
  await t.clock.tick(1000);
  t.overlay.hide();
  await t.clock.tick(200);
  t.overlay.show('chess');
  await t.clock.tick(5000);
  assert.ok(t.$('braintease-overlay'), 'overlay is gone');
  assert.ok(t.$('bt-chessboard'), 'board is gone');
});

test('Close is there while Lichess has not answered', async () => {
  const t = await open({ puzzles: ['hang'] });
  t.overlay.show('chess');
  await t.clock.tick(1000);
  t.window.document.querySelector('.bt-close-btn').click();
  await t.clock.tick(1000);
  assert.strictEqual(t.$('braintease-overlay'), null);
});

test('Lichess down: a retry, not an unsolvable start position', async () => {
  const t = await open({ puzzles: [null, { ...TWO_MATES }] });
  t.overlay.show('chess');
  await t.clock.tick(1000);
  assert.strictEqual(t.$('bt-chessboard'), null);
  t.$('bt-retry-btn').click();
  await t.clock.tick(1000);
  assert.ok(t.$('bt-chessboard'));
});

test('Lichess down after a solve: a retry, not a dead end', async () => {
  const t = await open({ puzzles: [{ ...TWO_MATES }, null, { ...PROMOTION }] });
  t.overlay.show('chess');
  await t.clock.tick(1000);
  t.mode().onDrop('a1', 'a8');
  await t.clock.tick(1000);
  t.$('bt-retry-btn').click();
  await t.clock.tick(1000);
  assert.strictEqual(t.mode().currentPuzzleId, 'promo');
});

test('any checkmate solves the puzzle', async () => {
  const t = await open({ puzzles: [{ ...TWO_MATES }, { ...PROMOTION }] });
  t.overlay.show('chess');
  await t.clock.tick(1000);
  t.mode().onDrop('b1', 'b8');
  await t.clock.tick(1000);
  assert.strictEqual(t.mode().sessionPuzzles.length, 1);
});

test('solving during the skip countdown does not skip the next puzzle', async () => {
  const t = await open({ puzzles: [{ ...TWO_MATES }, { ...PROMOTION }, { ...TWO_MATES, id: 'third' }] });
  t.overlay.show('chess');
  await t.clock.tick(1000);
  t.$('bt-skip-btn').click();
  await t.clock.tick(500);
  t.mode().onDrop('a1', 'a8');
  await t.clock.tick(10000);
  assert.strictEqual(t.mode().currentPuzzleId, 'promo');
  assert.strictEqual(t.mode().skippedPuzzleIds.size, 0);
});

test('the current time ticks', async () => {
  const t = await open({ puzzles: [{ ...TWO_MATES }] });
  t.overlay.show('chess');
  await t.clock.tick(4500);
  const seconds = parseInt(t.window.document.querySelectorAll('.bt-stat-value')[1].textContent, 10);
  assert.ok(seconds >= 3, `showed ${seconds}s`);
});

const day = (n, hour = 12) => new Date(2026, 5, n, hour).getTime();
async function solveDaily(t) {
  t.overlay.show('chess');
  await t.clock.tick(1000);
  t.mode().onDrop('a1', 'a8');
  await t.clock.tick(1000);
  t.overlay.hide();
  await t.clock.tick(1000);
}
async function watchVideo(t) {
  await t.settings({ chessEnabled: false, videoEnabled: true });
  t.busy(true);
  await t.clock.tick(3000);
  t.busy(false);
  await t.clock.tick(3000);
}

test('streak: chess yesterday and video today is two days', async () => {
  const t = await open({ puzzles: [{ ...TWO_MATES }], now: day(14) });
  await solveDaily(t);
  t.clock.setNow(day(15));
  await watchVideo(t);
  assert.strictEqual(t.streak(), 2);
});

test('streak: chess and video on one day count once', async () => {
  const yesterday = await open({ now: day(13) });
  await watchVideo(yesterday);
  const t = await open({ puzzles: [{ ...TWO_MATES }], now: day(14), local: yesterday.store.local });
  await solveDaily(t);
  await watchVideo(t);
  assert.strictEqual(t.streak(), 2);
});

test('streak: a tab left open past midnight counts the new day', async () => {
  const t = await open({ now: day(14) });
  await watchVideo(t);
  t.clock.setNow(day(15));
  await watchVideo(t);
  assert.strictEqual(t.streak(), 2);
});

test('streak: the day changes at local midnight', async () => {
  process.env.TZ = 'America/Los_Angeles';
  try {
    const morning = await open({ now: day(14, 10) });
    await watchVideo(morning);
    // 22:00 on the 14th is already the 15th in UTC.
    const t = await open({ now: day(14, 22), local: morning.store.local });
    await watchVideo(t);
    assert.strictEqual(t.streak(), 1);
  } finally {
    delete process.env.TZ;
  }
});

test('the sound button says Muted when the last overlay was muted', async () => {
  const t = await open({ puzzles: [{ ...TWO_MATES }, { ...TWO_MATES }] });
  t.overlay.show('chess');
  await t.clock.tick(500);
  t.window.document.querySelector('.bt-audio-btn').click();
  t.overlay.hide();
  await t.clock.tick(500);
  t.overlay.show('chess');
  await t.clock.tick(500);
  assert.match(t.window.document.querySelector('.bt-audio-btn').textContent, /🔇/);
});

test('the promotion key does not reach the chat box', async () => {
  const t = await open({ puzzles: [{ ...PROMOTION }] });
  t.overlay.show('chess');
  await t.clock.tick(1000);
  t.mode().onDrop('a7', 'a8');
  const key = new t.window.KeyboardEvent('keydown', { key: 'q', bubbles: true, cancelable: true });
  t.window.document.body.dispatchEvent(key);
  assert.ok(key.defaultPrevented);
  assert.strictEqual(t.mode().sessionPuzzles.length + t.mode().currentMoveIndex > 0, true);
});

test('an unknown site is not treated as ChatGPT', async () => {
  const t = await open({ url: 'https://example.com/', puzzles: [{ ...TWO_MATES }] });
  t.busy(true);
  await t.clock.tick(2000);
  assert.strictEqual(t.$('braintease-overlay'), null);
});

test('Gemini: a button that only mentions "stop" is not a reply', async () => {
  const t = await open({ url: 'https://gemini.google.com/', puzzles: [{ ...TWO_MATES }] });
  t.window.document.body.insertAdjacentHTML('beforeend', '<button aria-label="Stop sharing this chat"></button>');
  await t.clock.tick(2000);
  assert.strictEqual(t.$('braintease-overlay'), null);
  t.window.document.body.insertAdjacentHTML('beforeend', '<button aria-label="Stop response"></button>');
  await t.clock.tick(2000);
  assert.ok(t.$('braintease-overlay'));
});
