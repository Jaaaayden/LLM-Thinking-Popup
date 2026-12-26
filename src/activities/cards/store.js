// The user's notes and the schedule, on this computer only.
(function (BT) {
  const DECKS = 'decks'; // [{ id, name, text }]
  const SCHEDULE = 'cardSchedule';

  const read = async (key, empty) => (await chrome.storage.local.get([key]))[key] || empty;

  BT.decks = {
    KEY: DECKS,
    all: () => read(DECKS, []),
    save: (decks) => chrome.storage.local.set({ [DECKS]: decks }),
    schedule: () => read(SCHEDULE, {}),
    async grade(key, good) {
      const schedule = await read(SCHEDULE, {});
      const next = { ...schedule, [key]: BT.schedule.grade(schedule[key], good, Date.now()) };
      await chrome.storage.local.set({ [SCHEDULE]: next });
      return next;
    }
  };
})(globalThis.BrainTease = globalThis.BrainTease || {});
