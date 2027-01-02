// The card on the chat page: a header we own in a shadow root, and an
// extension page in an iframe that runs the activity. The iframe keeps the
// page's styles and key presses out, and ours in. Close lives in the header, so
// it works even if the iframe never loads. The small card and the full view are
// the same elements at another size, so switching loses nothing.
(function (BT) {
  const PLACE_KEY = 'cardPlace';
  const LOAD_MS = 4000; // a card without its activity by now says so
  const BACK = 3; // times it is put back when the page throws it out
  const ASK_MS = 5000; // Esc asks first; without an answer the card stays
  const SPRING = 'linear(0, 0.116, 0.34, 0.562, 0.738, 0.861, 0.938, 0.981, 1.002, 1.01, 1.011, 1.009, 1.007, 1.004, 1.003, 1.001, 1)';

  // The colours with a name that page.css has too are the same as there: see test/look.test.js.
  const CSS = `
    :host {
      all: initial; position: fixed; z-index: 2147483647; display: flex; flex-direction: column;
      box-sizing: border-box; overflow: hidden; border-radius: 14px; border: 1px solid #0000001f;
      background: var(--bg); color: var(--text); box-shadow: 0 1px 3px #0000001f, 0 12px 40px #00000033;
      font: 13px/1.35 system-ui, sans-serif;
      --bg: #fff; --text: #1f2328; --soft: #5c646d; --line: #0000001a; --focus: #1f6bd0; --over: #00000012; --over-more: #0000001f;
      --ready-bg: #e6f4ea; --ready: #1a6b35; --ask-bg: #fff0cf; --ask: #7d4b00; --close-bg: #eef0f3;
    }
    :host(.full) { border: 0; border-radius: 0; box-shadow: none; }
    header {
      position: relative; display: flex; align-items: center; gap: 2px; height: 46px; padding: 0 7px 0 14px; flex: none;
      cursor: grab; user-select: none; touch-action: none; border-bottom: 1px solid var(--line);
    }
    header:active { cursor: grabbing; }
    :host(.full) header { height: 56px; padding: 0 14px 0 20px; cursor: default; }
    /* One tint per stage, cross-faded. */
    .tint { position: absolute; inset: 0; opacity: 0; transition: opacity .25s; }
    .tint.ready { background: var(--ready-bg); } .tint.ask { background: var(--ask-bg); } .tint.confirm { background: var(--close-bg); }
    header[data-tone=ready] .tint.ready, header[data-tone=ask] .tint.ask, header[data-tone=close] .tint.confirm { opacity: 1; }
    header > :not(.tint) { position: relative; }
    .mark { width: 24px; height: 24px; margin-right: 8px; flex: none; border-radius: 50%; display: none; place-items: center;
      color: #fff; font-weight: 700; font-size: 13px; line-height: 1; }
    header[data-tone=ready] .mark { display: grid; background: var(--ready); }
    header[data-tone=ask] .mark { display: grid; background: var(--ask); }
    .text { flex: 1; min-width: 0; }
    .text > * { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .title { font-weight: 650; }
    .note { font-size: 12px; color: var(--soft); }
    .note:empty { display: none; }
    header[data-tone=ready] .text > * { color: var(--ready); } header[data-tone=ask] .text > * { color: var(--ask); }
    button { min-width: 32px; height: 32px; padding: 0 6px; border: 0; border-radius: 8px; background: none; color: inherit;
      font: 13px/1 system-ui, sans-serif; cursor: pointer; flex: none; display: grid; place-items: center; }
    button:hover { background: var(--over); }
    button:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }
    button[hidden] { display: none; }
    button svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    button.pill, header:is([data-tone=ready], [data-tone=close]) button.close { padding: 0 13px; margin-left: 4px; border-radius: 99px; font-weight: 600; background: var(--over); }
    button.pill:hover, header:is([data-tone=ready], [data-tone=close]) button.close:hover { background: var(--over-more); }
    button.close .word { display: none; }
    header:is([data-tone=ready], [data-tone=close]) button.close .word { display: inline; }
    header:is([data-tone=ready], [data-tone=close]) button.close svg { display: none; }
    header[data-tone=close] button.close { background: #c0342b; color: #fff; } header[data-tone=close] button.close:hover { background: #a52a22; }
    header[data-tone=close] .view { display: none; }
    .shrink, :host(.full) .grow { display: none; } :host(.full) .shrink { display: inline; }
    .body { flex: 1; min-height: 0; display: flex; flex-direction: column; position: relative; }
    iframe { border: 0; width: 100%; flex: 1; min-height: 0; display: block; color-scheme: light dark; }
    /* The video lies over the hole that the activity leaves for it. */
    .stage { position: absolute; flex: none; background: #000; border-radius: 10px; }
    .stage[hidden], .lost[hidden] { display: none; }
    .lost { position: absolute; inset: 0; margin: auto; height: fit-content; padding: 0 28px; text-align: center; color: var(--soft); }
    :host(.moving) iframe { pointer-events: none; }
    .grip { position: absolute; width: 18px; height: 18px; touch-action: none; }
    :host(.full) .grip { display: none; }
    .tl { top: 0; left: 0; width: 8px; height: 8px; cursor: nwse-resize; } .tr { top: 0; right: 0; width: 6px; height: 6px; cursor: nesw-resize; }
    .bl { bottom: 0; left: 0; cursor: nesw-resize; } .br { bottom: 0; right: 0; cursor: nwse-resize; }
    .grip::after { content: ''; position: absolute; width: 6px; height: 6px; opacity: 0; transition: opacity .15s; }
    :host(:hover) .grip::after { opacity: .4; }
    .bl::after { left: 4px; bottom: 4px; border: solid; border-width: 0 0 2px 2px; }
    .br::after { right: 4px; bottom: 4px; border: solid; border-width: 0 2px 2px 0; }
    @media (prefers-color-scheme: dark) {
      :host { border-color: #ffffff2b;
        --bg: #202225; --text: #e8e8ea; --soft: #aeb2b9; --line: #ffffff1f; --focus: #8ab4ff; --over: #ffffff17; --over-more: #ffffff29;
        --ready-bg: #1d3a27; --ready: #7fd69a; --ask-bg: #46340f; --ask: #ffd27a; --close-bg: #2c2f34; }
      .mark { color: var(--bg); }
    }
    @media (prefers-reduced-motion: reduce) { .tint, .grip::after { transition: none; } }`;

  const HTML = `
    <header title="Drag to move, double-click to reset" data-tone="">
      <i class="tint ready"></i><i class="tint ask"></i><i class="tint confirm"></i>
      <span class="mark" aria-hidden="true"></span>
      <span class="text" role="status"><span class="title">BrainTease</span><span class="note"></span></span>
      <button class="answer pill" hidden>Answer it</button>
      <button class="keep pill" hidden>Keep playing</button>
      <button class="view"><svg viewBox="0 0 16 16" aria-hidden="true"><path class="grow" d="M9.5 2.5h4v4M13.5 2.5l-4.5 4.5M6.5 13.5h-4v-4M2.5 13.5l4.5-4.5"/><path class="shrink" d="M13.5 6.5h-4v-4M9.5 6.5l4.5-4.5M2.5 9.5h4v4M6.5 9.5L2 14"/></svg></button>
      <button class="close" title="Close"><span class="word">Close now</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg></button>
    </header>
    <div class="body">
      <iframe class="app" title="BrainTease"></iframe>
      <iframe class="stage" title="Video" hidden referrerpolicy="strict-origin-when-cross-origin"
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"></iframe>
      <p class="lost" role="alert" hidden>The activity could not load. Another extension may be blocking it; try reloading this tab.</p>
    </div>
    <i class="grip tl"></i><i class="grip tr"></i><i class="grip bl"></i><i class="grip br"></i>`;

  const view = () => ({ width: innerWidth, height: innerHeight });
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  class Card {
    // closes()     whether it closes by itself once the answer is ready
    // onProgress() begun or unit has changed
    // fullView()   whether to open in the full view; saveView(full) keeps a change
    constructor({ site, closes, fullView, saveView, onProgress, onClosed }) {
      Object.assign(this, { site, closes, fullView, saveView, onProgress, onClosed });
      this.host = null;
      this.port = null;
      this.wait = 'idle';
      this.asking = null; // timer while it asks whether to close
      this.finish = new BT.Finish({
        closes, onClose: () => this.close(), onChange: () => this.draw(), isHidden: () => document.hidden
      });
      // Two different cards never share a name, so a stray frame cannot connect.
      chrome.runtime.onConnect.addListener((port) => {
        if (!this.host || port.name !== `card:${this.id}`) return;
        this.port = port;
        port.onMessage.addListener((message) => this.onMessage(message));
        port.onDisconnect.addListener(() => {
          if (this.port !== port) return;
          this.port = null;
        });
        clearTimeout(this.loading);
        this.$('.lost').hidden = true;
        this.sendWait();
      });
      addEventListener('resize', () => { if (this.host) this.place(); });
      BT.escGuard.wants = () => this.takesEsc();
    }

    get isOpen() { return !!this.host; }

    // In the middle of something, as far as the activity said.
    get begun() { return this.finish.progress === 'started'; }

    // chat: whose card this is. begun: it goes on, so do not close it at once.
    async show(chat, { begun = false } = {}) {
      if (this.host) return;
      this.chat = chat;
      this.goesOn = begun;
      this.id = crypto.randomUUID();
      this.unit = '';
      this.view = this.fullView() ? 'full' : 'small';
      this.lastFocus = document.activeElement;
      const host = this.host = document.createElement('div');
      host.id = 'braintease-card';
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${CSS}</style>${HTML}`;
      this.$ = (selector) => root.querySelector(selector);
      this.$('button.close').onclick = () => this.close({ byHand: true });
      this.$('.keep').onclick = () => { this.keep(); this.$('.app').focus(); };
      this.player = new BT.Player(this.$('.stage'), (state) => this.send({ type: 'player', state }), (at) => this.send({ type: 'playerAt', at }));
      this.$('.view').onclick = () => {
        const full = this.view !== 'full';
        this.setView(full ? 'full' : 'small');
        this.saveView(full);
      };
      // Makes room for the answer without changing the setting.
      this.$('.answer').onclick = () => {
        this.setView('small');
        this.lastFocus?.focus?.({ preventScroll: true });
      };
      this.$('.app').src = `${chrome.runtime.getURL('src/card/card.html')}#${new URLSearchParams({ id: this.id, chat })}`;
      this.bindPointer();
      // Keys pressed in the header are not for the page.
      for (const type of ['keydown', 'keyup', 'keypress']) host.addEventListener(type, (e) => e.stopPropagation());
      this.finish.reset();
      if (this.isOver) this.finish.ready();

      this.saved = (await chrome.storage.local.get([PLACE_KEY]))[PLACE_KEY] || BT.cardRect.DEFAULT_PLACE;
      if (this.host !== host) return; // closed meanwhile
      this.place();
      document.documentElement.append(host);
      host.classList.add('open');
      if (!still()) {
        host.style.transformOrigin = '100% 100%';
        host.animate([{ opacity: 0, transform: 'translateY(12px) scale(.94)' }, { opacity: 1, transform: 'none' }],
          { duration: 340, easing: SPRING });
      }
      if (this.view === 'full') this.$('.app').focus();
      this.load();
      // A page that draws itself anew may throw the card out with the rest.
      let back = 0;
      this.watch = setInterval(() => {
        if (host.isConnected) return;
        if (back++ === BACK) return this.close();
        this.goesOn = this.begun;
        document.documentElement.append(host);
        this.load();
      }, 1000);
    }
    load() {
      const { host } = this;
      clearTimeout(this.loading);
      this.loading = setTimeout(() => { if (this.host === host && !this.port) this.$('.lost').hidden = false; }, LOAD_MS);
    }

    // This chat has another address now.
    rename(chat) {
      const before = this.chat;
      this.chat = chat;
      if (this.host) return this.send({ type: 'chat', chat });
      // Closed before the chat had its address: move what it saved.
      const [from, to] = [`place:${before}`, `place:${chat}`];
      try {
        chrome.storage.local.get([from, 'places']).then(({ [from]: place, places = [] }) => {
          if (!place) return;
          chrome.storage.local.set({ [to]: place, places: places.map(([name, at]) => [name === before ? chat : name, at]) });
          chrome.storage.local.remove([from]);
        }).catch(() => {});
      } catch { /* the extension was reloaded */ }
    }

    get isOver() { return this.wait === 'ready'; }

    // stage: see wait-tracker.js. Remembered also while the card is closed.
    setWait(stage) {
      this.wait = stage;
      if (!this.host) return;
      if (stage === 'answering' && this.fullView() && this.view !== 'full') this.setView('full');
      if (this.isOver) this.finish.ready(); else this.finish.waiting();
      this.sendWait();
    }

    sendWait() {
      const asking = this.wait === 'question';
      this.send({ type: 'wait', over: this.isOver, asking });
      if (asking && this.player.state === 'playing') { this.resumeVideo = true; this.player.pause(); }
      if (!asking && this.resumeVideo) this.playOn();
    }

    playOn() {
      this.resumeVideo = false;
      this.player.play();
    }

    draw() {
      if (!this.host) return;
      const { tone, title, note } = BT.cardMessage({
        stage: this.wait, asking: this.asking !== null, closing: this.finish.closing, closes: this.closes(), unit: this.unit, site: this.site
      });
      // A live region speaks on every change, so only change what differs.
      const write = (selector, text) => { const el = this.$(selector); if (el.textContent !== text) el.textContent = text; };
      this.$('header').dataset.tone = tone;
      write('.mark', tone === 'ask' ? '?' : '✓');
      write('.title', title);
      write('.note', note);
      this.$('.note').title = note;
      this.$('.answer').hidden = !(tone === 'ask' && this.view === 'full');
      this.$('.keep').hidden = tone !== 'close';
      write('.close .word', tone === 'close' ? 'Close' : 'Close now');
      this.$('button.close').ariaLabel = this.isOver ? 'Close now' : 'Close';
      const label = this.view === 'full' ? 'Small card' : 'Full screen';
      this.$('.view').title = this.$('.view').ariaLabel = label;
    }

    // Esc is easy to press by accident, so the first one only asks.
    ask() {
      if (this.asking !== null) return this.close({ byHand: true });
      this.asking = setTimeout(() => this.keep(), ASK_MS);
      this.finish.stop();
      this.draw();
    }
    keep() {
      if (this.asking === null) return;
      clearTimeout(this.asking);
      this.asking = null;
      this.finish.plan();
      this.draw();
    }

    close({ byHand = false } = {}) {
      const host = this.host;
      if (!host) return;
      this.host = null;
      clearTimeout(this.asking);
      this.asking = null;
      this.player.destroy();
      this.finish.stop();
      clearInterval(this.watch);
      clearTimeout(this.loading);
      this.send({ type: 'closing' }); // the activity saves its state during the fade
      this.resumeVideo = false;
      if (document.activeElement === host) this.lastFocus?.focus?.({ preventScroll: true });
      host.classList.remove('open');
      host.style.pointerEvents = 'none';
      if (!host.isConnected) return this.onClosed?.({ byHand });
      const { opacity, transform } = getComputedStyle(host); // from wherever it is now
      host.getAnimations().forEach((a) => a.cancel());
      if (!still()) {
        host.animate([{ opacity, transform }, { opacity: 0, transform: 'translateY(8px) scale(.96)' }],
          { duration: 200, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
      }
      setTimeout(() => host.remove(), still() ? 60 : 200);
      this.onClosed?.({ byHand });
    }

    send(message) {
      try { this.port?.postMessage(message); } catch { /* the extension was reloaded */ }
    }

    onMessage(message) {
      if (!this.host) return;
      const before = `${this.begun} ${this.unit}`;
      this.handle(message);
      if (this.host && before !== `${this.begun} ${this.unit}`) this.onProgress?.();
    }
    handle({ type, url, hole, unit, chosen }) {
      if (type === 'close') { // Esc in the frame, maybe still held down
        BT.escGuard.arm();
        return this.ask();
      }
      if (type === 'stage') this.setStage(url);
      if (type === 'hole') this.setHole(hole);
      if (type === 'unmute') this.player.command('unMute');
      if (type === 'opened') {
        this.unit = unit || '';
        this.finish.set(chosen || this.goesOn ? 'started' : 'fresh');
        this.goesOn = false;
      }
      if (type === 'nothing') this.finish.set('fresh');
      if (type === 'carryOn' && this.resumeVideo) this.playOn();
      if (['touched', 'started', 'finished', 'noticed'].includes(type)) this.finish[type]();
      if (['touched', 'started'].includes(type)) this.keep(); // going on is an answer too
    }

    // Where the activity wants the video, in pixels of its own page.
    setHole({ left, top, width, height } = {}) {
      const px = [left, top, width, height];
      if (!px.every(Number.isFinite)) return;
      ['left', 'top', 'width', 'height'].forEach((side, i) => { this.$('.stage').style[side] = `${px[i]}px`; });
    }

    // Videos play in a frame of the chat page, because YouTube refuses to play
    // inside an extension page (no referrer).
    setStage(url) {
      const stage = this.$('.stage');
      const allowed = typeof url === 'string' && url.startsWith('https://www.youtube.com/embed/');
      this.resumeVideo = false;
      stage.hidden = !allowed;
      this.player.load(allowed ? url : null);
    }

    // An Esc on the page, outside our frame: ours or not?
    takesEsc() {
      if (!this.host) return false;
      // In the message box, Esc belongs to the site: it may stop the reply. The
      // full view hides that box, so there it always closes.
      const at = document.activeElement;
      if (this.view !== 'full' && at && at !== this.host && at.matches('input, textarea, [contenteditable]')) return false;
      this.ask();
      return true;
    }

    place(rect) {
      const full = this.view === 'full';
      if (full) this.rect = { left: 0, top: 0, ...view() };
      else this.rect = rect || BT.cardRect.fromPlace(this.saved, view());
      this.host.classList.toggle('full', full);
      for (const side of ['left', 'top', 'width', 'height']) this.host.style[side] = `${this.rect[side]}px`;
      this.draw();
    }

    // Grows out of the small card, or back into it.
    setView(next) {
      if (this.view === next) return;
      const from = this.host.getBoundingClientRect();
      this.host.getAnimations({ subtree: true }).forEach((a) => a.cancel());
      this.view = next;
      this.place();
      if (next === 'full') this.$('.app').focus();
      if (still()) return;
      const to = this.rect;
      this.host.style.transformOrigin = '0 0';
      this.host.animate([{
        transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`
      }, { transform: 'none' }], { duration: 340, easing: SPRING });
      // The stretched content is not shown until it has nearly its real shape.
      for (const part of [this.$('.text'), this.$('.body')]) {
        part.animate([{ opacity: 0 }, { opacity: 0, offset: .3 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
      }
    }

    savePlace() {
      this.saved = BT.cardRect.toPlace(this.rect, view());
      try { chrome.storage.local.set({ [PLACE_KEY]: this.saved }); } catch { /* the extension was reloaded */ }
    }

    bindPointer() {
      const drag = (handle, move) => {
        handle.addEventListener('pointerdown', (down) => {
          if (down.button !== 0 || this.view === 'full' || down.target.closest('button')) return;
          const from = this.rect;
          handle.setPointerCapture(down.pointerId);
          this.host.classList.add('moving');
          handle.onpointermove = (e) => this.place(move(from, e.clientX - down.clientX, e.clientY - down.clientY));
          handle.onpointerup = handle.onpointercancel = () => {
            handle.onpointermove = handle.onpointerup = handle.onpointercancel = null;
            this.host?.classList.remove('moving');
            if (this.host && this.rect !== from) this.savePlace();
          };
        });
      };
      drag(this.$('header'), (from, dx, dy) =>
        BT.cardRect.clamp({ ...from, left: from.left + dx, top: from.top + dy }, view()));
      for (const corner of ['tl', 'tr', 'bl', 'br']) {
        drag(this.$(`.${corner}`), (from, dx, dy) => BT.cardRect.resize(from, corner, dx, dy, view()));
      }
      this.$('header').ondblclick = (e) => {
        if (this.view === 'full' || e.target.closest('button')) return;
        this.place(BT.cardRect.fromPlace(BT.cardRect.DEFAULT_PLACE, view()));
        this.savePlace();
      };
    }
  }

  BT.Card = Card;
})(globalThis.BrainTease);
