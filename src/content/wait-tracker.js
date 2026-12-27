// Turns the flickering signs on a chat page into the stage of the current wait:
//
//   idle       nothing is going on
//   answering  the AI is thinking or writing
//   question   the AI cannot go on without the user
//   ready      the answer is there
//
// update(signal) takes what the page shows now, as often as you like:
//   'busy'     the AI is working
//   'asking'   a question card or permission prompt is up (wins over busy)
//   'quiet'    neither
// moved() says that the user went to another chat.
//
// A change must hold for a moment before it counts; steps() has the times.
// onStage(stage, { from, left }) fires on every change. `left` means the wait
// ended because the user went to another chat, not because the answer came.
// onStart({ reply }) fires once `answering` has lasted for the start delay, so
// short replies show nothing. `reply` is the same number for as long as one
// reply lasts, also across a question card in the middle of it.
(function (BT) {
  const TIMES = {
    settle: 800, // gaps between two tools, or between thinking and writing
    ask: 300, // a card being drawn
    resume: 300, // a card being redrawn
    dismissed: 3000, // the card is gone and nothing happens
    moved: 2000 // a new chat gets its address while its first answer goes on
  };

  class WaitTracker {
    constructor({ delayMs = () => 3000, times, isQuestion = () => false, clock, onStart, onStage } = {}) {
      Object.assign(this, { delayMs, isQuestion, onStart, onStage, times: { ...TIMES, ...times } });
      this.clock = clock || {
        setTimeout: (...args) => setTimeout(...args),
        clearTimeout: (id) => clearTimeout(id)
      };
      this.stage = 'idle';
      this.signal = 'quiet';
      this.byText = false; // the question was read, so no card will go away
      this.reply = 0;
      this.delayOver = false;
      this.started = false;
      this.stepTimer = this.startTimer = this.movedTimer = null;
    }

    // What the signal leads to from this stage, and how long it must hold.
    step() {
      const { settle, ask, resume, dismissed } = this.times;
      const { stage, signal } = this;
      if (signal === 'asking') return stage === 'question' && !this.byText ? null : [ask, () => this.go('question')];
      if (signal === 'busy') {
        if (stage === 'answering') return null;
        return [stage === 'question' ? resume : 0, () => this.go('answering')];
      }
      if (stage === 'answering') return [settle, () => this.finish()];
      if (stage === 'question' && !this.byText) return [this.movedTimer ? settle : dismissed, () => this.finish()];
      return null;
    }

    update(signal) {
      if (signal === this.signal) return;
      this.signal = signal;
      this.plan();
      if (signal === 'busy') this.start();
    }

    plan() {
      this.clear('stepTimer');
      const step = this.step();
      if (!step) return;
      const [ms, run] = step;
      if (!ms) return run();
      this.stepTimer = this.clock.setTimeout(() => {
        this.stepTimer = null;
        run();
      }, ms);
    }

    finish() {
      if (this.movedTimer) return this.go('idle', { left: true });
      if (this.stage === 'answering' && this.isQuestion()) return this.go('question', { byText: true });
      this.go('ready');
    }

    go(stage, { left = false, byText = false } = {}) {
      const from = this.stage;
      const sameReply = from === 'question' && !this.byText;
      this.stage = stage;
      this.byText = byText;
      this.clear('startTimer');
      this.clear('movedTimer');
      if (from !== stage) this.onStage?.(stage, { from, left });
      if (stage === 'answering') {
        if (!sameReply) this.reply++;
        this.delayOver = this.started = false;
        this.startTimer = this.clock.setTimeout(() => {
          this.startTimer = null;
          this.delayOver = true;
          this.start();
        }, this.delayMs());
      }
      this.plan(); // the signal may already point further
    }

    // In a gap when the delay runs out, it starts once the page is busy again.
    start() {
      if (this.stage !== 'answering' || !this.delayOver || this.started || this.signal !== 'busy') return;
      this.started = true;
      this.onStart?.({ reply: this.reply });
    }

    moved() {
      if (this.stage === 'ready' || (this.stage === 'question' && this.byText)) return this.go('idle', { left: true });
      if (this.stage === 'idle') return;
      this.clear('movedTimer');
      this.movedTimer = this.clock.setTimeout(() => { this.movedTimer = null; }, this.times.moved);
      if (this.stage === 'question') this.plan();
    }

    clear(name) {
      if (this[name] !== null) this.clock.clearTimeout(this[name]);
      this[name] = null;
    }
  }

  BT.WaitTracker = WaitTracker;
})(globalThis.BrainTease = globalThis.BrainTease || {});
