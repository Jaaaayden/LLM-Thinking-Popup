const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT } = require('./helpers/load');

const SCREEN = { left: 0, top: 0, width: 1920, height: 1040 };

function background({ refusePlace = false } = {}) {
  const session = {};
  const windows = new Map();
  const calls = [];
  let listener;
  const chrome = {
    storage: { session: { get: async () => ({ ...session }), set: async (v) => { Object.assign(session, v); } } },
    runtime: { onMessage: { addListener: (fn) => { listener = fn; } } },
    tabs: { update: async (id, { url }) => { calls.push(['navigate', url]); } },
    windows: {
      get: async (id) => windows.get(id) || Promise.reject(new Error('No window')),
      create: async (options) => {
        calls.push(['create', options]);
        if (refusePlace && 'left' in options) throw new Error('Invalid value for bounds');
        const window = { id: windows.size + 1, state: 'normal', tabs: [{ id: 7 }] };
        windows.set(window.id, window);
        return window;
      },
      update: async (id, change) => {
        calls.push(['update', id, change]);
        if (change.state) windows.get(id).state = change.state;
      }
    }
  };
  const queueDone = () => new Promise((resolve) => setTimeout(resolve, 5));
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'src/background/background.js'), 'utf8'), { chrome, console });
  return {
    calls,
    windows,
    send: (message) => { listener(message, { tab: { windowId: 99 } }); return queueDone(); }
  };
}

test('feed: opens the real page in the bottom right corner without taking focus', async () => {
  const b = background();
  await b.send({ type: 'feed-open', site: 'youtube', screen: SCREEN });
  const [, options] = b.calls[0];
  assert.deepStrictEqual({ ...options }, {
    url: 'https://www.youtube.com/shorts', type: 'popup', focused: false, width: 420, height: 780, left: 1484, top: 244
  });
});

test('feed: a second monitor to the left works, and a refused place falls back', async () => {
  const left = background();
  await left.send({ type: 'feed-open', site: 'instagram', screen: { ...SCREEN, left: -1920 } });
  assert.strictEqual(left.calls[0][1].left, -436);
  assert.strictEqual(left.calls[0][1].url, 'https://www.instagram.com/reels/');
  const refused = background({ refusePlace: true });
  await refused.send({ type: 'feed-open', site: 'youtube', screen: SCREEN });
  assert.strictEqual(refused.windows.size, 1);
});

test('feed: reuses the window, changes site in it, and makes a new one once closed', async () => {
  const b = background();
  await Promise.all([
    b.send({ type: 'feed-open', site: 'youtube', screen: SCREEN }), b.send({ type: 'feed-open', site: 'youtube', screen: SCREEN })
  ]);
  assert.strictEqual(b.windows.size, 1);
  await b.send({ type: 'feed-open', site: 'instagram', screen: SCREEN });
  assert.deepStrictEqual(b.calls.at(-1), ['navigate', 'https://www.instagram.com/reels/']);
  b.windows.clear();
  await b.send({ type: 'feed-open', site: 'instagram', screen: SCREEN });
  assert.strictEqual(b.windows.size, 1);
});

test('feed: when the answer is ready, minimises or flags the chat window', async () => {
  const b = background();
  await b.send({ type: 'feed-ready', then: 'minimize' }); // nothing open
  assert.strictEqual(b.calls.length, 0);
  await b.send({ type: 'feed-open', site: 'youtube', screen: SCREEN });
  await b.send({ type: 'feed-ready', then: 'leave' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(b.calls.at(-1))), ['update', 99, { drawAttention: true }]);
  await b.send({ type: 'feed-ready', then: 'minimize' });
  assert.strictEqual(b.windows.get(1).state, 'minimized');
});
