// Turns a flickering "busy" signal into one start and one end per reply.
//   update(true/false)  call as often as you like
//   sent()              call when the user sends a prompt
// onStart fires once busy has lasted for the delay, onReady once a started
// reply has been quiet for the debounce, and onStale at most once, when a sent
// prompt never made the page busy.
(function (BT) {
  class WaitTracker {
    constructor({ delayMs = () => 3000, debounceMs = 800, staleMs = 10000, clock, onStart, onReady, onStale }) {
      Object.assign(this, { delayMs, debounceMs, staleMs, onStart, onReady, onStale });
      this.clock = clock || {
        setTimeout: (...args) => setTimeout(...args),
        clearTimeout: (id) => clearTimeout(id)
      };
      this.phase = 'idle'; // idle -> waiting (delay running) -> started
      this.busy = false;
      this.delayOver = false;
      this.everBusy = false;
      this.reportedStale = false;
      this.startTimer = this.endTimer = this.staleTimer = null;
    }

    update(busy) {
      this.busy = busy;
      if (busy) {
        this.everBusy = true;
        this.clear('endTimer');
        this.clear('staleTimer');
        if (this.phase === 'idle') {
          this.phase = 'waiting';
          this.delayOver = false;
          this.startTimer = this.clock.setTimeout(() => {
            this.delayOver = true;
            // In a gap right now: start when it turns busy again, if it does.
            if (this.busy) this.start();
          }, this.delayMs());
        } else if (this.phase === 'waiting' && this.delayOver) {
          this.start();
        }
      } else if (this.phase !== 'idle' && !this.endTimer) {
        this.endTimer = this.clock.setTimeout(() => this.end(), this.debounceMs);
      }
    }

    start() {
      this.phase = 'started';
      this.onStart?.();
    }

    end() {
      const started = this.phase === 'started';
      this.clear('startTimer');
      this.clear('endTimer');
      this.phase = 'idle';
      if (started) this.onReady?.();
    }

    sent() {
      if (this.busy || this.everBusy || this.reportedStale) return;
      this.clear('staleTimer');
      this.staleTimer = this.clock.setTimeout(() => {
        this.reportedStale = true;
        this.onStale?.();
      }, this.staleMs);
    }

    clear(name) {
      if (this[name] !== null) this.clock.clearTimeout(this[name]);
      this[name] = null;
    }
  }

  BT.WaitTracker = WaitTracker;
})(globalThis.BrainTease = globalThis.BrainTease || {});
