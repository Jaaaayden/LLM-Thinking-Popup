// Solve counts, solve times and the day streak.
// The functions down to `average` are pure: stats in, new stats out.
(function (BT) {
  // The keys used before v2 hold wrong totals (time spent on the close button,
  // loading and waiting was counted as solving time), so they are not read.
  const KEY = 'statsV2';

  const empty = () => ({ solved: 0, timeMs: 0, best: 0, streak: 0, lastDay: null });

  // The user's own calendar day, not the UTC one.
  function dayKey(date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function dayBefore(date) {
    // Noon avoids the hour that daylight saving adds or removes.
    return dayKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1, 12));
  }

  // Marks today as active. Every activity shares one streak.
  function touchDay(stats, date) {
    const today = dayKey(date);
    if (stats.lastDay === today) return stats;
    const streak = stats.lastDay === dayBefore(date) ? stats.streak + 1 : 1;
    return { ...stats, streak, lastDay: today };
  }

  // The streak to show: a missed day ends it even before the next activity.
  function currentStreak(stats, date) {
    return stats.lastDay === dayKey(date) || stats.lastDay === dayBefore(date) ? stats.streak : 0;
  }

  function addSolve(stats, ms, solvedInSession) {
    return {
      ...stats,
      solved: stats.solved + 1,
      timeMs: stats.timeMs + ms,
      best: Math.max(stats.best, solvedInSession)
    };
  }

  const average = (stats) => (stats.solved ? Math.round(stats.timeMs / stats.solved) : 0);

  async function load() {
    const stored = await chrome.storage.local.get([KEY]);
    return { ...empty(), ...stored[KEY] };
  }

  // One update at a time, so that two quick solves cannot overwrite each other.
  let queue = Promise.resolve();
  function update(change) {
    queue = queue.catch(() => {}).then(async () => {
      const next = change(await load());
      await chrome.storage.local.set({ [KEY]: next });
      return next;
    });
    return queue;
  }

  const reset = () => chrome.storage.local.remove([KEY]);

  BT.stats = { KEY, empty, dayKey, dayBefore, touchDay, currentStreak, addSolve, average, load, update, reset };
})(globalThis.BrainTease = globalThis.BrainTease || {});
