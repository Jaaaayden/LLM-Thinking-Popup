// A site adapter says how to read one chat site:
//   { id, name, host, chat, busy, ask, reply, send }
// chat is a pattern whose first group is the chat's id in the address. The rest
// are lists of { selector, seen }, or { selector: 'a description', find } with a
// function that returns the elements; `seen` is the date somebody saw it match on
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
  function shown({ selector, find }, doc) {
    try { return [...(find ? find(doc) : doc.querySelectorAll(selector))].filter(isShown); } catch { return null; }
  }

  // Choices marked A, B, ... as a card shows them: a letter of its own at the start
  // of each, close together. For a card whose own names are not known.
  const CHOICE = 'button, [role="button"], [role="option"], [role="radio"], label';
  function lettered(doc) {
    const starts = (el, letter) => {
      if (el.textContent.trimStart()[0] !== letter || el.disabled || el.ariaDisabled === 'true') return false;
      const walk = doc.createTreeWalker(el, 4); // text only
      let node = walk.nextNode();
      while (node && !node.nodeValue.trim()) node = walk.nextNode();
      return !!node && node.nodeValue.trim() === letter && el.textContent.trim().length > 1;
    };
    const all = [...doc.querySelectorAll(CHOICE)];
    const second = all.filter((el) => starts(el, 'B'));
    if (!second.length) return [];
    return all.filter((el) => {
      if (!starts(el, 'A')) return false;
      let near = el;
      for (let i = 0; i < 4 && near.parentElement && near.parentElement !== doc.body; i++) near = near.parentElement;
      return second.some((b) => near.contains(b));
    });
  }

  // The same card by its look, whatever it is made of: A over B, each in a small square
  // box of its own, one under the other. A letter in running text has no such box.
  function badges(doc) {
    const boxes = (letter) => {
      const hits = doc.evaluate(`//body//text()[normalize-space()='${letter}' or normalize-space()='${letter.toLowerCase()}']`, doc, null, 7, null);
      const out = [];
      for (let i = 0; i < hits.snapshotLength; i++) {
        let el = hits.snapshotItem(i).parentElement;
        if (el.closest('nav, aside, pre, table, [contenteditable="true"]')) continue;
        for (let up = 0; el && up < 3 && el.textContent.trim().length === 1; up++, el = el.parentElement) {
          const r = el.getBoundingClientRect();
          if (r.width >= 18 && r.width <= 64 && r.height >= 18 && r.height <= 64 && r.width / r.height > 0.7 && r.width / r.height < 1.4) { out.push({ el, r }); break; }
        }
      }
      return out;
    };
    const second = boxes('B'); // most pages have none, and that is all it costs
    if (!second.length) return [];
    return boxes('A').filter(({ r: a }) => second.some(({ r: b }) => Math.abs(a.left - b.left) < 4 && b.top - a.top >= 24 && b.top - a.top < 160)).map(({ el }) => el);
  }

  // How what is on screen is built, to fix an adapter from: tags, roles, names and sizes.
  // Never a word of the chat: a text is only its length, but for a letter of its own.
  function outline(doc) {
    const lines = [];
    const visit = (el, depth) => {
      if (lines.length >= 500 || /^(script|style|svg|nav|aside|braintease-.*|rabbit-hole.*)$/i.test(el.localName) || el.id.startsWith('braintease')) return;
      const r = el.getBoundingClientRect();
      if (!isShown(el) || r.bottom < 0 || r.top > doc.defaultView.innerHeight) return;
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue.trim()).filter(Boolean).join(' ');
      const named = ['role', 'data-testid', 'type', 'aria-checked', 'aria-disabled'].filter((name) => el.hasAttribute(name)).map((name) => `[${name}=${el.getAttribute(name).slice(0, 40)}]`);
      const data = el.getAttributeNames().filter((name) => name.startsWith('data-') && name !== 'data-testid').map((name) => `[${name}]`);
      if (named.length || data.length || own || !el.children.length) {
        lines.push(`${' '.repeat(Math.min(depth, 30))}${el.localName}${[...named, ...data].join('')} ${Math.round(r.width)}x${Math.round(r.height)}${own ? ` "${own.length === 1 ? own : `${own.length} letters`}"` : ''}`);
      }
      for (const child of el.children) visit(child, depth + 1);
    };
    visit(doc.body, 0); // the card may be outside <main>, by the message box
    return lines.join('\n');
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

  Object.assign(BT, { lettered, badges, outline, checkSelectors: check, isBusy, isAsking, lastReply, watchedAttributes });
})(globalThis.BrainTease = globalThis.BrainTease || {});
