// Decks and the schedule, on this computer only (chrome.storage.local):
//   decks         [{ id, name, on, text }]           a note: its cards are read from the text
//                 [{ id, name, on, count, source }]  a list of cards, stored apart so that
//   deck:<id>     [{ key, front, back, topic }]      listing decks stays quick
//   cardSchedule  { [card key]: { box, due } }       shared by every deck
// Decks made before 1.3 are notes without `on`, which means on.
(function (BT) {
  const DECKS = 'decks';
  const SCHEDULE = 'cardSchedule';
  const QUOTA = 10 * 1024 * 1024; // chrome.storage.local without more permissions
  const ROOM = 256 * 1024; // left free for the schedule and the other activities

  const read = async (key, empty) => (await chrome.storage.local.get([key]))[key] || empty;
  const cardsKey = (id) => `deck:${id}`;
  const isNote = (deck) => typeof deck.text === 'string';

  // One change at a time, in every tab, so that none is lost.
  let queue = Promise.resolve();
  const locked = (job) => {
    if (globalThis.navigator?.locks) return navigator.locks.request('braintease-decks', job);
    const done = queue.then(job);
    queue = done.catch(() => {});
    return done;
  };

  async function write(values) {
    const size = new TextEncoder().encode(JSON.stringify(values)).length;
    const before = await chrome.storage.local.getBytesInUse(Object.keys(values));
    const used = await chrome.storage.local.getBytesInUse(null);
    if (size > before && used - before + size > QUOTA - ROOM) {
      throw new Error('Not enough room: decks may use 10 MB in total. Import fewer cards or delete a deck.');
    }
    await chrome.storage.local.set(values);
  }

  // What makes two questions the same: not case, spacing, bold or end marks.
  const plain = (text) => text.toLowerCase().replace(/\*\*|`/g, '').replace(/\s+/g, ' ').replace(/[\s.?!:;,]+$/, '').trim();

  function hash(text) {
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = (h * 33 ^ text.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  // The name a card is scheduled under. A note has the same rule, so a card
  // keeps its schedule when its note becomes a list.
  function newKey(card, taken) {
    let key = card.front.toLowerCase();
    if (key.length > 120) key = `${key.slice(0, 100)}#${hash(key)}`;
    if (!taken.has(key)) return key;
    // The same question with another answer is another card.
    const other = `${key}#${hash(card.back)}`;
    for (let n = 1; ; n++) if (!taken.has(n > 1 ? `${other}-${n}` : other)) return n > 1 ? `${other}-${n}` : other;
  }

  const cardsOf = async (deck) => (isNote(deck) ? BT.parseNotes(deck.text) : read(cardsKey(deck.id), []));

  // [{ deck, cards }] for all decks, in one read.
  async function contents(decks) {
    const lists = decks.filter((d) => !isNote(d)).map((d) => cardsKey(d.id));
    const stored = lists.length ? await chrome.storage.local.get(lists) : {};
    return decks.map((deck) => ({ deck, cards: isNote(deck) ? BT.parseNotes(deck.text) : stored[cardsKey(deck.id)] || [] }));
  }

  // Marks each draft against the cards that exist: `match` is
  //   'same'    this question and answer are already in `where`
  //   'update'  `into` has the question once, with another answer
  //   'other'   another deck has the question with another answer
  //   'repeat'  it came earlier in the same import
  function compare(drafts, all, into) {
    const byFront = new Map();
    for (const { deck, cards } of all) {
      for (const card of cards) {
        const front = plain(card.front);
        if (!byFront.has(front)) byFront.set(front, []);
        byFront.get(front).push({ deck, card, back: plain(card.back) });
      }
    }
    const seen = new Set();
    const exact = new Set();
    for (const d of drafts) {
      for (const f of byFront.get(plain(d.front)) || []) if (f.back === plain(d.back)) exact.add(f.card);
    }
    return drafts.map((d) => {
      const front = plain(d.front);
      const back = plain(d.back);
      const id = `${front}\n${back}`;
      if (seen.has(id)) return { match: 'repeat' };
      seen.add(id);
      const found = byFront.get(front) || [];
      const same = found.find((f) => f.back === back);
      if (same) return { match: 'same', where: same.deck, key: same.card.key };
      const here = found.filter((f) => f.deck.id === into?.id);
      if (into && !isNote(into) && here.length === 1 && !exact.has(here[0].card)) return { match: 'update', where: into, key: here[0].card.key };
      return found.length ? { match: 'other', where: found[0].deck } : {};
    });
  }

  // Adds drafts to a deck, which is an existing one ({ id }) or a new one
  // ({ name, source }). Returns { id, added, updated } and what undo needs.
  const add = (target, drafts) => locked(async () => {
    const decks = await read(DECKS, []);
    const all = await contents(decks);
    const existing = target.id && all.find((a) => a.deck.id === target.id);
    const taken = new Set(all.flatMap((a) => a.cards.map((c) => c.key)));
    const matches = compare(drafts, all, existing?.deck);
    let cards = existing ? existing.cards.map((c) => ({ ...c })) : [];
    const own = new Map(cards.map((c) => [c.key, c]));
    let added = 0;
    let updated = 0;
    drafts.forEach(({ front, back, topic }, i) => {
      const { match, key } = matches[i];
      if (match === 'repeat' || (match === 'same' && own.has(key))) return;
      if (match === 'update') { own.get(key).back = back; updated++; return; }
      const card = { key: match === 'same' ? key : newKey({ front, back }, taken), front, back, ...(topic ? { topic } : {}) };
      taken.add(card.key);
      own.set(card.key, card);
      cards.push(card);
      added++;
    });
    const deck = existing ? { ...existing.deck } : { id: crypto.randomUUID(), name: target.name || 'Untitled', on: true, source: target.source };
    delete deck.text; // a note that takes imported cards becomes a list
    deck.count = cards.length;
    const undo = snapshot(decks, all, deck.id);
    await write({ [DECKS]: existing ? decks.map((d) => (d.id === deck.id ? deck : d)) : [...decks, deck], [cardsKey(deck.id)]: cards });
    return { id: deck.id, added, updated, undo };
  });

  // What one or more decks were before a change.
  function snapshot(decks, all, ...ids) {
    return ids.map((id) => {
      const index = decks.findIndex((d) => d.id === id);
      const deck = decks[index] || null;
      return { id, index, deck, cards: deck && !isNote(deck) ? all.find((a) => a.deck.id === id).cards : null };
    });
  }

  const undo = (before, schedule = {}) => locked(async () => {
    let decks = await read(DECKS, []);
    const values = {};
    const gone = [];
    for (const { id, index, deck, cards } of before) {
      const at = decks.findIndex((d) => d.id === id);
      if (!deck) decks = decks.filter((d) => d.id !== id);
      else if (at < 0) decks = [...decks.slice(0, index), deck, ...decks.slice(index)];
      else decks = decks.map((d) => (d.id === id ? deck : d));
      if (cards) values[cardsKey(id)] = cards; else gone.push(cardsKey(id));
    }
    if (Object.keys(schedule).length) values[SCHEDULE] = { ...schedule, ...(await read(SCHEDULE, {})) };
    await write({ ...values, [DECKS]: decks });
    if (gone.length) await chrome.storage.local.remove(gone);
  });

  // Deleting a deck forgets the schedule of the cards no other deck has.
  const remove = (id) => locked(async () => {
    const decks = await read(DECKS, []);
    const all = await contents(decks);
    const kept = new Set(all.filter((a) => a.deck.id !== id).flatMap((a) => a.cards.map((c) => c.key)));
    const schedule = await read(SCHEDULE, {});
    const forgotten = {};
    for (const { key } of all.find((a) => a.deck.id === id)?.cards || []) {
      if (schedule[key] && !kept.has(key)) { forgotten[key] = schedule[key]; delete schedule[key]; }
    }
    const before = snapshot(decks, all, id);
    await chrome.storage.local.set({ [DECKS]: decks.filter((d) => d.id !== id), [SCHEDULE]: schedule });
    await chrome.storage.local.remove([cardsKey(id)]);
    return { before, forgotten };
  });

  // Puts every card of one deck into another. Keys stay, so schedules do too.
  const merge = (fromId, intoId) => locked(async () => {
    const decks = await read(DECKS, []);
    const all = await contents(decks);
    const from = all.find((a) => a.deck.id === fromId);
    const into = all.find((a) => a.deck.id === intoId);
    const before = snapshot(decks, all, fromId, intoId);
    const keys = new Set(into.cards.map((c) => c.key));
    const same = new Set(into.cards.map((c) => `${plain(c.front)}\n${plain(c.back)}`));
    const extra = from.cards.filter((c) => !keys.has(c.key) && !same.has(`${plain(c.front)}\n${plain(c.back)}`));
    const cards = [...into.cards, ...extra].map(({ key, front, back, topic }) => ({ key, front, back, ...(topic ? { topic } : {}) }));
    const deck = { ...into.deck, count: cards.length };
    delete deck.text;
    await write({ [DECKS]: decks.filter((d) => d.id !== fromId).map((d) => (d.id === intoId ? deck : d)), [cardsKey(intoId)]: cards });
    await chrome.storage.local.remove([cardsKey(fromId)]);
    return { before, left: from.cards.length - extra.length };
  });

  // Changes one deck's own settings: name, on, or a note's text.
  const change = (id, values) => locked(async () => {
    const decks = await read(DECKS, []);
    const next = decks.some((d) => d.id === id) ? decks.map((d) => (d.id === id ? { ...d, ...values } : d)) : [...decks, { id, name: '', ...values }];
    await write({ [DECKS]: next });
  });

  const setCards = (id, cards) => locked(async () => {
    const decks = await read(DECKS, []);
    if (!decks.some((d) => d.id === id)) return; // deleted in another tab
    await write({ [DECKS]: decks.map((d) => (d.id === id ? { ...d, count: cards.length } : d)), [cardsKey(id)]: cards });
  });

  // Tab-separated text that Anki, and this extension, read back exactly.
  function exportText(deck, cards) {
    if (isNote(deck)) return deck.text;
    const cell = (text) => (/["\n\t]|^#/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
    return `#separator:tab\n#html:false\n${cards.map((c) => `${cell(c.front)}\t${cell(c.back)}`).join('\n')}\n`;
  }

  BT.decks = {
    KEY: DECKS,
    QUOTA,
    isNote,
    cardsKey,
    all: () => read(DECKS, []),
    contents,
    cardsOf,
    compare,
    add,
    undo,
    remove,
    merge,
    change,
    setCards,
    newKey,
    exportText,
    used: () => chrome.storage.local.getBytesInUse(null),
    // Every card to review: decks that are on, each key once.
    async cards() {
      const seen = new Set();
      const out = [];
      for (const { deck, cards } of await contents((await read(DECKS, [])).filter((d) => d.on !== false))) {
        for (const card of cards) {
          if (seen.has(card.key)) continue;
          seen.add(card.key);
          out.push({ ...card, deck: deck.name });
        }
      }
      return out;
    },
    schedule: () => read(SCHEDULE, {}),
    grade: (key, good) => locked(async () => {
      const schedule = await read(SCHEDULE, {});
      const next = { ...schedule, [key]: BT.schedule.grade(schedule[key], good, Date.now()) };
      await chrome.storage.local.set({ [SCHEDULE]: next });
      return next;
    })
  };
})(globalThis.BrainTease = globalThis.BrainTease || {});
