// The feed window: the real YouTube Shorts or Instagram Reels page in a small
// window of its own, where the browser is already signed in. This only opens,
// places and minimises that window. Nothing runs in it or reads it.
const FEEDS = {
  youtube: 'https://www.youtube.com/shorts',
  instagram: 'https://www.instagram.com/reels/'
};
const KEY = 'feedWindow'; // { id, site }, forgotten when the browser closes

async function current() {
  const saved = (await chrome.storage.session.get([KEY]))[KEY];
  if (!saved) return null;
  try {
    return { ...saved, window: await chrome.windows.get(saved.id, { populate: true }) };
  } catch {
    return null; // the user closed it
  }
}

async function openFeed({ site, screen }) {
  const url = FEEDS[site] || FEEDS.youtube;
  const open = await current();
  if (open) {
    if (open.site !== site) await chrome.tabs.update(open.window.tabs[0].id, { url });
    if (open.window.state === 'minimized') await chrome.windows.update(open.id, { state: 'normal' });
    await chrome.storage.session.set({ [KEY]: { id: open.id, site } });
    return;
  }
  const size = { width: Math.min(420, screen.width), height: Math.min(780, screen.height - 32) };
  const corner = {
    left: Math.round(screen.left + screen.width - size.width - 16),
    top: Math.round(screen.top + screen.height - size.height - 16)
  };
  const base = { url, type: 'popup', focused: false, ...size };
  // Chrome refuses a place it thinks is off screen; its own choice will do then.
  const made = await chrome.windows.create({ ...base, ...corner }).catch(() => chrome.windows.create(base));
  await chrome.storage.session.set({ [KEY]: { id: made.id, site } });
}

async function feedReady({ then }, chatWindow) {
  const open = await current();
  if (!open) return;
  if (then === 'minimize') await chrome.windows.update(open.id, { state: 'minimized' });
  else if (chatWindow) await chrome.windows.update(chatWindow, { drawAttention: true });
}

// One at a time, so that two tabs starting together share one window.
let queue = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender) => {
  const job = {
    'feed-open': () => openFeed(message),
    'feed-ready': () => feedReady(message, sender.tab?.windowId)
  }[message.type];
  if (job) queue = queue.then(job).catch((error) => console.warn('[BrainTease] feed window:', error.message));
});
