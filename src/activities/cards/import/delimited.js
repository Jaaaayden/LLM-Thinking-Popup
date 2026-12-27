// Term and definition on one line with something in between: Quizlet's "Copy
// text", Anki's "Notes in Plain Text", and .csv or .tsv files from other sites.
(function (BT) {
  // Between term and definition, most trustworthy first.
  const CELLS = [
    { value: '\t', label: 'Tab', trust: 1 },
    { value: ' :: ', label: '::', trust: 1 },
    { value: '=>', label: '=>', trust: 0.98 },
    { value: ' — ', label: 'Dash —', trust: 0.96 },
    { value: ' – ', label: 'Dash –', trust: 0.96 },
    { value: ' - ', label: 'Dash -', trust: 0.95 },
    { value: '|', label: '|', trust: 0.93 },
    { value: '=', label: '=', trust: 0.9 },
    { value: ': ', label: 'Colon', trust: 0.9 },
    { value: ';', label: 'Semicolon', trust: 0.86 },
    { value: ',', label: 'Comma', trust: 0.85 },
    { value: '-', label: 'Hyphen', trust: 0.7 }
  ];
  const ROWS = [{ value: '\n', label: 'New line' }, { value: ';', label: 'Semicolon' }, { value: '\n\n', label: 'Blank line' }];

  const times = (text, part) => text.split(part).length - 1;
  const filled = (list) => list.filter((s) => s.trim());

  // How well a separator fits: most lines have it, and most have it once.
  function fit(records, cell) {
    let some = 0;
    let once = 0;
    for (const record of records) {
      const n = times(record, cell);
      if (n && record.indexOf(cell) > 0) some++;
      if (n === 1) once++;
    }
    return { some: some / records.length, score: (some * 0.6 + once * 0.4) / records.length };
  }

  function bestCell(records, not) {
    const scored = CELLS.filter((c) => c.value !== not).map((c) => {
      const { some, score } = fit(records, c.value);
      // Lines without a tab are more lines of the definition before them.
      if (c.value === '\t' && some >= 0.15) return { value: c.value, some, score: 2 };
      return { value: c.value, some, score: score * c.trust };
    });
    return scored.reduce((a, b) => (b.score > a.score ? b : a));
  }

  // { cell, row, score }. A score under 0.5 means this is probably not a list.
  function detect(text) {
    text = text.slice(0, 200000).trim();
    const lines = filled(text.split('\n')).slice(0, 2000);
    if (!lines.length) return { cell: '\t', row: '\n', score: 0 };
    const byLine = bestCell(lines);
    const candidates = [{ row: '\n', ...byLine }];
    const tryRow = (row, needed) => {
      const records = filled(text.split(row)).slice(0, 2000);
      if (records.length < 2) return;
      const best = bestCell(records);
      if (best.some >= needed) candidates.unshift({ row, ...best });
    };
    // Lines that hold several cards each: a semicolon must be ending them.
    const inner = bestCell(lines, ';').value;
    const crowded = lines.filter((l) => l.includes(';') && times(l, inner) > 1).length > lines.length / 2;
    if (crowded) tryRow(';', 0.9);
    // Definitions of several lines, with a blank line between cards.
    if (byLine.some < 0.9 && byLine.value !== '\t') tryRow('\n\n', 0.9);
    // A custom mark such as #### or @@ that comes back again and again.
    const marks = new Map();
    for (const [mark] of text.matchAll(/([#*~|@$%^&+=_/\\<>])\1{1,7}/g)) marks.set(mark, (marks.get(mark) || 0) + 1);
    const [mark] = [...marks].filter(([m, n]) => n > 1 && !CELLS.some((c) => c.value === m)).sort((a, b) => b[1] - a[1])[0] || [];
    if (mark) tryRow(mark, 0.9);
    const { row, value, score } = candidates[0];
    return { cell: value, row, score };
  }

  // Cells of a file that may put "quotes" around text with separators in it.
  function quotedRows(text, cell) {
    const rows = [];
    let row = [];
    let at = 0;
    let nextCell = -2; // remembered, so that a long file is read once
    let nextLine = -2;
    const plainEnd = (from) => {
      if (nextCell !== -1 && nextCell < from) nextCell = text.indexOf(cell, from);
      if (nextLine !== -1 && nextLine < from) nextLine = text.indexOf('\n', from);
      return Math.min(nextCell < 0 ? text.length : nextCell, nextLine < 0 ? text.length : nextLine);
    };
    while (at <= text.length) {
      let value;
      if (text[at] === '"') {
        value = '';
        at++;
        for (;;) {
          const quote = text.indexOf('"', at);
          if (quote < 0) { value += text.slice(at); at = text.length; break; }
          value += text.slice(at, quote);
          at = quote + 1;
          if (text[at] !== '"') break;
          value += '"';
          at++;
        }
        const end = plainEnd(at);
        value += text.slice(at, end);
        at = end;
      } else {
        const end = plainEnd(at);
        value = text.slice(at, end);
        at = end;
      }
      row.push(value);
      if (at >= text.length) { rows.push(row); break; }
      if (text.startsWith(cell, at)) at += cell.length;
      else { rows.push(row); row = []; at++; }
    }
    return rows.filter((r) => r.some((c) => c.trim()));
  }

  const HEADERS = /^(term|front|question|word|prompt|q)$/i;
  const BACKS = /^(definition|back|answer|meaning|translation|a)$/i;

  // text -> { drafts, joined }. joined = lines added to the definition above.
  function parse(text, { cell, row, quotes }) {
    const drafts = [];
    let joined = 0;
    if (quotes) {
      for (const [front, back = '', ...more] of quotedRows(text, cell)) {
        drafts.push({ front: front.trim(), back: [back, ...more].map((s) => s.trim()).filter(Boolean).join('\n') });
      }
    } else {
      let blank = '';
      for (const record of text.split(row)) {
        if (!record.trim()) { if (row === '\n') blank += '\n'; continue; }
        const at = record.indexOf(cell);
        const front = at < 0 ? '' : record.slice(0, at).trim();
        if (front) drafts.push({ front, back: record.slice(at + cell.length).trim() });
        else if (drafts.length) {
          const last = drafts.at(-1);
          const more = at < 0 ? record : record.slice(at + cell.length);
          last.back += `${/\n/.test(row) ? `\n${blank}` : row}${/\n/.test(row) ? more.trim() : more.trimEnd()}`;
          joined++;
        } else drafts.push({ front: record.trim(), back: '' });
        blank = '';
      }
    }
    if (drafts.length > 1 && HEADERS.test(drafts[0].front) && BACKS.test(drafts[0].back.split('\n')[0])) drafts.shift();
    return { drafts, joined };
  }

  // Anki's text export starts with lines such as "#separator:tab".
  const isAnki = (text) => /^\uFEFF?#(separator|html|columns|notetype|deck|tags|guid)\b[^\n]*:/i.test(text);

  function parseAnki(text) {
    const settings = {};
    let at = 0;
    for (const m of text.matchAll(/#([a-z ]+):([^\n]*)\n/gy)) { settings[m[1].trim()] = m[2].trim(); at = m.index + m[0].length; }
    const names = { tab: '\t', comma: ',', semicolon: ';', space: ' ', pipe: '|', colon: ':' };
    const separator = settings.separator || 'tab';
    const cell = names[separator.toLowerCase()] || separator[0] || '\t';
    const column = (name) => Number(settings[`${name} column`]) || 0;
    const special = ['guid', 'notetype', 'deck', 'tags'].map(column).filter(Boolean);
    const result = { drafts: [], skipped: {}, name: settings.deck || '' };
    const clean = (value) => (settings.html === 'true' ? BT.htmlToText(value, result.skipped) : value.trim());
    for (const row of quotedRows(text.slice(at), cell)) {
      const fields = row.filter((_v, i) => !special.includes(i + 1));
      const type = row[column('notetype') - 1] || '';
      const [deck, ...topic] = (row[column('deck') - 1] || settings.deck || '').split('::');
      const place = { deck, topic: topic.join(' › ') };
      const numbers = [...new Set([...fields[0].matchAll(/\{\{c(\d{1,3})::/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
      const rest = fields.slice(1).filter((v) => v.trim());
      if (numbers.length) {
        for (const n of numbers) {
          const back = [BT.anki.cloze(fields[0], n, true), ...rest];
          result.drafts.push({ front: clean(BT.anki.cloze(fields[0], n, false)), back: back.map(clean).join('\n'), ...place });
        }
        continue;
      }
      const front = clean(fields[0]);
      const back = rest.map(clean).filter(Boolean).join('\n');
      result.drafts.push({ front, back, ...place });
      if (/\(and reversed card\)/i.test(type)) result.drafts.push({ front: clean(fields[1] || ''), back: front, ...place });
    }
    return result;
  }

  BT.delimited = { CELLS, ROWS, detect, parse, isAnki, parseAnki };
})(globalThis.BrainTease = globalThis.BrainTease || {});
