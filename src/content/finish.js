// Decides when the card closes by itself, and what its header says.
//
// Progress in the activity:
//   fresh    nothing begun since the last one ended
//   started  in the middle of a puzzle, card or video
//   done     one has just ended
// Once the answer is ready, fresh and done close after a moment and started
// waits, however long it takes. Without onReady 'close' nothing closes.
(function (BT) {
  const FRESH_MS = 2500; // time to begin, or to see why it closes
  const DONE_MS = 1500; // time to see "Solved"
  const HIDDEN_MS = 500; // the moment only counts while the tab is seen

  class Finish {
    constructor({ closes, onClose, onChange, isHidden = () => false, clock }) {
      Object.assign(this, { closes, onClose, onChange, isHidden });
      this.clock = clock || { setTimeout: (...args) => setTimeout(...args), clearTimeout: (id) => clearTimeout(id) };
      this.over = false; // the wait is over
      this.progress = 'fresh';
      this.timer = null;
    }

    reset() {
      this.over = false;
      this.set('fresh');
    }

    // The wait goes on, or is over.
    waiting() {
      this.over = false;
      this.set(this.progress === 'done' ? 'fresh' : this.progress);
    }
    ready() {
      this.over = true;
      this.set(this.progress);
    }

    // Any key press or click in the activity. Right after the end it is a stray
    // one: going on with another needs started().
    touched() { if (this.progress === 'fresh') this.set('started'); }
    started() { this.set('started'); }
    finished() { this.set(this.over ? 'done' : 'fresh'); }
    // The pointer moves over the card: somebody is about to use it.
    noticed() { if (this.progress === 'fresh') this.plan(); }

    set(progress) {
      this.progress = progress;
      this.plan();
      this.onChange?.();
    }

    get closing() { return this.timer !== null; }

    plan(ms = this.progress === 'done' ? DONE_MS : FRESH_MS) {
      this.stop();
      if (!this.over || this.progress === 'started' || !this.closes()) return;
      this.timer = this.clock.setTimeout(() => {
        this.timer = null;
        if (this.isHidden()) return this.plan(this.progress === 'done' ? DONE_MS : HIDDEN_MS);
        this.onClose();
      }, ms);
    }

    stop() {
      if (this.timer !== null) this.clock.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  // -> { tone, title, note }
  function cardMessage({ stage, asking, closing, closes, unit, site }) {
    if (asking) return { tone: 'close', title: 'Close it?', note: 'Esc again closes' };
    if (stage === 'question') return { tone: 'ask', title: 'Question for you', note: unit ? `Your ${unit} is paused` : 'Paused' };
    if (stage === 'answering') return { tone: '', title: 'BrainTease', note: `${site} is answering` };
    if (stage === 'ready') {
      const note = !closes ? 'Stays open' : closing ? 'Closing' : `Closes after this ${unit || 'one'}`;
      return { tone: 'ready', title: 'Answer ready', note };
    }
    return { tone: '', title: 'BrainTease', note: '' };
  }

  Object.assign(BT, { Finish, cardMessage });
})(globalThis.BrainTease = globalThis.BrainTease || {});
