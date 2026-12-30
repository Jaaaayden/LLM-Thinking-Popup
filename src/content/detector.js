// Watches one chat page and reports waits. Knows nothing about what is shown.
// onChat({ from, to, renamed }) says that another chat is on screen now, or that
// this one got another address: a new chat has none until its first answer has
// begun, and some sites give it a temporary one before the real one.
(function (BT) {
  const POLL_MS = 500; // for changes a MutationObserver does not see
  const COALESCE_MS = 100; // a streaming reply changes the page many times a second
  const BOX = 'textarea, [contenteditable="true"]';
  const RENAMED_MS = 1500; // the old messages are still there by then: same chat
  const LOADING_MS = 1000; // a chat being opened may still show the last one's Stop button
  const SENT_MS = 15000; // a prompt this fresh with no answer yet: the chat is getting its address
  const START = 60; // letters that tell one reply from another
  const TELLING = 12; // fewer say nothing yet
  // Every reply starts with this, for screen readers.
  const LEAD = /^\s*(?:Claude responded|ChatGPT said|Gemini said):\s*/i;
  const startOf = (reply) => reply.textContent.replace(LEAD, '').trim().slice(0, START);

  class Detector {
    constructor(adapter, { onStart, onStage, onChat, delayMs }) {
      this.adapter = adapter;
      this.onChat = onChat;
      this.tracker = new BT.WaitTracker({ delayMs, onStart, onStage, isQuestion: () => this.isQuestion() });
      this.guess = new BT.Guess({
        size: () => (document.querySelector('main') || document.body).textContent.length,
        onStale: () => this.reportStale()
      });
      this.pending = null;
      this.chat = BT.chatId(adapter, location.pathname);
      this.move = null; // { from, until } while an address change is being judged
      this.loadingUntil = 0;
      this.askedThere = false; // a question card was up in the chat that was left
      this.seen = null; // the last reply on screen: { node, start }
      this.sentAt = 0; // when a prompt went out here
      this.first = false; // and it was the first one, so an address may follow
      this.travelled = false; // Back or Forward was pressed: never the same chat
      this.clicked = null; // the chat whose link was clicked last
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
      addEventListener('popstate', (e) => {
        if (!e.isTrusted) return; // some sites send one themselves
        this.travelled = true;
        this.look();
        this.travelled = false;
      });
      this.look();
    }

    look() {
      clearTimeout(this.pending);
      this.pending = null;
      const chat = BT.chatId(this.adapter, location.pathname);
      const busy = BT.isBusy(this.adapter, document);
      const asking = BT.isAsking(this.adapter, document);
      const reply = BT.lastReply(this.adapter, document);
      if (chat !== this.chat) {
        this.move ||= { from: this.chat };
        this.move.until = Date.now() + RENAMED_MS;
        this.chat = chat;
      }
      const guessed = this.guess.isBusy(busy);
      if (this.move) this.judge(reply, busy || guessed);
      if (!this.move) this.seen = null;
      if (!this.move) this.remember(reply);

      if (!busy && !asking) this.loadingUntil = 0;
      const loading = Date.now() < this.loadingUntil;
      const theirs = loading && this.askedThere; // the card of the chat that was left
      this.tracker.update(asking && !theirs ? 'asking' : !loading && (busy || guessed) ? 'busy' : 'quiet');
    }

    // The address changed. None at all (New chat) or a click on that chat's link
    // means another chat, and so does Back. The first prompt just sent, with no
    // answer yet, means the same one.
    // Seen live on 2026-12-28: ChatGPT goes from none to local-chat... to the real
    // one in 2.5 s, Gemini has none for 6 s. Otherwise the last reply tells: still
    // on screen a while later means the same chat; a different one, or none, another.
    judge(reply, busy) {
      const { from, until } = this.move;
      const left = !this.chat || this.clicked === this.chat || this.travelled;
      const begun = this.seen?.start.length >= TELLING; // before that, sites redraw it
      const sent = this.first && !begun && Date.now() - this.sentAt < SENT_MS;
      if (!left && (sent || this.isSame(reply, busy))) {
        this.remember(reply); // it may begin, grow and end meanwhile
        if (!sent && Date.now() < until) return;
        this.move = null;
        if (this.chat !== from) this.onChat?.({ from, to: this.chat, renamed: true });
        return;
      }
      this.move = null;
      this.loadingUntil = Date.now() + LOADING_MS;
      this.askedThere = this.tracker.signal === 'asking';
      this.guess.reset();
      this.sentAt = 0;
      this.first = false;
      this.clicked = null;
      this.seen = null;
      this.onChat?.({ from, to: this.chat, renamed: false });
      this.tracker.leave();
    }
    remember(reply) {
      if (reply) this.seen = { node: reply, start: startOf(reply) };
    }
    isSame(reply, busy) {
      if (!this.seen) return busy; // the first answer has not begun
      if (!reply) return false;
      const now = startOf(reply);
      const { node, start } = this.seen;
      if (start.length < TELLING) return reply === node || (busy && !start && !now); // redrawn before its first words
      return now.startsWith(start) || (reply === node && start.startsWith(now));
    }

    isQuestion() {
      const reply = BT.lastReply(this.adapter, document);
      return !!reply && BT.isQuestion(BT.replyText(reply));
    }

    onKey(e) {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      const box = e.target.closest?.(BOX);
      if (box) this.trySend(box);
    }
    trySend(box) {
      if ((box.value ?? box.textContent).trim()) {
        this.sentAt = Date.now();
        this.first = !BT.lastReply(this.adapter, document);
      }
      this.guess.trySend(box);
    }

    // Any button near the box may be Send: its own label is not trusted.
    onClick(e) {
      const link = e.target.closest?.('a[href]');
      if (link) this.clicked = BT.chatId(this.adapter, link.pathname);
      const button = e.target.closest?.('button, [role="button"]');
      if (!button) return;
      const send = this.adapter.send.map((s) => s.selector).join(', ');
      const near = button.closest('form, fieldset') || (button.matches(send) ? document : null);
      const box = near && [...near.querySelectorAll(BOX)].at(-1);
      if (box) this.trySend(box);
    }

    reportStale() {
      console.warn(`[BrainTease] adapter stale: a prompt was sent on ${this.adapter.host} but no busy selector ` +
        `matched. Fix src/adapters/${this.adapter.id}.js; "Check this site" in the popup shows what matches.`);
    }
  }

  BT.Detector = Detector;
})(globalThis.BrainTease);
