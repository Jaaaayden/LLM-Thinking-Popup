// chrome.storage.local in memory. Copies in and out, as the real one does.
module.exports = function fakeStorage() {
  let data = {};
  const size = (key) => key.length + Buffer.byteLength(JSON.stringify(data[key]));
  const local = {
    writes: 0,
    async get(keys) { return structuredClone(Object.fromEntries((keys ? [].concat(keys) : Object.keys(data)).filter((k) => k in data).map((k) => [k, data[k]]))); },
    async set(values) { local.writes++; Object.assign(data, JSON.parse(JSON.stringify(values))); },
    async remove(keys) { for (const k of [].concat(keys)) delete data[k]; },
    async getBytesInUse(keys) { return (keys ? [].concat(keys) : Object.keys(data)).filter((k) => k in data).reduce((n, k) => n + size(k), 0); },
    clear() { data = {}; }
  };
  globalThis.chrome = { ...globalThis.chrome, storage: { ...globalThis.chrome?.storage, local } };
  return local;
};
