// The cards page: decks on the left, and either one deck or the import screen.
(async function (BT) {
  const { el, countOf } = BT;
  const $ = (id) => document.getElementById(id);

  let decks = await BT.decks.all();
  let current = null; // the deck on screen
  let cards = []; // its cards, when it is a list
  const counts = new Map(); // of notes, by text

  const countIn = (deck) => {
    if (!BT.decks.isNote(deck)) return deck.count;
    if (counts.get(deck.id)?.text !== deck.text) counts.set(deck.id, { text: deck.text, n: BT.parseNotes(deck.text).length });
    return counts.get(deck.id).n;
  };

  function drawList() {
    $('list').replaceChildren(...decks.map((deck) => {
      const on = deck.on !== false;
      const name = deck.name || 'Untitled';
      return el('div', { class: `entry${deck.id === current?.id ? ' current' : ''}${on ? '' : ' off'}` },
        el('input', { type: 'checkbox', class: 'switch', role: 'switch', checked: on, title: on ? 'On: shown in the card' : 'Off: kept, not shown', 'aria-label': `Use ${name}`,
          onchange: (e) => update(deck, { on: e.target.checked }) }),
        el('button', { 'aria-current': String(deck.id === current?.id), title: name, onclick: () => open(deck) }, name),
        el('small', {}, countIn(deck).toLocaleString()));
    }));
    $('merge').replaceChildren(el('option', { value: '' }, 'Merge into…'),
      ...decks.filter((d) => d.id !== current?.id).map((d) => el('option', { value: d.id }, d.name || 'Untitled')));
    $('merge').hidden = decks.length < 2;
  }
  async function drawUsed() {
    const used = await BT.decks.used();
    $('used').textContent = `Kept on this computer only. ${(used / 1048576).toFixed(1)} of ${BT.decks.QUOTA / 1048576} MB used.`;
  }

  async function update(deck, values) {
    Object.assign(deck, values);
    drawList();
    await tell(BT.decks.change(deck.id, values));
  }
  // Storage can refuse (full): say so instead of losing the change silently.
  const tell = (job) => job.catch((error) => BT.toast(error.message));

  // ---- one deck ----
  function view(id) {
    for (const main of ['deckView', 'importView']) $(main).hidden = main !== id;
  }

  async function open(deck) {
    await flush();
    current = deck;
    view('deckView');
    drawList();
    $('name').value = deck.name;
    const note = BT.decks.isNote(deck);
    document.querySelector('.note').hidden = !note;
    document.querySelector('.deck').hidden = note;
    if (note) {
      $('text').value = deck.text;
      drawNote();
    } else {
      $('search').value = '';
      cards = await BT.decks.cardsOf(deck);
      drawDeck();
    }
  }

  function drawNote() {
    const found = BT.parseNotes(current.text);
    $('count').textContent = countOf(found.length);
    $('cards').replaceChildren(...found.slice(0, 200).map((c) => el('div', { class: 'item' },
      c.topic ? el('small', { class: 'soft' }, c.topic) : null, el('b', {}, c.front), el('p', { class: 'soft' }, c.back))));
  }

  const drawRows = BT.pagedRows($('rows'), (card) => el('div', { class: 'card' }, ...BT.sides(card, saveSoon),
    el('button', { class: 'drop', title: 'Delete this card', 'aria-label': 'Delete this card', onclick: () => removeCard(card) }, '✕')));
  function drawDeck() {
    const words = $('search').value.trim().toLowerCase();
    const found = words ? cards.filter((c) => `${c.front}\n${c.back}`.toLowerCase().includes(words)) : cards;
    $('deckCount').textContent = words ? `${found.length.toLocaleString()} of ${countOf(cards.length)}` : countOf(cards.length);
    drawRows(found);
  }
  function removeCard(card) {
    const at = cards.indexOf(card);
    const deck = current;
    cards.splice(at, 1);
    drawDeck();
    saveSoon();
    BT.toast('Card deleted', { async Undo() {
      if (current !== deck) await open(deck);
      cards.splice(at, 0, card);
      drawDeck();
      saveSoon();
    } });
  }

  // Lists are written shortly after typing stops, and always before leaving.
  let timer = null;
  function saveSoon() {
    clearTimeout(timer);
    timer = setTimeout(flush, 400);
  }
  async function flush() {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    const taken = new Set(cards.map((c) => c.key).filter(Boolean));
    const whole = cards.filter((c) => c.front.trim() && c.back.trim());
    for (const card of whole) {
      if (!card.key) { card.key = BT.decks.newKey(card, taken); taken.add(card.key); }
    }
    current.count = whole.length;
    drawList();
    await tell(BT.decks.setCards(current.id, whole.map((c) => ({ ...c }))));
  }
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

  async function reload(id) {
    decks = await BT.decks.all();
    const deck = decks.find((d) => d.id === (id ?? current?.id)) || decks[0];
    if (deck) return open(deck);
    current = null;
    drawList();
    showImport();
  }

  function newNote() {
    const deck = { id: crypto.randomUUID(), name: '', text: '' };
    decks.push(deck);
    open(deck);
    $('name').focus();
  }

  // ---- import ----
  const importer = BT.importScreen({
    async done({ ids, text, chat, more, undo }) {
      if (more) decks = await BT.decks.all(); else await reload(ids[0]);
      if (more) drawList();
      BT.toast(text, {
        async Undo() { await tell(undo()); await reload(); },
        ...(chat ? { 'Back to chat': async () => chrome.tabs.remove((await chrome.tabs.getCurrent()).id) } : {})
      });
    }
  });
  async function showImport() {
    await flush();
    current = null;
    drawList();
    view('importView');
    $('paste').focus();
  }

  $('import').onclick = () => { importer.reset(); showImport(); };
  $('add').onclick = newNote;
  $('name').oninput = () => update(current, { name: $('name').value });
  $('text').oninput = () => { update(current, { text: $('text').value }); drawNote(); };
  $('search').oninput = drawDeck;
  $('addCard').onclick = () => {
    $('search').value = '';
    cards.unshift({ front: '', back: '' });
    drawDeck();
    $('rows').querySelector('textarea').focus();
  };
  $('export').onclick = async () => {
    await flush();
    const text = BT.decks.exportText(current, cards);
    const link = el('a', {
      href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })),
      download: `${(current.name || 'cards').replace(/[\\/:*?"<>|]/g, '-')}.${BT.decks.isNote(current) ? 'md' : 'txt'}`
    });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  };
  $('merge').onchange = async () => {
    const into = decks.find((d) => d.id === $('merge').value);
    const from = current;
    $('merge').value = '';
    if (!into) return;
    await flush();
    const done = await tell(BT.decks.merge(from.id, into.id));
    if (!done?.before) return;
    await reload(into.id);
    BT.toast(`Merged into ${into.name || 'Untitled'}${done.left ? `, ${countOf(done.left, 'duplicate')} dropped` : ''}`,
      { async Undo() { await tell(BT.decks.undo(done.before)); await reload(from.id); } });
  };
  $('remove').onclick = async () => {
    await flush();
    const { id, name } = current;
    const { before, forgotten } = await BT.decks.remove(id);
    await reload();
    BT.toast(`Deleted ${name || 'Untitled'}`, { async Undo() { await tell(BT.decks.undo(before, forgotten)); await reload(id); } });
  };

  addEventListener('drop', (e) => {
    e.preventDefault();
    $('drop').classList.remove('over');
    const files = [...e.dataTransfer.files];
    const text = e.dataTransfer.getData('text/plain');
    if (!files.length && !text) return;
    showImport();
    if (files.length) importer.takeFiles(files); else { importer.reset(); importer.start({ text, pasted: true }); }
  });

  // Another tab changed the decks: follow it, unless this one is in use.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    drawUsed();
    if (document.hasFocus() || !Object.keys(changes).some((k) => k === BT.decks.KEY || k.startsWith('deck:'))) return;
    if ($('importView').hidden) reload(); else BT.decks.all().then((next) => { decks = next; drawList(); });
  });

  // ---- what to open first ----
  drawUsed();
  const { hash } = location;
  const draft = hash === '#draft' && await BT.takeDraft();
  history.replaceState(null, '', location.pathname); // a reload must not ask for the draft again
  if (draft) { showImport(); importer.start(draft); } else if (hash === '#note') newNote();
  else if (hash === '#import' || !decks.length) showImport(); else open(decks[0]);
})(globalThis.BrainTease);
