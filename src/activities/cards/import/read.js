// Works out what was dropped or pasted, and returns draft cards for the preview:
//   { kind, name, drafts: [{ front, back, topic, deck, ok, why }],
//     notes: [text], cell, row }            cell and row for separated text only
// kind: anki, separated, notes, chat
(function (BT) {
  const LIMITS = { text: 8 * 1024 * 1024, front: 2000, back: 6000, cards: 50000 };
  const tooLong = () => { throw new BT.ImportError('Too much text for one import. Try it in parts of up to 8 MB.'); };
  const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

  function finish(result, { skipped = {}, scheduled = 0, cut = 0, joined = 0 } = {}) {
    const notes = [];
    const media = [
      skipped.images && plural(skipped.images, 'image'), skipped.audio && plural(skipped.audio, 'audio clip'), skipped.video && plural(skipped.video, 'video')
    ].filter(Boolean);
    if (media.length) notes.push(`Left out: ${media.join(', ')}. Cards show [image] in the place of a picture.`);
    if (scheduled) notes.push(`Anki has a review history for ${plural(scheduled, 'card')}. Here every card starts as new.`);
    if (joined) notes.push(`${plural(joined, 'line')} without a separator ${joined === 1 ? 'was' : 'were'} added to the definition above.`);
    let shortened = 0;
    const all = result.drafts.length;
    const cutAt = (text, max) => {
      if (text.length <= max) return text;
      shortened++;
      return `${text.slice(0, max - 1)}…`;
    };
    const drafts = result.drafts.slice(0, LIMITS.cards).map((d) => {
      const front = cutAt(d.front, LIMITS.front);
      const back = cutAt(d.back, LIMITS.back);
      const real = (text) => text.replaceAll('[image]', '').replace(/[\s|:-]+/g, '');
      const why = !front ? 'no question' : !back ? 'no answer' : !real(front) || !real(back) ? 'only an image' : d.why || '';
      const weak = !real(front) || !real(back) || d.ok === false;
      return { front, back, topic: d.topic || '', deck: d.deck || '', ok: !weak, why };
    }).filter((d) => d.front || d.back);
    if (all + cut > LIMITS.cards) notes.push(`Only the first ${plural(LIMITS.cards, 'card')} of ${plural(all + cut, 'card')} are shown.`);
    if (shortened) notes.push(`${plural(shortened, 'very long side', 'very long sides')} cut short.`);
    return { name: '', ...result, drafts, notes };
  }

  const asNotes = (text, name) => finish({ kind: 'notes', name, drafts: BT.parseNotes(text), text });
  const asChat = (blocks, name = '') => finish({ kind: 'chat', name, drafts: BT.cardGuess.fromBlocks(blocks) });

  function asSeparated(text, name, { cell, row, csv } = {}) {
    const found = cell && row ? { cell, row } : BT.delimited.detect(text);
    const skipped = {};
    // Quotes mean something in .csv files and where they are doubled, as in """Hi"" he said".
    const quotes = found.row === '\n' && (csv || /(^|\n|\t|,)"[^"\n]{0,2000}""/.test(text));
    const { drafts, joined } = BT.delimited.parse(text, { ...found, quotes });
    const html = drafts.slice(0, 500).some((d) => BT.looksLikeHtml(d.front) || BT.looksLikeHtml(d.back));
    if (html) for (const d of drafts) { d.front = BT.htmlToText(d.front, skipped); d.back = BT.htmlToText(d.back, skipped); }
    return finish({ kind: 'separated', name, drafts, cell: found.cell, row: found.row, score: found.score }, { skipped, joined });
  }

  // options: { as: kind, cell, row } when the user corrects the guess.
  function fromText(text, { name = '', extension = '', as, cell, row } = {}) {
    if (text.length > LIMITS.text) tooLong();
    text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (as === 'notes') return asNotes(text, name);
    if (as === 'chat') return asChat(BT.cardGuess.markdownBlocks(text), name);
    const csv = /^(csv|tsv)$/.test(extension);
    if (as === 'separated') return asSeparated(text, name, { cell, row, csv });
    if (BT.delimited.isAnki(text)) {
      const result = BT.delimited.parseAnki(text);
      return finish({ kind: 'anki', name: result.name || name, drafts: result.drafts }, result);
    }
    if (csv) return asSeparated(text, name, { csv });
    const lines = text.split('\n').filter((l) => l.trim());
    const share = (pattern) => lines.filter((l) => pattern.test(l)).length / (lines.length || 1);
    if (/^(md|markdown)$/.test(extension)) return asNotes(text, name);
    if (lines.filter((l) => /\S\s+::\s+\S/.test(l)).length >= Math.max(1, lines.length * 0.3)) return asNotes(text, name);
    const tabs = share(/\S\t+\S/);
    const markdown = share(/^\s*(#{1,6}\s|\*\*|[-*+•]\s|\d{1,3}[.)]\s|\||Q(uestion)?\s*\d*[:.)]|A(nswer)?\s*\d*[:.)])/i);
    const separated = asSeparated(text, name);
    if (tabs >= 0.15 && markdown < 0.8) return separated;
    if (markdown >= 0.3) {
      const chat = asChat(BT.cardGuess.markdownBlocks(text), name);
      if (chat.drafts.length) return chat;
    }
    if (separated.score >= 0.55) return separated;
    const chat = asChat(BT.cardGuess.markdownBlocks(text), name);
    return chat.drafts.length ? chat : separated;
  }

  async function fromFile(file) {
    const [, name, extension = ''] = file.name.match(/^(.*?)(?:\.([^.]*))?$/);
    const start = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (start[0] === 0x50 && start[1] === 0x4b) {
      const result = await BT.anki.read(file);
      return finish({ kind: 'anki', name, drafts: result.drafts }, result);
    }
    if (/^(apkg|colpkg)$/i.test(extension)) throw new BT.ImportError('Not a complete Anki file. Try exporting it again.');
    if (file.size > LIMITS.text) tooLong();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
    if (encoding === 'utf-8' && bytes.subarray(0, 4000).includes(0)) {
      throw new BT.ImportError('Not a file with cards in it. Use .apkg, .colpkg, .txt, .csv or .md.');
    }
    return fromText(new TextDecoder(encoding).decode(bytes), { name, extension: extension.toLowerCase() });
  }

  BT.importer = { fromText, fromFile, fromBlocks: asChat };
})(globalThis.BrainTease = globalThis.BrainTease || {});
