// chrome.storage.local in memory, and a fetch that answers from a list.
module.exports = function fakeChrome() {
  const data = {};
  globalThis.chrome = {
    runtime: { getURL: (file) => file },
    storage: { local: {
      get: async (keys) => Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, structuredClone(data[k])])),
      set: async (values) => { Object.assign(data, structuredClone(values)); },
      remove: async (keys) => { for (const key of keys) delete data[key]; }
    } }
  };
  return data;
};
