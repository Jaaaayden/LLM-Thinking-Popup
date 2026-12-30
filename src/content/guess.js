// A last resort for a site whose busy selectors have all stopped matching.
// It needs no selector: a prompt was sent when the message box had text and is
// empty right after Enter or a click, and the answer is being written while the
// page's text keeps growing. Off for good once any busy selector has matched.
// Only lengths are looked at, never what the text says.
(function (BT) {
  const EMPTIED_MS = 3000; // the box must be empty this soon after sending
  const PATIENCE_MS = 1500; // a selector gets this long to match first
  const THINKING_MS = 45000; // nothing written yet
  const PAUSE_MS = 4000; // no new text for this long: it is finished
  const MEASURE_MS = 500;
  const STALE_MS = 10000; // by now it is surely the selectors, not a slow site

  const length = (box) => (box.value ?? box.textContent).trim().length;

  class Guess {
    constructor({ now = () => Date.now(), size, onStale }) {
      Object.assign(this, { now, size, onStale });
      this.off = false;
      this.box = null;
      this.sentAt = null; // a prompt went out
      this.told = false;
    }

    // Another chat is on screen: what was sent does not count there.
    reset() { this.box = this.sentAt = null; }

    // Call on Enter in the box, or on a click on any button near it.
    trySend(box) {
      if (this.off || !length(box)) return;
      this.box = box;
      this.triedAt = this.now();
    }

    // -> true while it believes that an answer is on its way
    isBusy(selectorMatches) {
      if (selectorMatches) this.off = true;
      if (this.off) return false;
      const now = this.now();
      if (this.box) {
        if (now - this.triedAt > EMPTIED_MS) this.box = null;
        else if (!this.box.isConnected || !length(this.box)) {
          this.box = null;
          this.sentAt = this.changedAt = this.measuredAt = now;
          this.last = this.size();
          this.growths = 0;
        }
      }
      if (this.sentAt === null || now - this.sentAt < PATIENCE_MS) return false;
      if (!this.told && now - this.sentAt >= STALE_MS) {
        this.told = true;
        this.onStale?.();
      }
      if (now - this.measuredAt >= MEASURE_MS) {
        const size = this.size();
        if (size > this.last) { this.growths++; this.changedAt = now; }
        this.last = size;
        this.measuredAt = now;
      }
      // The user's own message also makes the page grow, once or twice.
      const writing = this.growths >= 3;
      if (now - (writing ? this.changedAt : this.sentAt) > (writing ? PAUSE_MS : THINKING_MS)) this.sentAt = null;
      return this.sentAt !== null;
    }
  }

  BT.Guess = Guess;
})(globalThis.BrainTease = globalThis.BrainTease || {});
