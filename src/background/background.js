// The feed window: the real YouTube Shorts or Instagram Reels page in a small
// window of its own, where the browser is already signed in, or a topic page of
// the same site. This only opens, places and minimises that window. Nothing
// runs in it or reads it.
importScripts('../shared/settings.js', '../shared/topics.js', '../activities/feed/address.js');
const KEY = 'feedWindow'; // { id, site, topic }, forgotten when the browser closes
const RECENT_KEY = 'feedRecent'; // the tags opened, latest last

async function current() {
  const saved = (await chrome.storage.session.get([KEY]))[KEY];
  if (!saved) return null;
  try {
    return { ...saved, window: await chrome.windows.get(saved.id, { populate: true }) };
  } catch {
    return null; // the user closed it
  }
}

// -> { url, topic }, with topic null for the user's own feed
async function choose(site) {
  const settings = await BrainTease.settings.load();
  const recent = (await chrome.storage.local.get([RECENT_KEY]))[RECENT_KEY] || [];
  const pick = BrainTease.feed.pickTopic({
    mix: settings.feedMix, topics: settings.feedTopics, own: settings.feedOwnTopics, recent
  });
  if (!pick) return { url: BrainTease.feed.FEEDS[site], topic: null };
  await chrome.storage.local.set({ [RECENT_KEY]: [...recent.filter((tag) => tag !== pick.tag), pick.tag].slice(-200) });
  return { url: BrainTease.feed.topicUrl(site, pick.tag), topic: pick.topic };
}

async function openFeed({ site: wanted, screen }) {
  const site = BrainTease.feed.FEEDS[wanted] ? wanted : 'youtube';
  const { url, topic } = await choose(site);
  const open = await current();
  if (open) {
    // The own feed goes on where it was; a topic is another page each time.
    if (open.site !== site || topic || open.topic) await chrome.tabs.update(open.window.tabs[0].id, { url });
    if (open.window.state === 'minimized') await chrome.windows.update(open.id, { state: 'normal' });
    await chrome.storage.session.set({ [KEY]: { id: open.id, site, topic } });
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
  await chrome.storage.session.set({ [KEY]: { id: made.id, site, topic } });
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
