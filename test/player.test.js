const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');
const load = require('./helpers/load');

let window;
let frame;
let sent;
let states;
let player;
beforeEach(() => {
  ({ window } = new JSDOM('<iframe></iframe>', { url: 'https://chatgpt.com/' }));
  globalThis.addEventListener = window.addEventListener.bind(window);
  globalThis.removeEventListener = window.removeEventListener.bind(window);
  mock.timers.enable({ apis: ['setInterval'] });
  sent = [];
  states = [];
  frame = Object.assign(new window.EventTarget(), { src: '', contentWindow: { postMessage: (data, to) => sent.push([JSON.parse(data), to]) } });
  const { Player } = load('src/content/player.js');
  player = new Player(frame, (state) => states.push(state));
  player.load('https://www.youtube.com/embed/aaaaaaaaaaa');
  frame.dispatchEvent(new window.Event('load'));
});
afterEach(() => { mock.timers.reset(); player.destroy(); });

const from = (message, { origin = 'https://www.youtube.com', source = frame.contentWindow } = {}) => {
  const event = new window.Event('message');
  window.dispatchEvent(Object.assign(event, { origin, source, data: typeof message === 'string' ? message : JSON.stringify(message) }));
};

test('player: asks until it answers, then asks for changes and errors', () => {
  mock.timers.tick(600);
  assert.deepStrictEqual(sent.map(([m]) => m.event), ['listening', 'listening', 'listening']);
  assert.ok(sent.every(([m, to]) => m.id === 'braintease' && m.channel === 'widget' && to === 'https://www.youtube.com'));
  from({ event: 'initialDelivery', info: { playerState: -1 } });
  assert.deepStrictEqual(sent.slice(3).map(([m]) => m.args[0]), ['onStateChange', 'onError']);
  mock.timers.tick(5000);
  assert.strictEqual(sent.length, 5);
});

test('player: gives up on a frame that never answers', () => {
  mock.timers.tick(60000);
  assert.strictEqual(sent.length, 80);
  assert.deepStrictEqual(states, []);
});

test('player: tells each state once, from either kind of message', () => {
  from({ event: 'onStateChange', info: 3 });
  from({ event: 'onStateChange', info: 1 });
  from({ event: 'infoDelivery', info: { playerState: 1, currentTime: 2 } });
  from({ event: 'infoDelivery', info: { currentTime: 3 } });
  from({ event: 'infoDelivery', info: { playerState: 2 } });
  from({ event: 'onStateChange', info: 0 });
  from({ event: 'infoDelivery', info: null });
  assert.deepStrictEqual(states, ['playing', 'paused', 'ended']);
});

test('player: a removed or blocked video is dead, other errors are not about the video', () => {
  for (const [code, state] of [[100, 'dead'], [101, 'dead'], [150, 'dead'], [153, 'failed'], [5, 'failed']]) {
    player.load('https://www.youtube.com/embed/aaaaaaaaaaa');
    from({ event: 'onError', info: code });
    assert.strictEqual(states.at(-1), state, String(code));
  }
});

test('player: ignores the page, other frames, broken data and a stopped player', () => {
  const ended = { event: 'onStateChange', info: 0 };
  from(ended, { origin: 'https://chatgpt.com' });
  from(ended, { source: {} });
  for (const data of ['no json', 'null', '7', '{}']) from(data);
  player.load(null);
  assert.strictEqual(frame.src, 'about:blank');
  from(ended);
  assert.deepStrictEqual(states, []);
});
