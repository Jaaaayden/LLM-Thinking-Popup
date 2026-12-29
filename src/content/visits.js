// What became of the card of each chat, kept for a while so that a reloaded page
// can go on from there:
//   { [chat]: { open } or { closed }, with { begun, unit, at } }
//   open    it was up when the page went away
//   closed  closed by hand: only a small button offers it again
(function (BT) {
  const KEY = 'visits';
  const MOST = 40;
  const OLD_MS = 30 * 6e4; // by then it is no longer the same sitting

  // Pure: the list with this one in it, or without it when `visit` is null.
  function put(visits, chat, visit, now) {
    const rest = Object.entries(visits).filter(([name, { at }]) => name !== chat && now - at < OLD_MS);
    if (visit) rest.push([chat, { ...visit, at: now }]);
    return Object.fromEntries(rest.slice(-MOST));
  }

  const read = async () => (await chrome.storage.local.get([KEY]))[KEY] || {};
  let queue = Promise.resolve();
  function save(chat, visit) {
    queue = queue.then(async () => chrome.storage.local.set({ [KEY]: put(await read(), chat, visit, Date.now()) }))
      .catch(() => {}); // the extension was reloaded
    return queue;
  }
  async function load(chat) {
    const visit = (await read())[chat];
    return visit && Date.now() - visit.at < OLD_MS ? visit : null;
  }

  BT.visits = { KEY, OLD_MS, put, save, load };
})(globalThis.BrainTease = globalThis.BrainTease || {});
