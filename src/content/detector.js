// Watches one chat page and reports waits. Knows nothing about what is shown.
(function (BT) {
  const POLL_MS = 500; // for changes a MutationObserver does not see
  const COALESCE_MS = 100; // a streaming reply changes the page many times a second

  class Detector {
    constructor(adapter, { onStart, onReady, delayMs }) {
      this.adapter = adapter;
      this.tracker = new BT.WaitTracker({
        delayMs,
        onStart,
        onReady,
        onStale: () => this.reportStale()
      });
      this.pending = null;
    }

    init() {
      this.observer = new MutationObserver(() => {
        if (this.pending === null) this.pending = setTimeout(() => this.look(), COALESCE_MS);
      });
      this.observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: BT.watchedAttributes(this.adapter)
      });
      this.poll = setInterval(() => this.look(), POLL_MS);
      document.addEventListener('keydown', (e) => this.onKey(e), true);
      document.addEventListener('click', (e) => this.onClick(e), true);
      this.look();
    }

    look() {
      clearTimeout(this.pending);
      this.pending = null;
      this.tracker.update(BT.isBusy(this.adapter, document));
    }

    // Only whether the box has text is looked at, never what it says.
    onKey(e) {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      const box = e.target.closest?.('textarea, [contenteditable="true"]');
      if (box && (box.value ?? box.textContent).trim()) this.tracker.sent();
    }

    onClick(e) {
      const button = e.target.closest?.(this.adapter.send.map((s) => s.selector).join(', '));
      if (button && !button.disabled) this.tracker.sent();
    }

    reportStale() {
      console.warn(`[BrainTease] adapter stale: a prompt was sent on ${this.adapter.host} but no busy selector ` +
        `matched. Fix src/adapters/${this.adapter.id}.js; "Check this site" in the popup shows what matches.`);
    }
  }

  BT.Detector = Detector;
})(globalThis.BrainTease);
