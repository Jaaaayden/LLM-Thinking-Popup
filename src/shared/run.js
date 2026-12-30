// The run: chess puzzles solved one after another on one day, across waits. The other
// puzzles cannot go wrong, so they show times instead: see ramp.js. The functions down to `next` are pure.
//   run = { streak, best, day, marks: [{ how, ms, game }, ...] latest last }
//   how: 'clean'  solved: the streak grows
//        'helped' solved with one hint or one mistake: the streak stays
//        'miss'   the second one: the streak starts again, once per puzzle
// Closing the card, skipping, or an answer that arrives cost nothing.
(function (BT) {
  const KEY = 'run';
  const MARKS = 40;
  const FIRST = [3, 5, 10]; // milestones; then every ten

  const empty = () => ({ streak: 0, best: 0, day: null, marks: [] });

  // A new day starts at none; only the best stays.
  const today = (run, day) => (run.day === day ? run : { ...run, day, streak: 0, marks: [] });

  // label: what stands under the mark, such as the rating
  function add(run, { how, ms = 0, game, label }, day) {
    const now = today(run, day);
    const streak = how === 'clean' ? now.streak + 1 : how === 'miss' ? 0 : now.streak;
    return { ...now, streak, best: Math.max(now.best, streak), marks: [...now.marks, { how, ms, game, label }].slice(-MARKS) };
  }

  const reached = (before, after) => (after.streak > before.streak && (FIRST.includes(after.streak) || after.streak % 10 === 0) ? after.streak : 0);
  // The milestones on both sides of a streak: [last one or 0, next one].
  function around(streak) {
    if (streak >= 10) return [Math.floor(streak / 10) * 10, (Math.floor(streak / 10) + 1) * 10];
    const next = FIRST.find((m) => m > streak);
    return [FIRST[FIRST.indexOf(next) - 1] || 0, next];
  }

  const day = () => BT.stats.dayKey(new Date());
  // Until 1.5 every puzzle counted: those marks are left out.
  const load = async () => {
    const run = today({ ...empty(), ...(await chrome.storage.local.get([KEY]))[KEY] }, day());
    return { ...run, marks: run.marks.filter(({ game }) => !game || game === 'chess') };
  };

  // One at a time, so that two quick results cannot overwrite each other.
  let queue = Promise.resolve();
  function record(result) {
    queue = queue.catch(() => {}).then(async () => {
      const before = await load();
      const after = add(before, result, day());
      await chrome.storage.local.set({ [KEY]: after });
      return { before, after, milestone: reached(before, after) };
    });
    return queue;
  }

  BT.run = { KEY, empty, today, add, reached, around, load, record };
})(globalThis.BrainTease = globalThis.BrainTease || {});
