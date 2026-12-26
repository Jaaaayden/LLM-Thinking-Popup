// A site adapter says how to tell that a chat is writing a reply:
//   { id, name, host, busy: [{ selector, seen }], send: [{ selector, seen }] }
// The page is busy when ANY busy selector matches. `seen` is the date somebody
// saw the selector match on the live site, or null for unverified.
// Each site has its own file here. Nothing else needs to change with a selector.
(function (BT) {
  BT.adapters = [];

  BT.adapterFor = (host) => BT.adapters.find((a) => a.host === host) || null;

  // How many elements each selector matches. A broken selector counts as null.
  function check(list, doc) {
    return list.map(({ selector, seen }) => {
      let count = null;
      try { count = doc.querySelectorAll(selector).length; } catch { /* not valid CSS */ }
      return { selector, seen, count };
    });
  }

  function isBusy(adapter, doc) {
    return adapter.busy.some(({ selector }) => {
      try { return !!doc.querySelector(selector); } catch { return false; }
    });
  }

  // The attributes a MutationObserver must watch, read from the selectors.
  function watchedAttributes(adapter) {
    const names = new Set(['class']);
    for (const { selector } of adapter.busy) {
      for (const [, name] of selector.matchAll(/\[\s*([\w-]+)/g)) names.add(name);
    }
    return [...names];
  }

  Object.assign(BT, { checkSelectors: check, isBusy, watchedAttributes });
})(globalThis.BrainTease = globalThis.BrainTease || {});
