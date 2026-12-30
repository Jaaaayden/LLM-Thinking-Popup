// What became of the card of a chat, kept for a while so that a reloaded page
// can go on from there. Under `visit:` and the chat:
//   { open } or { closed }, with { begun, unit, at }
//   open    it was up when the page went away
//   closed  closed by hand: only a small button offers it again
// One key per chat and no reading first: the page may be gone a moment later,
// and another tab may be saving too. card.js drops them with the oldest places.
(function (BT) {
  const OLD_MS = 30 * 6e4; // by then it is no longer the same sitting
  const keyOf = (chat) => `visit:${chat}`;

  // visit: null forgets it
  function save(chat, visit) {
    const { local } = globalThis.chrome?.storage || {};
    try {
      const done = visit ? local.set({ [keyOf(chat)]: { ...visit, at: Date.now() } }) : local.remove([keyOf(chat)]);
      return done.catch(() => {});
    } catch { return Promise.resolve(); } // the extension was reloaded
  }
  // evenOld: while the AI still waits for an answer, it is the same sitting for as long as that takes
  async function load(chat, { evenOld = false } = {}) {
    const visit = (await chrome.storage.local.get([keyOf(chat)]))[keyOf(chat)];
    return visit && (evenOld || Date.now() - visit.at < OLD_MS) ? visit : null;
  }

  BT.visits = { keyOf, OLD_MS, save, load };
})(globalThis.BrainTease = globalThis.BrainTease || {});
