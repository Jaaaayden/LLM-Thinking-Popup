// A clock that only moves when a test says so.
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

function createClock(start = new Date(2026, 5, 15, 12).getTime()) {
  let time = start;
  let nextId = 1;
  const timers = new Map();

  const add = (fn, ms, every, args) => {
    timers.set(nextId, { fn: () => fn(...args), at: time + Math.max(0, ms || 0), every });
    return nextId++;
  };

  return {
    now: () => time,
    // Jumps without running what was due in between, like a laptop waking up.
    setNow(t) {
      for (const timer of timers.values()) timer.at = Math.max(timer.at, t);
      time = t;
    },
    setTimeout: (fn, ms, ...args) => add(fn, ms, null, args),
    setInterval: (fn, ms, ...args) => add(fn, ms, Math.max(1, ms || 0), args),
    clearTimeout: (id) => { timers.delete(id); },
    clearInterval: (id) => { timers.delete(id); },
    async tick(ms) {
      const end = time + ms;
      await flush();
      for (;;) {
        const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        const [id, timer] = due;
        time = Math.max(time, timer.at);
        if (timer.every) timer.at += timer.every; else timers.delete(id);
        timer.fn();
        await flush();
      }
      time = end;
      await flush();
    }
  };
}

module.exports = { createClock, flush };
