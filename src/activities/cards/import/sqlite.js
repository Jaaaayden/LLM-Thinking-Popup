// Just enough SQLite to list the rows of a table in a finished database file.
// Read only, no SQL. The file is untrusted: every page is visited once and the
// bytes copied out are budgeted, so a file with loops in it fails quickly.
// Format: https://www.sqlite.org/fileformat2.html
(function (BT) {
  const bad = () => { throw new BT.ImportError('Damaged file. Try exporting it again.'); };

  function open(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 512 || new TextDecoder('latin1').decode(bytes.subarray(0, 15)) !== 'SQLite format 3') bad();
    const pageSize = view.getUint16(16) === 1 ? 65536 : view.getUint16(16);
    if (pageSize < 512 || pageSize & (pageSize - 1)) bad();
    const usable = pageSize - bytes[20];
    if (usable < 480) bad();
    const pages = Math.floor(bytes.length / pageSize);
    const text = new TextDecoder(['utf-8', 'utf-8', 'utf-16le', 'utf-16be'][view.getUint32(56)] || 'utf-8');
    let budget = bytes.length * 4 + 1e6;

    // [value, next position]. Beyond 2^53 the value is not exact, and not needed.
    function varint(at) {
      let value = 0;
      for (let i = 0; i < 8; i++) {
        const byte = bytes[at + i];
        if (byte === undefined) bad();
        if (byte < 128) return [value * 128 + byte, at + i + 1];
        value = value * 128 + (byte & 127);
      }
      return [value * 256 + bytes[at + 8], at + 9];
    }

    // The payload of a cell, put together from its overflow pages.
    function payload(at, size, index) {
      if ((budget -= size) < 0) bad();
      const max = index ? Math.floor((usable - 12) * 64 / 255) - 23 : usable - 35;
      if (size <= max) {
        if (at + size > bytes.length) bad();
        return bytes.subarray(at, at + size);
      }
      const min = Math.floor((usable - 12) * 32 / 255) - 23;
      const fit = min + (size - min) % (usable - 4);
      const local = fit <= max ? fit : min;
      const out = new Uint8Array(size);
      if (at + local + 4 > bytes.length) bad();
      out.set(bytes.subarray(at, at + local));
      let page = view.getUint32(at + local);
      for (let done = local; done < size;) {
        if (page < 1 || page > pages) bad();
        const from = (page - 1) * pageSize;
        const part = Math.min(usable - 4, size - done);
        out.set(bytes.subarray(from + 4, from + 4 + part), done);
        done += part;
        page = view.getUint32(from);
      }
      return out;
    }

    function record(data) {
      const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
      const small = (at) => { // a varint inside the record
        let value = 0;
        for (let i = 0; i < 9; i++) {
          const byte = data[at + i];
          if (byte === undefined) bad();
          value = value * 128 + (byte & 127);
          if (byte < 128) return [value, at + i + 1];
        }
        return bad();
      };
      let [headerSize, at] = small(0);
      let from = headerSize;
      const row = [];
      while (at < headerSize) {
        let type;
        [type, at] = small(at);
        const size = type >= 12 ? Math.floor((type - 12) / 2) : [0, 1, 2, 3, 4, 6, 8, 8, 0, 0, 0, 0][type];
        if (from + size > data.length) bad();
        if (type === 0) row.push(null);
        else if (type === 8 || type === 9) row.push(type - 8);
        else if (type === 7) row.push(dv.getFloat64(from));
        else if (type >= 12) row.push(type % 2 ? text.decode(data.subarray(from, from + size)) : data.subarray(from, from + size));
        else {
          let value = dv.getInt8(from);
          for (let i = 1; i < size; i++) value = value * 256 + data[from + i];
          row.push(value);
        }
        from += size;
      }
      return row;
    }

    // Calls back with (rowid, values) for every row under a root page, in order.
    function scan(root, onRow) {
      const seen = new Set();
      (function visit(page, depth) {
        if (page < 1 || page > pages || seen.has(page) || depth > 40) bad();
        seen.add(page);
        const start = (page - 1) * pageSize;
        const head = start + (page === 1 ? 100 : 0);
        const type = bytes[head];
        if (![2, 5, 10, 13].includes(type)) bad();
        const inner = type === 2 || type === 5;
        const index = type === 2 || type === 10;
        const cells = view.getUint16(head + 3);
        if (cells * 2 + 12 > pageSize) bad();
        for (let i = 0; i < cells; i++) {
          let at = start + view.getUint16(head + (inner ? 12 : 8) + i * 2);
          if (at + 4 > bytes.length) bad();
          if (inner) { visit(view.getUint32(at), depth + 1); at += 4; }
          if (inner && !index) continue; // only a key: the rows are in the leaves
          let size, rowid = null;
          [size, at] = varint(at);
          if (!index) [rowid, at] = varint(at);
          onRow(rowid, record(payload(at, size, index)));
        }
        if (inner) visit(view.getUint32(head + 8), depth + 1);
      })(root, 0);
    }

    const tables = new Map();
    scan(1, (_id, [type, name, , root, sql]) => { if (type === 'table') tables.set(name, { root, sql: String(sql) }); });

    // Column names from the CREATE TABLE text.
    function columns(sql) {
      const body = sql.replace(/--[^\n]*/g, '').replace(/^[^(]*\(/, '').replace(/\([^()]*\)/g, '');
      return body.split(',').map((part) => part.trim()).filter((part) => part && !/^(primary|unique|check|foreign|constraint)\b/i.test(part))
        .map((part) => ({ name: part.match(/^["'`[]?(\w*)/)[1].toLowerCase(), isId: /\binteger\b[\s\S]*\bprimary\s+key\b/i.test(part) }));
    }

    return {
      has: (name) => tables.has(name),
      // Rows as objects, for the columns asked for.
      each(name, wanted, onRow) {
        const table = tables.get(name);
        if (!table) bad();
        const all = columns(table.sql);
        const at = wanted.map((want) => all.findIndex((c) => c.name === want));
        if (at.includes(-1)) bad();
        scan(table.root, (rowid, values) => {
          onRow(Object.fromEntries(wanted.map((want, i) => {
            const value = values[at[i]];
            return [want, all[at[i]].isId && value === null && rowid !== null ? rowid : value ?? null];
          })));
        });
      }
    };
  }

  BT.sqlite = { open };
})(globalThis.BrainTease = globalThis.BrainTease || {});
