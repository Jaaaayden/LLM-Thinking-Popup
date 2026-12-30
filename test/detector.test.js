// The same chat or another one? Replays what the sites did on 2026-12-28: the
// address, the Stop button and the last reply, in ms after Enter.
const { test } = require('node:test');
const assert = require('node:assert');
const BT = require('./helpers/load')('src/content/guess.js', 'src/content/wait-tracker.js', 'src/content/detector.js');

const LONG = 'Tides are the regular rise and fall of the sea, caused mainly by the pull of the Moon.';
const OTHER = 'Photosynthesis turns light, water and carbon dioxide into sugar and oxygen.';

// steps: [at, { chat, busy, reply, click }], each holds until the next one.
function replay(steps, first = {}) {
  let now = 1e12;
  const real = Date.now;
  Date.now = () => now;
  let page = { chat: null, busy: false, reply: null, ...first };
  let node = page.reply === null ? null : { textContent: page.reply };
  global.location = { pathname: '/' };
  global.document = { hidden: false, body: { textContent: '' }, querySelector: () => null };
  Object.assign(BT, {
    chatId: () => page.chat, isBusy: () => page.busy, isAsking: () => false, lastReply: () => node, replyText: (r) => r.textContent, isQuestion: () => false
  });
  const heard = [];
  try {
    const detector = new BT.Detector({ id: 'x', host: 'x' }, {
      delayMs: () => 0, onStart: () => heard.push('start'), onStage() {}, onChat: ({ to, renamed }) => heard.push(`${renamed ? 'renamed' : 'left for'} ${to}`)
    });
    detector.look();
    if (!first.noPrompt) detector.trySend({ value: 'How do tides work?' });
    const end = steps.at(-1)[0] + 4000;
    for (let at = 0; at <= end; at += 100) {
      for (const [when, change] of steps) {
        if (when <= at || when > at + 100) continue;
        if (change.click) detector.clicked = change.click;
        if (change.back) detector.travelled = true;
        if ('reply' in change) node = change.reply === null ? null : change.reply.startsWith('+') ? Object.assign(node, { textContent: change.reply.slice(1) }) : { textContent: change.reply };
        page = { ...page, ...change };
      }
      now += 100;
      detector.look();
    }
    clearTimeout(detector.tracker.timer);
  } finally { Date.now = real; }
  return heard.filter((h) => h !== 'start');
}

const SITES = {
  ChatGPT: [[296, { busy: true }], [664, { chat: 'local-chat-1' }], [2407, { chat: '6b32' }], [2829, { reply: 'ChatGPT said:ChatGPT' }], [2910, { reply: `+ChatGPT said:ChatGPT${LONG}` }], [9000, { busy: false }]],
  Gemini: [[145, { busy: true }], [5622, { chat: '09cd', reply: '' }], [17964, { reply: `+${LONG}` }], [20261, { busy: false }]],
  Grok: [[711, { busy: true, chat: '487b' }], [7097, { reply: LONG }], [11107, { busy: false }]],
  Perplexity: [[926, { chat: 'a345' }], [1254, { busy: true }], [6026, { busy: false, reply: `Finished4s${LONG}` }]]
};
for (const [site, steps] of Object.entries(SITES)) {
  test(`${site}: a new chat that gets its address is the same chat`, () => {
    const heard = replay(steps);
    assert.ok(heard.length && heard.every((h) => h.startsWith('renamed')), heard.join());
    assert.strictEqual(heard.at(-1), `renamed ${steps.filter(([, s]) => s.chat).at(-1)[1].chat}`);
  });
}

test('two chats whose replies share only the hidden "Claude responded:" are two chats', () => {
  const heard = replay([[500, { chat: 'b', reply: `Claude responded: ${OTHER}` }]], { chat: 'a', reply: 'Claude responded: ', noPrompt: true });
  assert.deepStrictEqual(heard, ['left for b']);
});

test('a reply redrawn before its first words is the same reply', () => {
  const heard = replay([[100, { busy: true, reply: '' }], [200, { chat: 'a', reply: 'Tides' }], [300, { reply: `+${LONG}` }]]);
  assert.deepStrictEqual(heard, ['renamed a']);
});

test('leaving is leaving, however early', () => {
  const answering = [[300, { busy: true }], [700, { chat: 'a' }]];
  assert.deepStrictEqual(replay([...answering, [1500, { chat: null, busy: false }]]), ['renamed a', 'left for null']);
  assert.deepStrictEqual(replay([...answering, [1450, { click: 'b' }], [1800, { chat: 'b', busy: false, reply: OTHER }]]), ['renamed a', 'left for b']);
  assert.deepStrictEqual(replay([...answering, [3000, { reply: LONG }], [6000, { chat: 'b', busy: false, reply: OTHER }]]), ['renamed a', 'left for b']);
});

test('between two old chats, also when the page swaps the answers late', () => {
  const at = { chat: 'a', reply: LONG, noPrompt: true };
  assert.deepStrictEqual(replay([[500, { chat: 'b' }], [1100, { reply: OTHER }]], at), ['left for b']);
  assert.deepStrictEqual(replay([[500, { chat: 'b', reply: null }], [1500, { reply: OTHER }]], at), ['left for b']);
});

test('a second prompt, and then Back to another chat before it is answered', () => {
  const first = { chat: 'a', reply: OTHER };
  for (const begun of [[], [[900, { reply: '' }]], [[900, { reply: 'Sure' }]]]) {
    assert.deepStrictEqual(replay([[200, { busy: true }], ...begun, [3000, { chat: 'b', busy: false, reply: LONG }]], first), ['left for b']);
  }
});

test('the first prompt, and then Back before it is answered', () => {
  const steps = [[300, { busy: true }], [700, { chat: 'a' }], [1500, { chat: 'b', busy: false, back: true, reply: OTHER }]];
  assert.deepStrictEqual(replay(steps), ['renamed a', 'left for b']);
});
