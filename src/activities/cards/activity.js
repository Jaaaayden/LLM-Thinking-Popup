(function (BT) {
  const { el } = BT;

  // Bold and code only. Text nodes throughout, so notes cannot inject markup.
  function rich(text) {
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

    async function load() {
      cards = (await BT.decks.all()).flatMap((d) => BT.parseNotes(d.text));
      schedule = await BT.decks.schedule();
      if (!gone) next();
    }

    const openNotes = () => chrome.tabs.create({ url: chrome.runtime.getURL('src/notes/notes.html') });

    function next() {
      const plan = BT.schedule.plan(cards, schedule, Date.now());
      card = plan.card;
      shown = false;
      if (!cards.length) {
        return root.replaceChildren(el('div', { class: 'empty' },
          el('p', {}, 'Learn from your own notes. For example: “Capital of Peru :: Lima”.'),
          el('button', { class: 'primary', onclick: openNotes }, 'Add notes')));
      }
      if (!card) {
        const when = new Date(plan.nextDue).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
        return root.replaceChildren(el('div', { class: 'empty' },
          el('p', { class: 'status good' }, 'All done for now.'), el('p', {}, `The next card is due on ${when}.`),
          el('button', { onclick: openNotes }, 'Edit notes')));
      }
      const back = el('div', { class: 'back', hidden: true }, ...rich(card.back));
      const actions = el('div', { class: 'row actions' },
        el('button', { class: 'primary', onclick: reveal, title: 'Space' }, 'Show answer'));
      root.replaceChildren(
        el('div', { class: 'row spread soft' }, el('span', { class: 'topic' }, card.topic || 'Cards'),
          el('span', { style: 'white-space:nowrap' }, `${plan.due} due · ${plan.fresh} new`)),
        el('div', { class: 'flashcard' }, el('div', { class: 'front' }, ...rich(card.front)), back),
        actions);
    }

    function reveal() {
      shown = true;
      root.querySelector('.back').hidden = false;
      root.querySelector('.actions').replaceChildren(
        el('button', { onclick: () => answer(false), title: '1' }, 'Again'),
        el('button', { class: 'primary', onclick: () => answer(true), title: '2 or Space' }, 'Got it'));
    }

    async function answer(good) {
      const { key } = card;
      card = null; // a second press must not grade the next card
      schedule = await BT.decks.grade(key, good);
      ctx.sounds.play(good ? 'moveSelf' : 'moveOpponent');
      if (gone) return;
      ctx.finished();
      // With the answer ready, stop here instead of pulling the user on.
      if (ctx.answerReady) rest(); else next();
    }

    function rest() {
      root.replaceChildren(el('div', { class: 'empty' }, el('p', { class: 'status good' }, 'Card done.'),
        el('button', { onclick: () => { ctx.started(); next(); } }, 'Next card')));
    }

    const onStored = (changes) => { if (changes[BT.decks.KEY]) load(); };
    chrome.storage.onChanged.addListener(onStored);
    await load();

    return {
      onKey(e) {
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
