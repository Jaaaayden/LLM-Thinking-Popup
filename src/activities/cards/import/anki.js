// Anki packages (.apkg, .colpkg) to draft cards. Both kinds of file are read:
//   collection.anki2 / .anki21   SQLite, note types and decks as JSON
//   collection.anki21b           SQLite packed with Zstandard, newer tables
// Each card's own template is filled in and turned into plain text.
(function (BT) {
  const MB = 1024 * 1024;
  const LIMITS = { packed: 150 * MB, unpacked: 250 * MB, cards: 50000, side: 60000 };
  const HR = /<hr\b[^>]{0,200}\bid\s*=\s*["']?answer\b[^>]{0,200}>/i;

  // ---- templates ----

  // {{Field}}, {{filter:Field}}, {{#Field}}…{{/Field}}, {{^Field}}…{{/Field}}
  function parseTemplate(text) {
    const root = { inner: [] };
    const stack = [root];
    text = String(text).slice(0, 100000).replace(/<!--[\s\S]*?-->/g, '');
    let at = 0;
    for (const m of text.matchAll(/\{\{([^{}]{1,300})\}\}/g)) {
      stack.at(-1).inner.push(text.slice(at, m.index));
      at = m.index + m[0].length;
      const name = m[1].trim();
      if (/^[#^]/.test(name) && stack.length < 30) {
        const part = { when: name.slice(1).trim(), not: name[0] === '^', inner: [] };
        stack.at(-1).inner.push(part);
        stack.push(part);
      } else if (name[0] === '/') {
        if (stack.length > 1) stack.pop();
      } else {
        const [field, ...filters] = name.split(':').map((s) => s.trim()).reverse();
        stack.at(-1).inner.push({ field, filters });
      }
    }
    stack.at(-1).inner.push(text.slice(at));
    return root;
  }

  const blank = (html) => !/<img|\[sound:/i.test(html) && !html.replace(/<[^>]{0,500}>|&nbsp;|\s+/g, '');

  function fill(template, fields, options) {
    let out = '';
    (function run(node) {
      for (const part of node.inner) {
        if (out.length > LIMITS.side) return;
        if (typeof part === 'string') out += part;
        else if (part.inner) {
          const cloze = part.when.match(/^c(\d+)$/); // {{#c1}} means "on card 1"
          const has = cloze ? Number(cloze[1]) === options.ord + 1 : !blank(fields[part.when] ?? '');
          if (has !== part.not) run(part);
        } else if (part.field === 'FrontSide') continue; // the front is already on screen
        else if (part.filters.includes('type') && !options.answer) continue; // a box to type in
        else if (Object.hasOwn(fields, part.field)) {
          const value = fields[part.field];
          out += part.filters.includes('cloze') ? cloze(value, options.ord + 1, options.answer) : value;
        } else if (part.field === 'Tags' || part.field === 'Deck' || part.field === 'Subdeck') continue;
      }
    })(template);
    return out;
  }

  // {{c1::hidden::hint}}, nested ones and {{c1,2::…}} included.
  function cloze(text, number, answer) {
    const stack = [{ out: '' }];
    let at = 0;
    for (const m of text.matchAll(/\{\{c([\d,]{1,20})::|\}\}/g)) {
      stack.at(-1).out += text.slice(at, m.index);
      at = m.index + m[0].length;
      if (m[1]) {
        if (stack.length < 30) stack.push({ out: '', on: m[1].split(',').map(Number).includes(number) });
        else stack.at(-1).out += m[0];
      } else if (stack.length > 1) {
        const { out, on } = stack.pop();
        const cut = out.lastIndexOf('::');
        const word = cut < 0 ? out : out.slice(0, cut);
        stack.at(-1).out += !on ? word : answer ? `<b>${word}</b>` : `<b>[${cut < 0 ? '...' : out.slice(cut + 2)}]</b>`;
      } else stack[0].out += m[0];
    }
    while (stack.length > 1) { const { out } = stack.pop(); stack.at(-1).out += out; }
    return stack[0].out + text.slice(at);
  }

  // One Anki card as { front, back } HTML.
  function render(type, ord, fields) {
    const template = type.templates[type.cloze ? 0 : ord];
    if (!template) return null;
    template.q ??= parseTemplate(template.front);
    template.a ??= parseTemplate(template.back);
    const front = fill(template.q, fields, { ord, answer: false });
    const whole = fill(template.a, fields, { ord, answer: true });
    const hr = whole.match(HR);
    return { front, back: hr ? whole.slice(hr.index + hr[0].length) : whole };
  }

  // ---- the two layouts ----

  const parseJson = (text) => { try { return JSON.parse(text) || {}; } catch { return {}; } };

  function oldTypes(db) {
    const types = new Map();
    const decks = new Map();
    db.each('col', ['models', 'decks'], ({ models, decks: list }) => {
      for (const [id, m] of Object.entries(parseJson(models))) {
        const inOrder = (items) => (Array.isArray(items) ? items : []).slice().sort((a, b) => a.ord - b.ord);
        types.set(Number(id), {
          cloze: m.type === 1,
          fields: inOrder(m.flds).map((f) => String(f.name)),
          templates: inOrder(m.tmpls).map((t) => ({ front: t.qfmt, back: t.afmt }))
        });
      }
      for (const [id, d] of Object.entries(parseJson(list))) decks.set(Number(id), String(d.name));
    });
    return { types, decks };
  }

  // The newer tables keep settings as protocol buffers: tag, then value.
  function proto(bytes) {
    const found = {};
    let at = 0;
    const varint = () => {
      let value = 0;
      for (let shift = 1; at < bytes.length; shift *= 128) {
        const byte = bytes[at++];
        value += (byte & 127) * shift;
        if (byte < 128) break;
      }
      return value;
    };
    while (at < bytes.length) {
      const tag = varint();
      const wire = tag % 8;
      const field = Math.floor(tag / 8);
      if (wire === 0) found[field] = varint();
      else if (wire === 2) { const size = varint(); found[field] = bytes.subarray(at, at + size); at += size; }
      else if (wire === 1) at += 8;
      else if (wire === 5) at += 4;
      else break;
    }
    return found;
  }

  function newTypes(db) {
    const types = new Map();
    const decks = new Map();
    const text = (bytes) => (bytes instanceof Uint8Array ? new TextDecoder().decode(bytes) : '');
    db.each('notetypes', ['id', 'config'], ({ id, config }) => types.set(id, { cloze: proto(config)[1] === 1, fields: [], templates: [] }));
    db.each('fields', ['ntid', 'ord', 'name'], ({ ntid, ord, name }) => { if (ord < 1000 && types.has(ntid)) types.get(ntid).fields[ord] = name; });
    db.each('templates', ['ntid', 'ord', 'config'], ({ ntid, ord, config }) => {
      const parts = proto(config);
      if (ord < 1000 && types.has(ntid)) types.get(ntid).templates[ord] = { front: text(parts[1]), back: text(parts[2]) };
    });
    db.each('decks', ['id', 'name'], ({ id, name }) => decks.set(id, name.replaceAll('\x1f', '::')));
    return { types, decks };
  }

  // ---- the file ----

  // { drafts: [{ front, back, deck, topic }], skipped, scheduled }
  async function read(blob) {
    const zip = await BT.zip.open(blob);
    const name = ['collection.anki21b', 'collection.anki21', 'collection.anki2'].find(zip.has);
    if (!name) throw new BT.ImportError('No Anki cards in this file. In Anki: File › Export.');
    let bytes = await zip.read(name, name.endsWith('b') ? LIMITS.packed : LIMITS.unpacked);
    if (name.endsWith('b')) bytes = BT.zip.unzstd(bytes, LIMITS.unpacked);
    const db = BT.sqlite.open(bytes);
    const { types, decks } = db.has('notetypes') ? newTypes(db) : oldTypes(db);

    const notes = new Map();
    db.each('notes', ['id', 'mid', 'flds'], ({ id, mid, flds }) => notes.set(id, { mid, flds: String(flds ?? '') }));

    const result = { drafts: [], skipped: {}, scheduled: 0, cut: 0 };
    db.each('cards', ['nid', 'did', 'odid', 'ord', 'reps'], ({ nid, did, odid, ord, reps }) => {
      const note = notes.get(nid);
      const type = note && types.get(note.mid);
      if (!type) return;
      if (result.drafts.length >= LIMITS.cards) { result.cut++; return; }
      if (reps > 0) result.scheduled++;
      const values = note.flds.split('\x1f');
      const fields = Object.fromEntries(type.fields.map((field, i) => [field, values[i] ?? '']));
      const card = render(type, ord, fields);
      if (!card) return;
      const front = BT.htmlToText(card.front, result.skipped);
      let back = BT.htmlToText(card.back, result.skipped);
      if (back !== front && back.startsWith(`${front}\n`)) back = back.slice(front.length).trim();
      // A card in a filtered deck remembers its own deck in odid.
      const [deck, ...topic] = (decks.get(odid || did) || 'Anki').split('::');
      result.drafts.push({ front, back, deck, topic: topic.join(' › ') });
    });
    return result;
  }

  BT.anki = { read, render, cloze, parseTemplate };
})(globalThis.BrainTease = globalThis.BrainTease || {});
