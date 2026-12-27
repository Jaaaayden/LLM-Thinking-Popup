// The card on the chat page: a header we own in a shadow root, and an
// extension page in an iframe that runs the activity. The iframe keeps the
// page's styles and key presses out, and ours in. Close lives in the header, so
// it works even if the iframe never loads.
(function (BT) {
  const PLACE_KEY = 'cardPlace';

  const CSS = `
    :host {
      all: initial; position: fixed; z-index: 2147483647; display: flex; flex-direction: column;
      box-sizing: border-box; overflow: hidden; border-radius: 10px; border: 1px solid #0002;
      background: #fff; color: #1f2328; box-shadow: 0 8px 32px #0004;
      font: 13px/1.4 system-ui, sans-serif; opacity: 0; transition: opacity .15s;
    }
    :host(.open) { opacity: 1; }
    header {
      display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 6px 0 12px; flex: none;
      cursor: grab; user-select: none; touch-action: none; border-bottom: 1px solid #0001;
    }
    header:active { cursor: grabbing; }
    .name { font-weight: 600; flex: 1; }
    .ready { display: flex; align-items: center; gap: 5px; padding: 2px 9px; border-radius: 99px;
      background: #1f7a3d; color: #fff; font-weight: 600; font-size: 12px; }
    .ready[hidden] { display: none; }
    .close { width: 26px; height: 26px; border: 0; border-radius: 6px; background: none; color: inherit;
      font: 16px/1 system-ui, sans-serif; cursor: pointer; }
    .close:hover { background: #0001; }
    .close:focus-visible { outline: 2px solid #2f7de1; }
    iframe { border: 0; width: 100%; flex: 1; min-height: 0; display: block; color-scheme: light dark; }
    .stage { background: #000; }
    .stage:not([hidden]) + .app { flex: none; height: 84px; }
    .stage[hidden] { display: none; }
    :host(.moving) iframe { pointer-events: none; }
    .grip { position: absolute; width: 18px; height: 18px; touch-action: none; }
    .tl { top: 0; left: 0; cursor: nwse-resize; } .tr { top: 0; right: 0; width: 6px; height: 6px; cursor: nesw-resize; }
    .bl { bottom: 0; left: 0; cursor: nesw-resize; } .br { bottom: 0; right: 0; cursor: nwse-resize; }
    .grip::after { content: ''; position: absolute; width: 6px; height: 6px; opacity: 0; transition: opacity .15s; }
    :host(:hover) .grip::after { opacity: .4; }
    .bl::after { left: 3px; bottom: 3px; border: solid; border-width: 0 0 2px 2px; }
    .br::after { right: 3px; bottom: 3px; border: solid; border-width: 0 2px 2px 0; }
    @media (prefers-color-scheme: dark) {
      :host { background: #202225; color: #e8e8ea; border-color: #fff2; }
      header { border-color: #fff1; } .close:hover { background: #fff2; }
    }`;

  const HTML = `
    <header title="Drag to move, double-click to reset">
      <span class="name">BrainTease</span>
      <span class="ready" role="status" hidden>✓ Answer ready</span>
      <button class="close" aria-label="Close" title="Close (Esc)">✕</button>
    </header>
    <iframe class="stage" title="Video" hidden referrerpolicy="strict-origin-when-cross-origin"
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"></iframe>
    <iframe class="app" title="BrainTease"></iframe>
    <i class="grip tl"></i><i class="grip tr"></i><i class="grip bl"></i><i class="grip br"></i>`;

  const view = () => ({ width: innerWidth, height: innerHeight });

  class Card {
    constructor({ onReady = () => 'stay' } = {}) {
      this.onReady = onReady;
      this.host = null;
      this.port = null;
      // Two different cards never share a name, so a stray frame cannot connect.
      chrome.runtime.onConnect.addListener((port) => {
        if (!this.host || port.name !== `card:${this.id}`) return;
        this.port = port;
        port.onMessage.addListener((message) => this.onMessage(message));
        port.onDisconnect.addListener(() => { if (this.port === port) this.port = null; });
        if (this.answerReady) this.send('ready');
      });
      addEventListener('resize', () => { if (this.host) this.place(BT.cardRect.fromPlace(this.saved, view())); });
      addEventListener('keydown', (e) => this.onPageKey(e), true);
    }

    get isOpen() { return !!this.host; }

    // A new wait: opens the card, or tells an open one that the wait is on.
    async show() {
      this.answerReady = false;
      this.touched = false;
      if (this.host) {
        this.$('.ready').hidden = true;
        this.send('waiting');
        return;
      }
      this.id = crypto.randomUUID();
      this.lastFocus = document.activeElement;
      const host = this.host = document.createElement('div');
      host.id = 'braintease-card';
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${CSS}</style>${HTML}`;
      this.$ = (selector) => root.querySelector(selector);
      this.$('.close').onclick = () => this.close();
      this.player = new BT.Player(this.$('.stage'), (state) => {
        try { this.port?.postMessage({ type: 'player', state }); } catch { /* the extension was reloaded */ }
      });
      this.$('.app').src = `${chrome.runtime.getURL('src/card/card.html')}#${this.id}`;
      this.bindPointer();
      // Keys pressed in the header are not for the page.
      for (const type of ['keydown', 'keyup', 'keypress']) host.addEventListener(type, (e) => e.stopPropagation());

      this.saved = (await chrome.storage.local.get([PLACE_KEY]))[PLACE_KEY] || BT.cardRect.DEFAULT_PLACE;
      if (this.host !== host) return; // closed meanwhile
      this.place(BT.cardRect.fromPlace(this.saved, view()));
      document.documentElement.append(host);
      requestAnimationFrame(() => host.classList.add('open'));
    }

    // The reply is done. Never closes under the user's hands.
    ready() {
      this.answerReady = true;
      if (!this.host) return;
      this.$('.ready').hidden = false;
      this.send('ready');
      if (this.onReady() === 'close' && !this.touched) this.close();
    }

    close() {
      const host = this.host;
      if (!host) return;
      this.host = null;
      this.player.destroy();
      this.send('closing'); // the activity saves its state during the fade
      if (document.activeElement === host) this.lastFocus?.focus?.({ preventScroll: true });
      host.classList.remove('open');
      setTimeout(() => host.remove(), 150);
    }

    send(type) {
      try { this.port?.postMessage({ type }); } catch { /* the extension was reloaded */ }
    }

    onMessage({ type, url }) {
      if (!this.host) return;
      if (type === 'close') this.close();
      if (type === 'touched') this.touched = true;
      if (type === 'break' && this.answerReady && this.onReady() === 'close') this.close();
      if (type === 'stage') this.setStage(url);
    }

    // Videos play in a frame of the chat page, because YouTube refuses to play
    // inside an extension page (no referrer).
    setStage(url) {
      const stage = this.$('.stage');
      const allowed = typeof url === 'string' && url.startsWith('https://www.youtube.com/embed/');
      stage.hidden = !allowed;
      this.player.load(allowed ? url : null);
    }

    onPageKey(e) {
      if (e.key !== 'Escape' || !this.host || e.isComposing) return;
      // In the message box, Esc belongs to the site: it may stop the reply.
      const at = document.activeElement;
      if (at && at !== this.host && at.matches('input, textarea, [contenteditable]')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.close();
    }

    place(rect) {
      this.rect = rect;
      for (const side of ['left', 'top', 'width', 'height']) this.host.style[side] = `${rect[side]}px`;
    }

    savePlace() {
      this.saved = BT.cardRect.toPlace(this.rect, view());
      try { chrome.storage.local.set({ [PLACE_KEY]: this.saved }); } catch { /* the extension was reloaded */ }
    }

    bindPointer() {
      const drag = (handle, move) => {
        handle.addEventListener('pointerdown', (down) => {
          if (down.button !== 0 || down.target.closest('button')) return;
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
      this.$('header').ondblclick = () => {
        this.place(BT.cardRect.fromPlace(BT.cardRect.DEFAULT_PLACE, view()));
        this.savePlace();
      };
    }
  }

  BT.Card = Card;
})(globalThis.BrainTease);
