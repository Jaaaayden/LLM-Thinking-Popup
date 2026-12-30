// Time spent on a task. A gap with no input counts for two minutes at most, so
// a card left open over lunch does not ruin the average.
(function (BT) {
  class ActiveClock {
    constructor({ now = () => Date.now(), elapsed = 0, maxGapMs = 120000 } = {}) {
      Object.assign(this, { now, elapsed, maxGapMs });
      this.last = now(); // null while paused
    }

    read() {
      if (this.last === null) return this.elapsed;
      return this.elapsed + Math.min(this.now() - this.last, this.maxGapMs);
    }

    // Call on every input.
    touch() {
      this.elapsed = this.read();
      this.last = this.now();
    }

    pause() {
      this.elapsed = this.read();
      this.last = null;
    }

    resume() {
      if (this.last === null) this.last = this.now();
    }
  }

  BT.ActiveClock = ActiveClock;
})(globalThis.BrainTease = globalThis.BrainTease || {});
