// How hard the next puzzle is. The user picks where to start; from there one
// rule holds for every game: NEED clean ones in a row go a step up, and quick
// ones count twice. A mistake or hint starts the count again, and two such in a
// row go a step down. The functions down to `chess` are pure.
//   form = { up, points, helps, at, usual: { [step]: ms }, best: { [step]: ms }, day, today }
//   one per game. up: steps from the start; points: of NEED, towards the next;
//   helps: how many in a row needed help;
//   today: how many were solved on that day. Chess has { pace, usual: ms } instead.
(function (BT) {
  const KEY = 'form'; // { [game]: form }
  // From easy to hard. A name is what the game's generator knows it by.
  const STEPS = {
    sudoku: ['easy', 'easy2', 'medium', 'medium2', 'hard', 'hard2'],
    meander: ['easy', 'easy2', 'medium', 'medium2', 'hard'],
    parcels: ['easy', 'medium', 'hard']
  };
  const BASES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
  const NAMES = { ...BASES, easy2: 'Easy +', medium2: 'Medium +', hard2: 'Hard +' };
  const NEED = 3;
  const LEAST = -1; // steps below the start
  const QUICK = 0.75; // of the user's own usual time at that step
  const SLOW = 1.6;
  const REST = 12 * 36e5; // after half a day it starts near the start again

  const empty = () => ({ up: 0, points: 0, helps: 0, at: 0, usual: {}, best: {}, day: null, today: 0 });
  // Until 1.7 there was one number, `lift`, with the part of a step behind the point.
  const known = ({ lift, ...form }) => ({ ...empty(), ...(lift === undefined ? {} : { up: Math.floor(lift + 1e-9) }), ...form });
  const onDay = (form, day) => (form.day === day ? form : { ...form, day, today: 0 });
  const rested = (form, now) => (now - form.at > REST ? { ...form, up: Math.trunc(form.up / 2), points: 0, helps: 0 } : form);
  const within = (n, low, high) => Math.min(high, Math.max(low, n));
  const paceOf = (ms, usual) => (!usual ? 'usual' : ms < usual * QUICK ? 'quick' : ms > usual * SLOW ? 'slow' : 'usual');
  const mean = (usual, ms) => Math.round(usual ? usual * 0.7 + ms * 0.3 : ms);

  // The step to play now. raised: how many steps that is from the start. next:
  // the one after it, or null; left: how many in a row that takes.
  function step(game, base, form, on = true) {
    const steps = STEPS[game];
    const from = Math.max(0, steps.indexOf(base));
    const at = within(from + (on ? form.up : 0), 0, steps.length - 1);
    return { step: steps[at], raised: at - from, next: steps[at + 1] || null, left: NEED - form.points };
  }

  // The form after one puzzle. how: see run.js. first, last: there is no easier, or no harder step.
  function after(before, { how, ms, step: at, first = false, last = false }, now, day = null) {
    const form = rested(known(before), now);
    const usual = form.usual[at];
    let { up, points, helps } = form;
    if (how === 'clean') {
      helps = 0;
      points += paceOf(ms, usual) === 'quick' ? 2 : 1;
      if (last) points = Math.min(points, NEED - 1);
      else if (points >= NEED) [up, points] = [up + 1, 0];
    } else {
      points = 0;
      helps++;
      if (how === 'miss' || helps >= 2) [up, helps] = [first ? up : Math.max(LEAST, up - 1), 0];
    }
    const best = how === 'clean' && ms && !(form.best[at] <= ms) ? { ...form.best, [at]: ms } : form.best;
    return {
      ...onDay(form, day),
      up,
      points,
      helps,
      best,
      today: onDay(form, day).today + (how === 'miss' ? 0 : 1),
      at: now,
      usual: how === 'miss' && !ms ? form.usual : { ...form.usual, [at]: mean(usual, ms) }
    };
  }

  // Chess has a rating for every puzzle, so there the next one moves by points:
  // 20 for each in a row from the third on, up to 200, and 40 for each quick one,
  // up to 120. Slow ones take 40 off.
  const chess = (streak, { pace = 0 } = {}) => {
    const row = within((streak - 2) * 20, 0, 200);
    return { row, pace: pace * 40, all: row + pace * 40 };
  };
  // form: chess's; ms: for each move of the user. -> the form, with `last`: 'quick', 'slow' or 'usual'
  function chessAfter({ pace = 0, usual = 0 } = {}, clean, ms) {
    if (!clean) return { pace: Math.min(0, pace), usual, last: 'usual' };
    const last = paceOf(ms, usual);
    // It has the sign of the last one, so what the card says about that one is true.
    const next = { quick: Math.max(0, pace) + 1, slow: Math.min(0, pace) - 1, usual: pace - Math.sign(pace) }[last];
    return { pace: within(next, -3, 3), usual: mean(usual, ms), last };
  }

  const day = () => BT.stats.dayKey(new Date());
  const load = async (game) => onDay(rested(known((await chrome.storage.local.get([KEY]))[KEY]?.[game] || {}), Date.now()), day());
  let queue = Promise.resolve();
  function change(game, make) {
    queue = queue.catch(() => {}).then(async () => {
      const all = (await chrome.storage.local.get([KEY]))[KEY] || {};
      const form = make(all[game]);
      if (form) await chrome.storage.local.set({ [KEY]: { ...all, [game]: form } });
      return form;
    });
    return queue;
  }
  function record(game, result) {
    const steps = STEPS[game];
    const ends = { first: result.step === steps[0], last: result.step === steps.at(-1) };
    return change(game, (form) => after(form || {}, { ...result, ...ends }, Date.now(), day()));
  }
  const recordChess = (clean, ms) => change('chess', (form) => chessAfter(form, clean, ms));
  const loadChess = async () => (await chrome.storage.local.get([KEY]))[KEY]?.chess || {};
  // Another start: from there again.
  const reset = (game) => change(game, (form) => form && { ...known(form), up: 0, points: 0, helps: 0 });

  BT.ramp = { KEY, STEPS, BASES, NAMES, NEED, empty, step, after, chess, chessAfter, load, record, recordChess, loadChess, reset };
})(globalThis.BrainTease = globalThis.BrainTease || {});
