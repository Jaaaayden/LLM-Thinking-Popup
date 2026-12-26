(async function (BT) {
  const { el } = BT;
  const $ = (id) => document.getElementById(id);
  const blank = (name = '', text = '') => ({ id: crypto.randomUUID(), name, text });

  let decks = await BT.decks.all();
  if (!decks.length) decks = [blank()];
  let current = decks[0];

  // Saved at once, so closing the tab loses nothing. Empty notes are not kept.
  const save = () => BT.decks.save(decks.filter((d) => d.name || d.text.trim()));

  function drawList() {
    $('list').replaceChildren(...decks.map((deck) => el('button', {
      'aria-current': String(deck === current), onclick: () => open(deck)
    }, deck.name || 'Untitled')));
  }

  function drawCards() {
    const cards = BT.parseNotes(current.text);
    $('count').textContent = cards.length === 1 ? '1 card' : `${cards.length} cards`;
    $('cards').replaceChildren(...cards.slice(0, 200).map((c) => el('div', { class: 'item' },
      c.topic ? el('small', { class: 'soft' }, c.topic) : null, el('b', {}, c.front), el('p', { class: 'soft' }, c.back))));
  }

  function open(deck) {
    current = deck;
    $('name').value = deck.name;
    $('text').value = deck.text;
    drawList();
    drawCards();
  }

  $('name').oninput = () => { current.name = $('name').value; drawList(); save(); };
  $('text').oninput = () => { current.text = $('text').value; drawCards(); save(); };
  $('add').onclick = () => {
    decks.push(blank());
    open(decks.at(-1));
    $('name').focus();
  };
  $('remove').onclick = () => {
    if (current.text.trim() && !confirm(`Delete "${current.name || 'Untitled'}"?`)) return;
    decks = decks.filter((d) => d !== current);
    if (!decks.length) decks = [blank()];
    save();
    open(decks[0]);
  };
  $('import').onclick = () => $('files').click();
  $('files').onchange = async () => {
    for (const file of $('files').files) {
      const name = file.name.replace(/\.\w+$/, '');
      const text = await file.text();
      const same = decks.find((d) => d.name === name);
      if (!same) decks.push(blank(name, text));
      else if (same.text === text || confirm(`Replace the note "${name}" with this file?`)) same.text = text;
      current = decks.find((d) => d.name === name);
    }
    decks = decks.filter((d) => d === current || d.name || d.text.trim());
    $('files').value = '';
    save();
    open(current);
  };

  open(current);
})(globalThis.BrainTease);
