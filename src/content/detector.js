// Watches one chat page and reports waits. Knows nothing about what is shown.
(function (BT) {
  const POLL_MS = 500; // for changes a MutationObserver does not see
  const COALESCE_MS = 100; // a streaming reply changes the page many times a second
  const BOX = 'textarea, [contenteditable="true"]';

  class Detector {
    constructor(adapter, { onStart, onStage, delayMs }) {
      this.adapter = adapter;
      this.tracker = new BT.WaitTracker({ delayMs, onStart, onStage, isQuestion: () => this.isQuestion() });
      this.guess = new BT.Guess({
        size: () => (document.querySelector('main') || document.body).textContent.length,
        onStale: () => this.reportStale()
      });
      this.pending = null;
      this.chat = BT.chatId(adapter, location.pathname);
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
      // Timers of a hidden tab run late, so catch up as soon as it is seen.
      document.addEventListener('visibilitychange', () => this.look());
      document.addEventListener('keydown', (e) => this.onKey(e), true);
      document.addEventListener('click', (e) => this.onClick(e), true);
      this.look();
    }

    look() {
      clearTimeout(this.pending);
      this.pending = null;
      const chat = BT.chatId(this.adapter, location.pathname);
      // A new chat has no id until its first answer has begun: same chat.
      if (this.chat && chat !== this.chat) this.tracker.moved();
      this.chat = chat;
      const busy = BT.isBusy(this.adapter, document);
      const guessed = this.guess.isBusy(busy);
      this.tracker.update(BT.isAsking(this.adapter, document) ? 'asking' : busy || guessed ? 'busy' : 'quiet');
    }

    isQuestion() {
      const reply = BT.lastReply(this.adapter, document);
      return !!reply && BT.isQuestion(BT.replyText(reply));
    }

    onKey(e) {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      const box = e.target.closest?.(BOX);
      if (box) this.guess.trySend(box);
    }

    // Any button near the box may be Send: its own label is not trusted.
    onClick(e) {
      const button = e.target.closest?.('button, [role="button"]');
      if (!button) return;
      const send = this.adapter.send.map((s) => s.selector).join(', ');
      const near = button.closest('form, fieldset') || (button.matches(send) ? document : null);
      const box = near && [...near.querySelectorAll(BOX)].at(-1);
      if (box) this.guess.trySend(box);
    }

    reportStale() {
      console.warn(`[BrainTease] adapter stale: a prompt was sent on ${this.adapter.host} but no busy selector ` +
        `matched. Fix src/adapters/${this.adapter.id}.js; "Check this site" in the popup shows what matches.`);
    }
  }

  BT.Detector = Detector;
})(globalThis.BrainTease);
