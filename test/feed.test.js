const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const load = require('./helpers/load');

const { ROOT } = load;
const { feed, topics } = load('src/shared/topics.js', 'src/activities/feed/address.js');

const SCREEN = { left: 0, top: 0, width: 1920, height: 1040 };

function background({ refusePlace = false, settings = {} } = {}) {
  const session = {};
  const local = {};
  const windows = new Map();
  const calls = [];
  let listener;
  const chrome = {
    storage: {
      session: { get: async () => ({ ...session }), set: async (v) => { Object.assign(session, v); } },
      local: { get: async () => ({ ...local }), set: async (v) => { Object.assign(local, v); } },
      sync: { get: async () => settings }
    },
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
  const folder = path.join(ROOT, 'src/background');
  const context = vm.createContext({ chrome, console, importScripts: (...files) => files.forEach((f) => run(path.join(folder, f))) });
  const run = (file) => vm.runInContext(fs.readFileSync(file, 'utf8'), context);
  run(path.join(folder, 'background.js'));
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

test('feed: always, every topic page is on the same site, and none repeats at once', async () => {
  const b = background({ settings: { feedMix: 'always' } });
  for (let i = 0; i < 12; i++) await b.send({ type: 'feed-open', site: 'youtube', screen: SCREEN });
  const urls = b.calls.map(([kind, value]) => (kind === 'create' ? value.url : value));
  assert.strictEqual(urls.length, 12); // a topic is opened in the open window too
  assert.strictEqual(new Set(urls).size, 12);
  for (const url of urls) assert.match(url, /^https:\/\/www\.youtube\.com\/hashtag\/[a-z]+\/shorts$/);
});

test('feed: back to the own feed after a topic, and the own feed is not reloaded', async () => {
  const settings = { feedMix: 'always' };
  const b = background({ settings });
  await b.send({ type: 'feed-open', site: 'youtube', screen: SCREEN });
  settings.feedMix = 'never';
  await b.send({ type: 'feed-open', site: 'youtube', screen: SCREEN });
  assert.deepStrictEqual(b.calls.at(-1), ['navigate', 'https://www.youtube.com/shorts']);
  const { length } = b.calls;
  await b.send({ type: 'feed-open', site: 'youtube', screen: SCREEN });
  assert.strictEqual(b.calls.length, length);
});

test('addresses: hashtags, searches and odd characters', () => {
  assert.strictEqual(feed.topicUrl('youtube', 'jazz'), 'https://www.youtube.com/hashtag/jazz/shorts');
  assert.strictEqual(feed.topicUrl('youtube', 'street photography'), 'https://www.youtube.com/results?search_query=street%20photography');
  assert.strictEqual(feed.topicUrl('instagram', 'Street Photography'), 'https://www.instagram.com/explore/tags/streetphotography/');
  assert.strictEqual(feed.topicUrl('instagram', '../accounts?x=1'), 'https://www.instagram.com/explore/tags/accountsx1/');
  assert.strictEqual(feed.topicUrl('youtube', 'a&b=c#d'), 'https://www.youtube.com/results?search_query=a%26b%3Dc%23d');
  assert.strictEqual(feed.topicUrl('instagram', 'café'), 'https://www.instagram.com/explore/tags/caf%C3%A9/');
  for (const { tags } of topics) for (const tag of tags) assert.match(tag, /^[a-z]+$/);
  assert.deepStrictEqual(feed.ownTopics(' #jazz, street  photography ,, jazz, !! ').map((t) => t.name), ['jazz', 'street photography']);
});

test('topics: how often, which ones, and all in turn', () => {
  let recent = [];
  const pick = (options, random) => {
    const picked = feed.pickTopic({ mix: 'always', topics: null, own: '', recent, ...options }, random);
    if (picked) recent = [...recent.filter((t) => t !== picked.tag), picked.tag];
    return picked;
  };
  assert.strictEqual(pick({ mix: 'never' }), null);
  assert.strictEqual(pick({ mix: undefined }), null);
  assert.strictEqual(pick({ mix: 'sometimes' }, () => 0.9), null);
  assert.ok(pick({ mix: 'sometimes' }, () => 0.1));
  const many = Array.from({ length: 3000 }, () => pick({ mix: 'sometimes' })).filter(Boolean).length;
  assert.ok(many > 850 && many < 1150, String(many));
  recent = [];
  const round = Array.from({ length: topics.length }, () => pick({}).topic);
  assert.strictEqual(new Set(round).size, topics.length);
  // Left out means never opened.
  const some = new Set(Array.from({ length: 200 }, () => pick({ topics: ['maths', 'music'], own: 'jazz bass' }).topic));
  assert.deepStrictEqual([...some].sort(), ['maths', 'music', 'own:jazz bass']);
  assert.strictEqual(pick({ topics: [] }), null);
});
