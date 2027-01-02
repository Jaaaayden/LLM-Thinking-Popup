(function (BT) {
  const { el } = BT;

  // Bold, code and maths only. Text nodes throughout, so a card cannot inject markup.
  const rich = (text) => BT.math.split(text).flatMap((part) => (typeof part === 'string' ? styled(part) : BT.math.element(part)));
  function styled(text) {
    return text.split(/(\*\*[^*]+\*\*|`[^`\n]+`)/).map((part) => {
      if (/^\*\*.+\*\*$/.test(part)) return el('b', {}, part.slice(2, -2));
      if (/^`.+`$/.test(part)) return el('code', {}, part.slice(1, -1));
      return part.replace(/^(\s*)[-*+]\s+/gm, '$1• ');
    });
  }

  async function mount(root, ctx) {
    let cards = [];
    let schedule = {};
    let card = null;
    let shown = false;
    let gone = false;
    let resting = false; // one card is done and the answer is ready: no new one by itself

    async function load() {
      cards = await BT.decks.cards();
      schedule = await BT.decks.schedule();
      if (gone) return;
      // An import elsewhere leaves the card that is being answered alone.
      const now = card && cards.find((c) => c.key === card.key);
      if (now && now.front === card.front && now.back === card.back) drawCounts(); else if (!resting) next();
    }

    const openNotes = (hash = '') => chrome.tabs.create({ url: chrome.runtime.getURL(`src/notes/notes.html${hash}`) });

    // Quiet links under every state: cards from the answer on this page, and decks.
    function links() {
      const note = el('span', { class: 'soft', role: 'status' });
      return el('div', { class: 'row spread card-links' },
        el('button', {
          class: 'link',
          title: 'Turns the last answer, or the part you selected, into draft cards',
          async onclick(e) {
            e.currentTarget.blur(); // so that Space goes on with the card
            const problem = await BT.makeCards();
            if (!gone) note.textContent = problem || '';
          }
        }, 'Make cards from this answer'),
        note,
        el('button', { class: 'link', onclick: (e) => { e.currentTarget.blur(); openNotes(); } }, 'Decks'));
    }

    // How large the letters are, by how much there is to read: see .front in card.css.
    const length = (text) => (text.length <= 60 ? 'short' : text.length <= 200 ? 'medium' : 'long');

    function drawCounts(plan = BT.schedule.plan(cards, schedule, Date.now())) {
      const at = root.querySelector('.counts');
      if (at) at.textContent = `${plan.due.toLocaleString()} due · ${plan.fresh.toLocaleString()} new`;
    }

    function next() {
      const plan = BT.schedule.plan(cards, schedule, Date.now());
      card = plan.card;
      shown = resting = false;
      if (!card) ctx.nothing();
      if (!cards.length) {
        return root.replaceChildren(el('div', { class: 'empty' },
          el('p', {}, 'Learn your own cards, from Quizlet, Anki or notes such as “Capital of Peru :: Lima”.'),
          el('div', { class: 'row', style: 'justify-content:center' },
            el('button', { class: 'primary', onclick: () => openNotes('#import') }, 'Import cards'),
            el('button', { onclick: () => openNotes('#note') }, 'Add notes'))), links());
      }
      if (!card) {
        const when = new Date(plan.nextDue).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
        return root.replaceChildren(el('div', { class: 'empty' },
          el('p', { class: 'done' }, 'All done for now.'), el('p', {}, `The next card is due on ${when}.`),
          el('button', { onclick: () => openNotes('#import') }, 'Import cards')), links());
      }
      const back = el('div', { class: `back ${length(card.back)}`, hidden: true }, ...rich(card.back));
      const actions = el('div', { class: 'row actions' },
        el('button', { class: 'primary', onclick: reveal, title: 'Space' }, 'Show answer'));
      root.replaceChildren(
        el('div', { class: 'row spread soft about' }, el('span', { class: 'topic' }, card.topic || card.deck || 'Cards'),
          el('span', { class: 'counts', style: 'white-space:nowrap' })),
        el('div', { class: 'flashcard' }, el('div', { class: `front ${length(card.front)}` }, ...rich(card.front)), back),
        actions, links());
      drawCounts(plan);
    }

    function reveal() {
      shown = true;
      ctx.sounds.play('cards/flip');
      const back = root.querySelector('.back');
      back.hidden = false;
      // Under a long question the answer may begin out of sight.
      const [box, { top, bottom }] = [back.parentNode.getBoundingClientRect(), back.getBoundingClientRect()];
      back.parentNode.scrollTop += Math.max(0, Math.min(top - box.top, bottom - box.bottom + 12));
      root.querySelector('.actions').replaceChildren(
        el('button', { onclick: () => answer(false), title: '1' }, 'Again'),
        el('button', { class: 'primary', onclick: () => answer(true), title: '2 or Space' }, 'Got it'));
    }

    async function answer(good) {
      const { key } = card;
      card = null; // a second press must not grade the next card
      schedule = await BT.decks.grade(key, good);
      ctx.sounds.play(good ? 'cards/good' : 'cards/again');
      if (gone) return;
      ctx.finished();
      // With the answer ready, stop here instead of pulling the user on.
      if (ctx.answerReady) rest(); else next();
    }

    function rest() {
      resting = true;
      root.replaceChildren(el('div', { class: 'empty' }, el('p', { class: 'done' }, 'Card done.'),
        el('button', { class: 'primary', onclick: () => { ctx.started(); next(); } }, 'Next card')), links());
    }

    const onStored = (changes) => { if (Object.keys(changes).some((key) => key === BT.decks.KEY || key.startsWith('deck:'))) load(); };
    chrome.storage.onChanged.addListener(onStored);
    await load();

    return {
      onKey(e) {
        if (document.activeElement?.closest('.card-links') && (e.key === ' ' || e.key === 'Enter')) return false;
        if (!card || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return false;
        if (!shown && (e.key === ' ' || e.key === 'Enter')) { reveal(); return true; }
        if (shown && e.key === '1') { answer(false); return true; }
        if (shown && ['2', ' ', 'Enter'].includes(e.key) && document.activeElement?.textContent !== 'Again') {
          answer(true);
          return true;
        }
        return false;
      },
      unmount() {
        gone = true;
        chrome.storage.onChanged.removeListener(onStored);
      }
    };
  }

  BT.activities.push({ id: 'cards', label: 'Cards', unit: 'card', mount });
})(globalThis.BrainTease);
