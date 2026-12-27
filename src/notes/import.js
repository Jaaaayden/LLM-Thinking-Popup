// The import screen: one drop area for a paste or a file, a preview that can be
// edited, and nothing saved before "Import" is pressed.
(function (BT) {
  const { el, countOf } = BT;
  const $ = (id) => document.getElementById(id);
  const PROMPT = 'Turn your last answer into flashcards. One card per line, written as: question :: answer. ' +
    'Keep each answer under 30 words, and reply with the lines only.';
  const KINDS = { anki: 'Anki', separated: 'Term and definition', notes: 'Notes', chat: 'Chat answer' };
  const OTHER = 'other';
  const show = (text) => text.replaceAll('\n', '\\n').replaceAll('\t', '\\t');
  const typed = (text) => text.replaceAll('\\n', '\n').replaceAll('\\t', '\t');

  // done({ ids, undo }) is called after an import.
  BT.importScreen = ({ done }) => {
    let source = null; // { text, name, extension } or { file } or { blocks }
    let queue = []; // files still to come
    let result = null;
    let drafts = [];
    let decks = [];
    let all = []; // [{ deck, cards }], to find duplicates

    const target = () => decks.find((d) => d.id === $('target').value) || null;
    const splitting = () => !$('splitField').hidden && $('split').checked;
    const keepingNote = () => !$('noteField').hidden && $('asNote').checked;
    const deckNamed = (name) => decks.find((d) => d.name.trim().toLowerCase() === name.trim().toLowerCase());

    const drawRows = BT.pagedRows($('drafts'), (draft) => {
      const tick = el('input', { type: 'checkbox', checked: draft.on, 'aria-label': 'Import this card',
        onchange() { draft.on = tick.checked; draft.touched = true; row.classList.toggle('out', !draft.on); drawTotals(); } });
      const why = el('span', { class: 'why' }, reason(draft));
      const row = el('div', { class: draft.on ? 'card' : 'card out' }, tick, ...BT.sides(draft, () => {
        if (!draft.touched) { draft.on = !!(draft.front.trim() && draft.back.trim()); tick.checked = draft.on; }
        row.classList.toggle('out', !draft.on);
        drawTotals();
      }), why);
      return row;
    });

    function reason({ why, match, where, topic }) {
      if (match === 'same') return `already in ${where.name || 'Untitled'}`;
      if (match === 'repeat') return 'repeated here';
      if (match === 'update') return 'updates the answer';
      if (why) return why;
      if (match === 'other') return `another answer in ${where.name || 'Untitled'}`;
      return topic || '';
    }

    // Duplicates depend on the deck the cards go to.
    function compare() {
      const groups = splitting() ? Map.groupBy(drafts, (d) => d.deck) : new Map([[null, drafts]]);
      for (const [name, group] of groups) {
        const into = splitting() ? deckNamed(name) : target();
        BT.decks.compare(group, all, into).forEach((found, i) => {
          Object.assign(group[i], { match: undefined, where: undefined }, found);
          if (!group[i].touched) group[i].on = group[i].ok && !['same', 'repeat'].includes(found.match);
        });
      }
    }

    const needsLook = (d) => !d.on || !!d.match;
    const visible = () => ($('show').value === 'look' ? drafts.filter(needsLook) : drafts);
    function drawTotals() {
      const on = keepingNote() ? drafts : drafts.filter((d) => d.on);
      $('save').textContent = keepingNote() ? 'Import note' : `Import ${countOf(on.length)}`;
      $('save').disabled = !on.length;
      $('show').options[0].textContent = `All ${drafts.length.toLocaleString()}`;
      $('show').options[1].textContent = `To check ${drafts.filter(needsLook).length.toLocaleString()}`;
      const list = visible();
      const ticked = list.filter((d) => d.on).length;
      $('all').checked = ticked > 0 && ticked === list.length;
      $('all').indeterminate = ticked > 0 && ticked < list.length;
    }
    function redraw() {
      compare();
      drawTotals();
      drawRows(visible());
      const fixed = keepingNote();
      $('drafts').inert = fixed;
      $('all').disabled = $('swap').disabled = fixed;
      $('setName').hidden = splitting() || !!target();
      $('target').hidden = splitting() || fixed;
    }

    function setSeparator(id, options, value) {
      const known = options.some((o) => o.value === value);
      $(id).replaceChildren(...options.map((o) => el('option', { value: o.value }, o.label)), el('option', { value: OTHER }, 'Custom…'));
      $(id).value = known ? value : OTHER;
      $(`${id}Other`).hidden = known;
      if (!known) $(`${id}Other`).value = show(value);
    }

    async function read(options = {}) {
      $('problem').hidden = true;
      const job = source;
      try {
        const { file, text, blocks, name, extension } = job;
        const next = await BT.runImport(file ? { file } : blocks ? { blocks, name } : { text, options: { name, extension, ...options } });
        if (job !== source) return;
        [decks] = [await BT.decks.all()];
        all = await BT.decks.contents(decks);
        result = next;
      } catch (error) {
        if (job !== source) return;
        result = null;
        $('result').hidden = true;
        $('problem').textContent = error.message;
        $('problem').hidden = false;
        return;
      }
      drafts = result.drafts;
      drawChosen();
      if (!drafts.length) {
        $('result').hidden = true;
        $('problem').textContent = 'No cards found. Try lines such as “Capital of Peru :: Lima”.';
        $('problem').hidden = false;
        return;
      }
      const fromText = source.text !== undefined || (source.file && result.kind !== 'anki');
      $('asField').hidden = !fromText;
      if (fromText) $('as').value = result.kind;
      const separated = result.kind === 'separated';
      document.querySelector('.separators').hidden = !separated;
      if (separated) {
        setSeparator('cell', BT.delimited.CELLS, result.cell);
        setSeparator('row', BT.delimited.ROWS, result.row);
      }
      $('remarks').replaceChildren(...[source.writing && 'The answer was still being written. Press “Make cards” again at the end for the rest.', ...result.notes]
        .filter(Boolean).map((line) => el('div', {}, line)));

      const names = [...new Set(drafts.map((d) => d.deck).filter(Boolean))];
      $('splitField').hidden = names.length < 2;
      $('split').checked = true;
      $('splitField').querySelector('span').textContent = `Keep as ${names.length} decks`;
      $('noteField').hidden = result.kind !== 'notes';
      $('asNote').checked = /^(md|markdown|txt)$/.test(source.extension || '');
      const name = names.length === 1 ? names[0] : result.name || source.name || '';
      $('setName').value = name;
      $('target').replaceChildren(el('option', { value: '' }, 'New deck'),
        ...decks.filter((d) => !BT.decks.isNote(d)).map((d) => el('option', { value: d.id }, `Add to ${d.name || 'Untitled'}`)));
      // The same set again: only what changed is added to it.
      const again = name && deckNamed(name);
      if (again && !BT.decks.isNote(again)) $('target').value = again.id;
      $('show').value = 'all';
      $('result').hidden = false;
      redraw();
    }

    function drawChosen() {
      const { file, text, blocks, from, site, label } = source;
      const picked = !!(file || blocks || source.pasted);
      $('drop').classList.toggle('done', picked);
      $('paste').hidden = $('choose').hidden = picked;
      document.querySelector('.chosen').hidden = !picked;
      document.querySelector('.sources').hidden = !!result;
      $('chosenName').textContent = label || (file ? file.name : blocks ? `${from === 'selection' ? 'Selected text' : 'Last answer'} in ${site}` : text ? 'Pasted text' : '');
      $('chosenKind').textContent = [result && KINDS[result.kind], result && countOf(result.drafts.length), queue.length && `${countOf(queue.length, 'more file')} after this`].filter(Boolean).join(' · ');
    }

    async function start(next) {
      source = next;
      result = null;
      drawChosen();
      if (next.file) {
        $('chosenKind').textContent = 'Reading…';
        // Text files are kept as text, so that the way they are read can change.
        const [, name, extension = ''] = next.file.name.match(/^(.*?)(?:\.([^.]*))?$/);
        if (/^(txt|csv|tsv|md|markdown)$/i.test(extension) && next.file.size < 8e6) {
          const head = new Uint8Array(await next.file.slice(0, 4000).arrayBuffer());
          const isText = !head.includes(0) && head[0] !== 0xff && head[0] !== 0xfe && !(head[0] === 0x50 && head[1] === 0x4b);
          const text = isText ? await next.file.text() : null;
          if (source !== next) return; // another file was dropped meanwhile
          if (isText) source = { text, name, extension: extension.toLowerCase(), pasted: true, label: next.file.name };
        }
      }
      await read();
    }
    function reset() {
      source = null;
      queue = [];
      result = null;
      $('paste').value = '';
      $('files').value = '';
      $('drop').classList.remove('done');
      $('paste').hidden = $('choose').hidden = false;
      document.querySelector('.chosen').hidden = true;
      document.querySelector('.sources').hidden = false;
      $('result').hidden = $('problem').hidden = true;
    }
    function takeFiles(files) {
      const [file, ...rest] = files;
      if (!file) return;
      reset();
      queue = rest;
      start({ file });
    }

    async function save() {
      $('save').disabled = true;
      try {
        const undos = [];
        const ids = [];
        let added = 0;
        let updated = 0;
        if (keepingNote()) {
          const id = crypto.randomUUID();
          await BT.decks.change(id, { name: $('setName').value.trim(), text: result.text });
          ids.push(id);
          added = drafts.length;
          undos.push([{ id, deck: null }]);
        } else {
          const chosen = drafts.filter((d) => d.on && d.front.trim() && d.back.trim())
            .map(({ front, back, topic, deck }) => ({ front: front.trim(), back: back.trim(), topic, deck }));
          const into = target();
          const groups = splitting() ? Map.groupBy(chosen, (d) => d.deck) : new Map([[null, chosen]]);
          for (const [name, group] of groups) {
            const old = splitting() ? deckNamed(name) : into;
            const place = old && !BT.decks.isNote(old) ? { id: old.id } : { name: name ?? $('setName').value.trim() ?? '', source: result.kind };
            const made = await BT.decks.add(place, group);
            ids.push(made.id);
            undos.unshift(made.undo);
            added += made.added;
            updated += made.updated;
          }
        }
        const chat = !!source.blocks;
        const more = queue;
        const text = [added && `Imported ${countOf(added)}`, updated && `${added ? 'updated' : 'Updated'} ${countOf(updated, 'answer')}`].filter(Boolean).join(', ') || 'Nothing new to import';
        reset();
        done({ ids, text, chat, more: more.length, undo: async () => { for (const undo of undos) await BT.decks.undo(undo); } });
        if (more.length) { queue = more.slice(1); start({ file: more[0] }); }
      } catch (error) {
        $('problem').textContent = error.message;
        $('problem').hidden = false;
        $('problem').scrollIntoView({ block: 'center' });
        drawTotals();
      }
    }

    // ---- controls ----
    let timer;
    $('paste').addEventListener('paste', (e) => {
      const files = [...e.clipboardData.files];
      const text = e.clipboardData.getData('text/plain');
      if (!files.length && (!text || $('paste').value)) return;
      e.preventDefault();
      if (text) start({ text, pasted: true }); else takeFiles(files);
    });
    $('paste').oninput = () => {
      clearTimeout(timer);
      const text = $('paste').value;
      if (!text.trim()) { source = null; $('result').hidden = $('problem').hidden = true; return; }
      timer = setTimeout(() => start({ text }), 250);
    };
    $('again').onclick = () => { reset(); $('paste').focus(); };
    $('choose').onclick = () => $('files').click();
    $('files').onchange = () => takeFiles([...$('files').files]);
    $('copyPrompt').onclick = async () => {
      await navigator.clipboard.writeText(PROMPT);
      BT.toast('Copied. Paste it into your chat, then paste the reply here.');
    };
    $('as').onchange = () => read({ as: $('as').value });
    const separators = () => {
      const value = (id) => ($(id).value === OTHER ? typed($(`${id}Other`).value) : $(id).value);
      const [cell, row] = [value('cell'), value('row')];
      if (cell && row && cell !== row) read({ as: 'separated', cell, row });
    };
    for (const id of ['cell', 'row']) {
      $(id).onchange = () => {
        const other = $(id).value === OTHER;
        $(`${id}Other`).hidden = !other;
        if (other) { $(`${id}Other`).value = ''; $(`${id}Other`).focus(); } else separators();
      };
      $(`${id}Other`).onchange = separators;
    }
    $('swap').onclick = () => {
      drafts.forEach((d) => { [d.front, d.back] = [d.back, d.front]; });
      redraw();
    };
    $('all').onchange = () => {
      for (const d of visible()) { d.on = $('all').checked && !!d.front.trim() && !!d.back.trim(); d.touched = true; }
      redraw();
    };
    $('show').onchange = () => drawRows(visible());
    $('target').onchange = $('split').onchange = $('asNote').onchange = redraw;
    $('save').onclick = save;

    addEventListener('dragover', (e) => { e.preventDefault(); $('drop').classList.add('over'); });
    addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('drop').classList.remove('over'); });

    return { reset, takeFiles, start };
  };
})(globalThis.BrainTease);
