// Parts the deck and the import preview share: editable card rows, drawn a
// hundred at a time so that 5,000 cards open at once, and the message at the foot.
(function (BT) {
  const { el } = BT;
  const PAGE = 100;

  // row(card, index) makes one element. Returns a function that redraws.
  BT.pagedRows = (root, row) => (cards) => {
    let shown = 0;
    const more = el('button', { class: 'more', onclick: () => draw() });
    function draw() {
      const next = cards.slice(shown, shown + PAGE);
      more.remove();
      root.append(...next.map(row));
      shown += next.length;
      const left = cards.length - shown;
      if (left) {
        more.textContent = `Show ${Math.min(PAGE, left)} more of ${left.toLocaleString()}`;
        root.append(more);
      }
    }
    root.replaceChildren();
    draw();
  };

  // A question and an answer to edit in place.
  BT.sides = (card, onEdit) => ['front', 'back'].map((side) => el('textarea', {
    rows: 1,
    value: card[side],
    'aria-label': side === 'front' ? 'Question' : 'Answer',
    spellcheck: false,
    oninput(e) { card[side] = e.target.value; onEdit(card); }
  }));

  let timer;
  // toast('Deleted', { Undo: () => … })
  BT.toast = (text, actions = {}) => {
    const box = document.getElementById('toast');
    const close = () => box.classList.remove('open');
    box.replaceChildren(el('span', {}, text), ...Object.entries(actions).map(([label, act]) =>
      el('button', { onclick() { close(); act(); } }, label)));
    box.classList.add('open');
    clearTimeout(timer);
    timer = setTimeout(close, Object.keys(actions).length ? 12000 : 4000);
  };

  BT.countOf = (n, word = 'card') => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
})(globalThis.BrainTease);
