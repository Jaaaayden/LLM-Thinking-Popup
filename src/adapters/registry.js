// A site adapter says how to read one chat site:
//   { id, name, host, chat, busy, ask, reply, send }
// chat is a pattern whose first group is the chat's id in the address. The rest
// are lists of { selector, seen }; `seen` is the date somebody saw it match on
// the live site, or null for unverified.
//   busy   the AI is writing: true when ANY of these is shown
//   ask    a card or prompt that waits for the user, shown in the page itself
//   reply  the AI's messages; the text of the last one is read in the page only,
//          when it is finished, to see whether it is a question
//   send   the send button, to notice a prompt that no busy selector reacts to
// Each site has its own file here. Nothing else needs to change with a selector.
(function (BT) {
  BT.adapters = [];

  BT.adapterFor = (host) => BT.adapters.find((a) => a.host === host) || null;
  BT.chatId = (adapter, pathname) => adapter.chat.exec(pathname)?.[1] || null;

  // Sites keep hidden copies of buttons and of other chats in the page.
  const isShown = (el) => (el.checkVisibility ? el.checkVisibility({ visibilityProperty: true }) : !el.closest('[hidden]'));

  // Every shown element of one selector. A broken selector gives null.
  function shown({ selector }, doc) {
    try { return [...doc.querySelectorAll(selector)].filter(isShown); } catch { return null; }
  }

  // How many elements each selector matches, for "Check this site".
  const check = (list, doc) => list.map((entry) => ({ ...entry, count: shown(entry, doc)?.length ?? null }));

  const anyShown = (list, doc) => list.some((entry) => shown(entry, doc)?.length);
  const isBusy = (adapter, doc) => anyShown(adapter.busy, doc);
  const isAsking = (adapter, doc) => anyShown(adapter.ask, doc);

  function lastReply(adapter, doc) {
    for (const entry of adapter.reply) {
      const found = shown(entry, doc);
      if (found?.length) return found.at(-1);
    }
    return null;
  }

  // The attributes a MutationObserver must watch, read from the selectors.
  function watchedAttributes(adapter) {
    const names = new Set(['class', 'hidden']);
    for (const { selector } of [...adapter.busy, ...adapter.ask]) {
      for (const [, name] of selector.matchAll(/\[\s*([\w-]+)/g)) names.add(name);
    }
    return [...names];
  }

  Object.assign(BT, { checkSelectors: check, isBusy, isAsking, lastReply, watchedAttributes });
})(globalThis.BrainTease = globalThis.BrainTease || {});
