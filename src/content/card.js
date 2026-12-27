// The card on the chat page: a header we own in a shadow root, and an
// extension page in an iframe that runs the activity. The iframe keeps the
// page's styles and key presses out, and ours in. Close lives in the header, so
// it works even if the iframe never loads. The small card and the full view are
// the same elements at another size, so switching loses nothing.
(function (BT) {
  const PLACE_KEY = 'cardPlace';
  const LOAD_MS = 4000; // a card without its activity by now says so
  const SPRING = 'linear(0, 0.116, 0.34, 0.562, 0.738, 0.861, 0.938, 0.981, 1.002, 1.01, 1.011, 1.009, 1.007, 1.004, 1.003, 1.001, 1)';

  const CSS = `
    :host {
      all: initial; position: fixed; z-index: 2147483647; display: flex; flex-direction: column;
      box-sizing: border-box; overflow: hidden; border-radius: 14px; border: 1px solid #0000001f;
      background: #fff; color: #1f2328; box-shadow: 0 10px 36px #00000038;
      font: 13px/1.35 system-ui, sans-serif;
      --line: #0000001a; --hover: #00000012; --soft: #656d76;
      --ready-bg: #e6f4ea; --ready: #1a6b35; --ask-bg: #fff0cf; --ask: #7d4b00; --left-bg: #eef0f3;
    }
    :host(.full) { border: 0; border-radius: 0; box-shadow: none; }
    header {
      position: relative; display: flex; align-items: center; gap: 4px; height: 46px; padding: 0 8px 0 12px; flex: none;
      cursor: grab; user-select: none; touch-action: none; border-bottom: 1px solid var(--line);
    }
    header:active { cursor: grabbing; }
    :host(.full) header { height: 56px; padding: 0 16px; cursor: default; }
    /* One tint per stage, cross-faded. */
    .tint { position: absolute; inset: 0; opacity: 0; transition: opacity .25s; }
    .tint.ready { background: var(--ready-bg); } .tint.ask { background: var(--ask-bg); } .tint.left { background: var(--left-bg); }
    header[data-tone=ready] .tint.ready, header[data-tone=ask] .tint.ask, header[data-tone=left] .tint.left { opacity: 1; }
    header > :not(.tint) { position: relative; }
    .mark { width: 22px; height: 22px; margin-right: 6px; flex: none; border-radius: 50%; display: none; place-items: center;
      color: #fff; font-weight: 700; font-size: 13px; line-height: 1; }
    header[data-tone=ready] .mark { display: grid; background: var(--ready); }
    header[data-tone=ask] .mark { display: grid; background: var(--ask); }
    .text { flex: 1; min-width: 0; }
    .text > * { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .title { font-weight: 650; }
    .note { font-size: 12px; color: var(--soft); }
    .note:empty { display: none; }
    header[data-tone=ready] .text > * { color: var(--ready); } header[data-tone=ask] .text > * { color: var(--ask); }
    button { min-width: 28px; height: 28px; padding: 0 6px; border: 0; border-radius: 8px; background: none; color: inherit;
      font: 13px/1 system-ui, sans-serif; cursor: pointer; flex: none; display: grid; place-items: center; }
    button:hover { background: var(--hover); }
    button:focus-visible { outline: 2px solid #2f7de1; outline-offset: 1px; }
    button[hidden] { display: none; }
    button svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    button.pill, header[data-tone=ready] .close, header[data-tone=left] .close { padding: 0 11px; border-radius: 99px; font-weight: 600; background: var(--hover); }
    button.pill:hover, header[data-tone=ready] .close:hover, header[data-tone=left] .close:hover { background: var(--line); }
    .close .word { display: none; }
    header[data-tone=ready] .close .word, header[data-tone=left] .close .word { display: inline; }
    header[data-tone=ready] .close svg, header[data-tone=left] .close svg { display: none; }
    .shrink, :host(.full) .grow { display: none; } :host(.full) .shrink { display: inline; }
    .body { flex: 1; min-height: 0; display: flex; flex-direction: column; position: relative; }
    iframe { border: 0; width: 100%; flex: 1; min-height: 0; display: block; color-scheme: light dark; }
    .stage { background: #000; }
    .stage:not([hidden]) + .app { flex: none; height: 84px; }
    :host(.full) .stage:not([hidden]) + .app { height: 100px; }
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
      :host { background: #202225; color: #e8e8ea; border-color: #ffffff2b;
        --line: #ffffff1f; --hover: #ffffff17; --soft: #a0a4ab;
        --ready-bg: #1d3a27; --ready: #7fd69a; --ask-bg: #46340f; --ask: #ffd27a; --left-bg: #2c2f34; }
      .mark { color: #202225; }
    }
    @media (prefers-reduced-motion: reduce) { .tint, .grip::after { transition: none; } }`;

  const HTML = `
    <header title="Drag to move, double-click to reset" data-tone="">
      <i class="tint ready"></i><i class="tint ask"></i><i class="tint left"></i>
      <span class="mark" aria-hidden="true"></span>
      <span class="text" role="status"><span class="title">BrainTease</span><span class="note"></span></span>
      <button class="answer pill" hidden>Answer it</button>
      <button class="view"><svg viewBox="0 0 16 16" aria-hidden="true"><path class="grow" d="M9.5 2.5h4v4M13.5 2.5l-4.5 4.5M6.5 13.5h-4v-4M2.5 13.5l4.5-4.5"/><path class="shrink" d="M13.5 6.5h-4v-4M9.5 6.5l4.5-4.5M2.5 9.5h4v4M6.5 9.5L2 14"/></svg></button>
      <button class="close" title="Close (Esc)"><span class="word">Close now</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg></button>
    </header>
    <div class="body">
      <iframe class="stage" title="Video" hidden referrerpolicy="strict-origin-when-cross-origin"
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"></iframe>
      <iframe class="app" title="BrainTease"></iframe>
      <p class="lost" role="alert" hidden>The activity could not load. Another extension may be blocking it; try reloading this tab.</p>
    </div>
    <i class="grip tl"></i><i class="grip tr"></i><i class="grip bl"></i><i class="grip br"></i>`;

  const view = () => ({ width: innerWidth, height: innerHeight });
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  class Card {
    // closes()     whether it closes by itself once the answer is ready
    // fullView()   whether to open in the full view; saveView(full) keeps a change
    constructor({ site, closes, fullView, saveView, onClosed }) {
      Object.assign(this, { site, closes, fullView, saveView, onClosed });
      this.host = null;
      this.port = null;
      this.wait = { stage: 'idle', left: false };
      this.finish = new BT.Finish({
        closes, onClose: () => this.close(), onChange: () => this.draw(), isHidden: () => document.hidden
      });
      // Two different cards never share a name, so a stray frame cannot connect.
      chrome.runtime.onConnect.addListener((port) => {
        if (!this.host || port.name !== `card:${this.id}`) return;
        this.port = port;
        port.onMessage.addListener((message) => this.onMessage(message));
        port.onDisconnect.addListener(() => { if (this.port === port) this.port = null; });
        clearTimeout(this.loading);
        this.$('.lost').hidden = true;
        this.sendWait();
      });
      addEventListener('resize', () => { if (this.host) this.place(); });
      BT.escGuard.wants = () => this.takesEsc();
      addEventListener('message', (e) => this.onPlayer(e));
    }

    get isOpen() { return !!this.host; }

    async show() {
      if (this.host) return;
      this.id = crypto.randomUUID();
      this.unit = '';
      this.view = this.fullView() ? 'full' : 'small';
      this.lastFocus = document.activeElement;
      const host = this.host = document.createElement('div');
      host.id = 'braintease-card';
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${CSS}</style>${HTML}`;
      this.$ = (selector) => root.querySelector(selector);
      this.$('.close').onclick = () => this.close();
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
      this.$('.app').src = `${chrome.runtime.getURL('src/card/card.html')}#${this.id}`;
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
      this.loading = setTimeout(() => { if (this.host === host && !this.port) this.$('.lost').hidden = false; }, LOAD_MS);
    }

    // The wait is over: the answer is there, or the user left that chat.
    get isOver() { return this.wait.stage === 'ready' || this.wait.left; }

    // stage: see wait-tracker.js. Remembered also while the card is closed.
    setWait(stage, { left = false } = {}) {
      this.wait = { stage, left };
      if (!this.host) return;
      if (stage === 'answering' && this.fullView() && this.view !== 'full') this.setView('full');
      if (this.isOver) this.finish.ready(); else this.finish.waiting();
      this.sendWait();
    }

    sendWait() {
      const asking = this.wait.stage === 'question';
      this.send({ type: 'wait', over: this.isOver, asking });
      if (asking && this.playing) { this.resumeVideo = true; this.tellPlayer('command', 'pauseVideo'); }
      if (!asking && this.resumeVideo) this.playOn();
    }

    playOn() {
      this.resumeVideo = false;
      this.tellPlayer('command', 'playVideo');
    }

    draw() {
      if (!this.host) return;
      const { tone, title, note } = BT.cardMessage({
        ...this.wait, closing: this.finish.closing, closes: this.closes(), unit: this.unit, site: this.site
      });
      // A live region speaks on every change, so only change what differs.
      const write = (selector, text) => { const el = this.$(selector); if (el.textContent !== text) el.textContent = text; };
      this.$('header').dataset.tone = tone;
      write('.mark', tone === 'ask' ? '?' : '✓');
      write('.title', title);
      write('.note', note);
      this.$('.note').title = note;
      this.$('.answer').hidden = !(tone === 'ask' && this.view === 'full');
      this.$('.close').ariaLabel = this.isOver ? 'Close now' : 'Close';
      const label = this.view === 'full' ? 'Small card' : 'Full screen';
      this.$('.view').title = this.$('.view').ariaLabel = label;
    }

    close() {
      const host = this.host;
      if (!host) return;
      this.host = null;
      this.finish.stop();
      clearTimeout(this.loading);
      this.send({ type: 'closing' }); // the activity saves its state during the fade
      this.playing = this.resumeVideo = false;
      if (document.activeElement === host) this.lastFocus?.focus?.({ preventScroll: true });
      host.classList.remove('open');
      host.style.pointerEvents = 'none';
      const { opacity, transform } = getComputedStyle(host); // from wherever it is now
      host.getAnimations().forEach((a) => a.cancel());
      if (!still()) {
        host.animate([{ opacity, transform }, { opacity: 0, transform: 'translateY(8px) scale(.96)' }],
          { duration: 200, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
      }
      setTimeout(() => host.remove(), still() ? 60 : 200);
      this.onClosed?.();
    }

    send(message) {
      try { this.port?.postMessage(message); } catch { /* the extension was reloaded */ }
    }

    onMessage({ type, url, unit }) {
      if (!this.host) return;
      if (type === 'close') { // Esc in the frame, maybe still held down
        BT.escGuard.arm();
        this.close();
      }
      if (type === 'stage') this.setStage(url);
      if (type === 'opened') { this.unit = unit || ''; this.finish.set('fresh'); }
      if (type === 'carryOn' && this.resumeVideo) this.playOn();
      if (['touched', 'started', 'finished', 'noticed'].includes(type)) this.finish[type]();
    }

    // Videos play in a frame of the chat page, because YouTube refuses to play
    // inside an extension page (no referrer).
    setStage(url) {
      const stage = this.$('.stage');
      const allowed = typeof url === 'string' && url.startsWith('https://www.youtube.com/embed/');
      this.playing = this.resumeVideo = false;
      this.playerState = null;
      stage.hidden = !allowed;
      if (allowed) {
        url = new URL(url);
        url.searchParams.set('enablejsapi', '1'); // it says when a video ends, and can be paused
        stage.onload = () => this.tellPlayer('listening');
      }
      stage.src = allowed ? url.href : 'about:blank';
    }

    // The messages that YouTube's own iframe script exchanges with its player.
    tellPlayer(event, func) {
      this.$('.stage').contentWindow?.postMessage(
        JSON.stringify({ event, id: 1, channel: 'widget', ...(func && { func, args: [] }) }), 'https://www.youtube.com');
    }

    onPlayer({ source, origin, data }) {
      if (!this.host || origin !== 'https://www.youtube.com' || source !== this.$('.stage').contentWindow) return;
      let info;
      try { ({ info } = JSON.parse(data)); } catch { return; }
      const state = { 0: 'ended', 1: 'playing', 2: 'paused' }[info?.playerState ?? info];
      if (!state || state === this.playerState) return;
      this.playerState = state;
      this.playing = state === 'playing';
      this.send({ type: 'player', state });
    }

    // An Esc on the page, outside our frame: closes the card and says so.
    takesEsc() {
      if (!this.host) return false;
      // In the message box, Esc belongs to the site: it may stop the reply. The
      // full view hides that box, so there it always closes.
      const at = document.activeElement;
      if (this.view !== 'full' && at && at !== this.host && at.matches('input, textarea, [contenteditable]')) return false;
      this.close();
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
