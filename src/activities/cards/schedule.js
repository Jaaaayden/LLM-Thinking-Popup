// Spaced repetition in boxes. "Got it" moves a card up a box, and each box
// waits longer; "Again" sends it back to the start and shows it once more soon.
// schedule = { [card key]: { box, due } }, due in milliseconds.
(function (BT) {
  const DAYS = [1, 3, 7, 16, 35, 90];
  const AGAIN_MS = 60 * 1000;
  // Nothing else due: show a missed card that is due this soon right away. Not one you knew: near midnight
  // tomorrow is this soon as well.
  const AHEAD_MS = 10 * 60 * 1000;

  function grade(entry, good, now) {
    if (!good) return { box: -1, due: now + AGAIN_MS };
    const box = Math.min((entry?.box ?? -1) + 1, DAYS.length - 1);
    const date = new Date(now);
    // Due from the start of that day, so evening reviews do not drift later.
    return { box, due: new Date(date.getFullYear(), date.getMonth(), date.getDate() + DAYS[box]).getTime() };
  }

  // The card to show now, or null, and what is waiting.
  function plan(cards, schedule, now) {
    const seen = cards.filter((c) => schedule[c.key]).sort((a, b) => schedule[a.key].due - schedule[b.key].due);
    const due = seen.filter((c) => schedule[c.key].due <= now);
    const fresh = cards.filter((c) => !schedule[c.key]);
    const soon = seen.find((c) => schedule[c.key].box < 0 && schedule[c.key].due <= now + AHEAD_MS);
    return {
      card: due[0] || fresh[0] || soon || null,
      due: due.length,
      fresh: fresh.length,
      nextDue: seen.length ? schedule[seen[0].key].due : null
    };
  }

  BT.schedule = { DAYS, grade, plan };
})(globalThis.BrainTease = globalThis.BrainTease || {});
