// Reads single files out of a zip without loading the rest, so a deck with a
// gigabyte of media costs no more than its text. Works on a Blob or File.
(function (BT) {
  const MB = 1024 * 1024;
  const fail = (message) => { throw new BT.ImportError(message); };

  async function bytes(blob, from, to) {
    return new Uint8Array(await blob.slice(from, to).arrayBuffer());
  }

  // Collects a stream, and stops as soon as it is larger than promised to anyone.
  async function collect(stream, limit) {
    const reader = stream.getReader();
    const parts = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        reader.cancel().catch(() => {});
        fail(`Too large: it unpacks to more than ${Math.round(limit / MB)} MB.`);
      }
      parts.push(value);
    }
    const all = new Uint8Array(size);
    let at = 0;
    for (const part of parts) { all.set(part, at); at += part.length; }
    return all;
  }

  async function open(blob) {
    const start = Math.max(0, blob.size - 65557);
    const tail = await bytes(blob, start, blob.size);
    const view = new DataView(tail.buffer);
    let end = tail.length - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) fail('Not a complete Anki file. Try exporting it again.');
    const count = view.getUint16(end + 10, true);
    const size = view.getUint32(end + 12, true);
    const offset = view.getUint32(end + 16, true);
    if (offset === 0xffffffff || count === 0xffff) fail('Too large: export one deck instead of everything.');
    if (size > 32 * MB || offset + size > blob.size) fail('Damaged file. Try exporting it again.');

    const dir = await bytes(blob, offset, offset + size);
    const dirView = new DataView(dir.buffer);
    const entries = new Map();
    for (let i = 0, at = 0; i < count && at + 46 <= dir.length; i++) {
      if (dirView.getUint32(at, true) !== 0x02014b50) fail('Damaged file. Try exporting it again.');
      const nameLength = dirView.getUint16(at + 28, true);
      const name = new TextDecoder().decode(dir.subarray(at + 46, at + 46 + nameLength));
      entries.set(name, {
        encrypted: !!(dirView.getUint16(at + 8, true) & 1),
        method: dirView.getUint16(at + 10, true),
        packed: dirView.getUint32(at + 20, true),
        offset: dirView.getUint32(at + 42, true)
      });
      at += 46 + nameLength + dirView.getUint16(at + 30, true) + dirView.getUint16(at + 32, true);
    }

    return {
      names: [...entries.keys()],
      has: (name) => entries.has(name),
      async read(name, limit) {
        const { encrypted, method, packed, offset: at } = entries.get(name);
        if (encrypted) fail('Password-protected files are not supported.');
        if (packed > limit) fail(`Too large: more than ${Math.round(limit / MB)} MB of text.`);
        const head = await bytes(blob, at, at + 30);
        const headView = new DataView(head.buffer);
        if (head.length < 30 || headView.getUint32(0, true) !== 0x04034b50) fail('Damaged file. Try exporting it again.');
        const from = at + 30 + headView.getUint16(26, true) + headView.getUint16(28, true);
        const data = blob.slice(from, from + packed);
        if (method === 0) return new Uint8Array(await data.arrayBuffer());
        if (method !== 8) fail('Damaged file. Try exporting it again.');
        try {
          return await collect(data.stream().pipeThrough(new DecompressionStream('deflate-raw')), limit);
        } catch (error) {
          throw error instanceof BT.ImportError ? error : new BT.ImportError('Damaged file. Try exporting it again.');
        }
      }
    };
  }

  // The memory a Zstandard file asks for before its first byte comes out.
  function zstdWindow(data) {
    const flags = data[4];
    if (!(flags & 32)) return 2 ** (10 + (data[5] >> 3)) * (1 + (data[5] & 7) / 8);
    const at = 5 + [0, 1, 2, 4][flags & 3];
    const size = [1, 2, 4, 8][flags >> 6];
    let value = 0;
    for (let i = size - 1; i >= 0; i--) value = value * 256 + (data[at + i] || 0);
    return value;
  }

  // Zstandard, for the newer Anki files, with the same limit.
  function unzstd(data, limit) {
    if (zstdWindow(data) > limit) fail(`Too large: it unpacks to more than ${Math.round(limit / MB)} MB.`);
    const parts = [];
    let size = 0;
    const stream = new globalThis.fzstd.Decompress((chunk) => {
      size += chunk.length;
      if (size > limit) fail(`Too large: it unpacks to more than ${Math.round(limit / MB)} MB.`);
      parts.push(chunk.slice());
    });
    try {
      const STEP = 64 * 1024;
      for (let at = 0; at < data.length; at += STEP) stream.push(data.subarray(at, at + STEP), at + STEP >= data.length);
    } catch (error) {
      throw error instanceof BT.ImportError ? error : new BT.ImportError('Damaged file. Try exporting it again.');
    }
    const all = new Uint8Array(size);
    let at = 0;
    for (const part of parts) { all.set(part, at); at += part.length; }
    return all;
  }

  // An error whose message is meant for the user.
  BT.ImportError = class ImportError extends Error {};
  BT.zip = { open, unzstd };
})(globalThis.BrainTease = globalThis.BrainTease || {});
