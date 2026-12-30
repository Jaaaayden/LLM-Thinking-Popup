// The run: chess puzzles solved one after another on one day, across waits. The other
// puzzles cannot go wrong, so they show times instead: see ramp.js. The functions down to `next` are pure.
//   run = { streak, best, day, strict, marks: [{ how, ms, game, label, mistakes, hints, key }, ...] latest last }
//   how: 'clean'  solved without a mistake or a hint: the streak grows
//        'helped' one mistake or hint: the streak starts again
//        'miss'   more than one
//   ms is 0 until it is solved. key: the same puzzle again, with more to say.
// Closing the card, skipping, or an answer that arrives cost nothing.
(function (BT) {
  const KEY = 'run';
  const MARKS = 40;
  const FIRST = [3, 5, 10]; // milestones; then every ten

  const empty = () => ({ streak: 0, best: 0, day: null, strict: true, marks: [] });

  // A new day starts at none; only the best stays.
  const today = (run, day) => (run.day === day ? run : { ...run, day, streak: 0, marks: [] });

  // label: what stands under the mark, such as the rating
  function add(run, { how, ms = 0, game, label, mistakes = 0, hints = 0, key }, day) {
    const now = today(run, day);
    const mark = { how, ms, game, label, mistakes, hints, key };
    if (key && now.marks.some((m) => m.key === key)) return { ...now, marks: now.marks.map((m) => (m.key === key ? mark : m)) };
    const streak = how === 'clean' ? now.streak + 1 : 0;
    return { ...now, streak, best: Math.max(now.best, streak), marks: [...now.marks, mark].slice(-MARKS) };
  }

  // Until 1.7 one mistake or hint kept the streak. Counts such a run again; a
  // best from before these marks stays.
  function recount(run) {
    let [old, oldBest, streak, best] = [0, 0, 0, 0];
    for (const { how } of run.marks) {
      old = how === 'clean' ? old + 1 : how === 'miss' ? 0 : old;
      streak = how === 'clean' ? streak + 1 : 0;
      oldBest = Math.max(oldBest, old);
      best = Math.max(best, streak);
    }
    return {
      ...run, strict: true,
      streak: run.marks.every(({ how }) => how === 'clean') ? run.streak : streak,
      best: run.best > oldBest ? run.best : best
    };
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
    const { [KEY]: saved } = await chrome.storage.local.get([KEY]);
    const run = { ...empty(), ...saved };
    run.marks = run.marks.filter(({ game }) => !game || game === 'chess');
    return today(saved && !saved.strict ? recount(run) : run, day());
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

  BT.run = { KEY, empty, today, add, recount, reached, around, load, record };
})(globalThis.BrainTease = globalThis.BrainTease || {});
