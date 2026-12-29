// How hard the next puzzle is. The user picks a base in the popup; clean and
// quick solves lift it a step at a time, mistakes and hints let it down again.
// The functions down to `chess` are pure.
//   form = { lift, at, usual: { [step]: ms }, best: { [step]: ms }, day, today }
//   one per game. today: how many were solved on that day
(function (BT) {
  const KEY = 'form'; // { [game]: form }
  // From easy to hard. A name is what the game's generator knows it by.
  const STEPS = {
    sudoku: ['easy', 'easy2', 'medium', 'medium2', 'hard', 'hard2'],
    meander: ['easy', 'easy2', 'medium', 'medium2', 'hard'],
    parcels: ['easy', 'medium', 'hard']
  };
  const BASES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
  const MOST = 3; // steps above the base
  const LEAST = -1;
  const QUICK = 0.85; // of the user's own usual time at that step
  const SLOW = 1.6;
  const GAIN = { quick: 0.75, usual: 0.5, slow: 0.2 };
  const LOSS = { helped: 0.25, miss: 0.75 };
  const REST = 12 * 36e5; // after half a day it starts near the base again

  const empty = () => ({ lift: 0, at: 0, usual: {}, best: {}, day: null, today: 0 });
  const onDay = (form, day) => (form.day === day ? form : { ...form, day, today: 0 });
  const within = (n, low, high) => Math.min(high, Math.max(low, n));

  // The step to play now. raised: how many steps that is above the base.
  function step(game, base, form, on = true) {
    const steps = STEPS[game];
    const from = Math.max(0, steps.indexOf(base));
    const at = within(from + (on ? Math.floor(form.lift + 1e-9) : 0), 0, steps.length - 1);
    return { step: steps[at], raised: at - from };
  }

  // The form after one puzzle. how: see run.js
  function after(form, { how, ms, step: at }, now, day = null) {
    const usual = form.usual[at];
    const pace = !usual ? 'usual' : ms < usual * QUICK ? 'quick' : ms > usual * SLOW ? 'slow' : 'usual';
    const rested = now - form.at > REST ? form.lift / 2 : form.lift;
    const best = how === 'clean' && ms && !(form.best?.[at] <= ms) ? { ...form.best, [at]: ms } : form.best;
    return {
      ...onDay(form, day),
      best,
      today: onDay(form, day).today + (how === 'miss' ? 0 : 1),
      lift: within(rested + (how === 'clean' ? GAIN[pace] : -LOSS[how]), LEAST, MOST),
      at: now,
      usual: how === 'miss' && !ms ? form.usual : { ...form.usual, [at]: Math.round(usual ? usual * 0.7 + ms * 0.3 : ms) }
    };
  }

  // Chess has a rating for every puzzle, so there the streak is worth points:
  // from the third in a row on, up to 200.
  const chess = (streak) => within((streak - 2) * 20, 0, 200);

  const day = () => BT.stats.dayKey(new Date());
  const load = async (game) => onDay({ ...empty(), ...(await chrome.storage.local.get([KEY]))[KEY]?.[game] }, day());
  let queue = Promise.resolve();
  function record(game, result) {
    queue = queue.catch(() => {}).then(async () => {
      const all = (await chrome.storage.local.get([KEY]))[KEY] || {};
      const form = after({ ...empty(), ...all[game] }, result, Date.now(), day());
      await chrome.storage.local.set({ [KEY]: { ...all, [game]: form } });
      return form;
    });
    return queue;
  }
  // A new base starts from there.
  const reset = (game) => {
    queue = queue.catch(() => {}).then(async () => {
      const all = (await chrome.storage.local.get([KEY]))[KEY] || {};
      if (all[game]) await chrome.storage.local.set({ [KEY]: { ...all, [game]: { ...all[game], lift: 0 } } });
    });
    return queue;
  };

  BT.ramp = { KEY, STEPS, BASES, empty, step, after, chess, load, record, reset };
})(globalThis.BrainTease = globalThis.BrainTease || {});
