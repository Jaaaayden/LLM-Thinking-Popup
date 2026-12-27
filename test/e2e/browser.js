// Starts Chromium with the unpacked extension. No request leaves the machine:
// chat hosts get the mock page, Lichess a saved reply, everything else fails.
// Routing alone is not enough for that. It misses the first load of a window
// the extension opens, so the browser also cannot resolve any host name.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { chromium } = require('playwright-core');

const EXT = process.env.BT_ROOT || path.join(__dirname, '..', '..');
const SITES = fs.readFileSync(path.join(__dirname, '..', 'sites.js'), 'utf8');
const CHAT = fs.readFileSync(path.join(__dirname, 'chat.html'), 'utf8').replace('/*SITES*/', () => SITES);
const DAILY = { game: { pgn: '' }, puzzle: { id: 'daily', rating: 1400, fen: '6k1/5ppp/8/8/8/8/5PPP/RR4K1 w - - 0 1', solution: ['a1a8'] } };

// Speaks YouTube's player messages, as its iframe script documents them. The
// test ends a video with video.end().
const PLAYER = `<body style="background:#345;color:#fff;font:20px system-ui;display:grid;place-items:center;height:100vh;margin:0">Mock video
  <script>
    const say = (event, info) => parent.postMessage(JSON.stringify({ event, info, id: 1 }), '*');
    window.video = { state: 1, end: () => video.set(0), set(s) { video.state = s; say('onStateChange', s); } };
    addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.event === 'listening') say('initialDelivery', { playerState: 1 });
      if (m.func === 'pauseVideo') video.set(2);
      if (m.func === 'playVideo') video.set(1);
    });
  </script></body>`;

// Chrome names an unpacked extension after a hash of its path.
function extensionId(dir) {
  const full = fs.realpathSync.native(dir);
  const bytes = Buffer.from(full, process.platform === 'win32' ? 'utf16le' : 'utf8');
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 32);
  return [...hash].map((c) => 'abcdefghijklmnop'[parseInt(c, 16)]).join('');
}

async function start({ lichess = DAILY, colorScheme = 'light', csp, reducedMotion } = {}) {
  const context = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'braintease-')), {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 800 },
    colorScheme,
    ...(reducedMotion && { reducedMotion }),
    args: ['--host-resolver-rules=MAP * ~NOTFOUND', '--disable-component-update', '--disable-background-networking',
      `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`]
  });
  const requests = [];
  const state = { lichess };
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === 'chrome-extension:') return route.continue();
    requests.push({ url: url.href, headers: route.request().headers() });
    if (['chatgpt.com', 'gemini.google.com', 'claude.ai', 'grok.com', 'www.perplexity.ai'].includes(url.hostname)) {
      return route.fulfill({
        contentType: 'text/html; charset=utf-8', body: CHAT, headers: csp ? { 'content-security-policy': csp } : {}
      });
    }
    if (url.hostname === 'lichess.org' && state.lichess) {
      return route.fulfill({ json: state.lichess, headers: { 'access-control-allow-origin': '*' } });
    }
    if (url.hostname === 'www.youtube.com') return route.fulfill({ contentType: 'text/html', body: PLAYER });
    return route.abort();
  });

  async function openChat(url = 'https://chatgpt.com/') {
    const page = await context.newPage();
    page.warnings = [];
    page.on('console', (m) => page.warnings.push(m.text()));
    page.on('pageerror', (e) => page.warnings.push(`error: ${e.message}`));
    await page.goto(url);
    await page.waitForTimeout(300); // the content script reads its settings
    return page;
  }

  // Types a prompt and presses Enter, as a user does.
  async function send(page, text = 'Explain how photosynthesis works, step by step.') {
    await page.locator('.box').fill(text);
    await page.locator('.box').press('Enter');
  }
  const header = async (page) => {
    const at = page.locator('#braintease-card');
    if (!await at.count()) return 'no card';
    return at.evaluate((host) => ['.title', '.note'].map((s) => host.shadowRoot.querySelector(s).textContent).join('|'));
  };
  // Waits until the header reads like this, e.g. 'Answer ready|Closing'.
  async function says(page, text, timeout = 5000) {
    const until = Date.now() + timeout;
    const seen = [];
    for (;;) {
      // A crashed page must not look like a closed card.
      const now = await header(page).catch((e) => `(${e.message.split('\n')[0]})`);
      if (now === text) return;
      if (seen.at(-1) !== now) seen.push(now);
      if (Date.now() > until) throw new Error(`The card never said "${text}", but: ${seen.join(' > ')}`);
      await page.waitForTimeout(50);
    }
  }
  const closed = (page, timeout = 5000) => page.locator('#braintease-card').waitFor({ state: 'detached', timeout });

  // The card's iframe, once it is there and has mounted an activity.
  async function card(page) {
    await page.locator('#braintease-card.open').waitFor();
    const find = () => page.frames().find((f) => f.url().includes('/src/card/card.html'));
    while (!find()) await page.waitForTimeout(20);
    const frame = find();
    await frame.locator('#root > *').first().waitFor({ state: 'attached' });
    // A click while the card is still flying in can miss it.
    await page.waitForFunction(() => !document.getElementById('braintease-card')?.getAnimations().length);
    return frame;
  }

  // Plays a move by clicking its two squares.
  const click = (frame, ...squares) => squares.reduce(
    (done, square) => done.then(() => frame.locator(`[data-square=${square}]`).click()), Promise.resolve());

  // Runs code in an extension page, to read or change storage.
  let panel;
  async function inExtension(fn, arg) {
    if (!panel) {
      panel = await context.newPage();
      await panel.goto(`chrome-extension://${extensionId(EXT)}/popup/popup.html`);
    }
    return panel.evaluate(fn, arg);
  }
  const settings = (values) => inExtension((v) => chrome.storage.sync.set(v), values);
  const stored = (key) => inExtension(async (k) => (await chrome.storage.local.get([k]))[k], key);
  const store = (values) => inExtension((v) => chrome.storage.local.set(v), values);

  return { context, requests, state, openChat, send, says, closed, card, click, inExtension, settings, stored, store, close: () => context.close() };
}

module.exports = { start, DAILY };
