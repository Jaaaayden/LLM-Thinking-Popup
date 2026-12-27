// Talks to the YouTube player in an iframe with the messages YouTube's own
// iframe script uses, so that no remote script has to be loaded:
//   to it    {"event":"listening"}, then {"event":"command","func":...,"args":[...]}
//   from it  {"event":"initialDelivery"|"infoDelivery"|"onStateChange"|"onError","info":...}
// onState gets 'playing', 'paused', 'ended', 'dead' (removed, private or not
// embeddable) or 'failed' (any other error), each only when it changes.
(function (BT) {
  const YOUTUBE = 'https://www.youtube.com';
  const STATES = { 0: 'ended', 1: 'playing', 2: 'paused' };
  const DEAD = [2, 100, 101, 150]; // the others, 5 and 153, are not about the video
  const ASK_MS = 250; // the player is deaf until its script has run, so ask again
  const GIVE_UP = 80; // 20 seconds

  class Player {
    constructor(frame, onState) {
      Object.assign(this, { frame, onState, state: null, timer: null });
      this.listen = (e) => this.onMessage(e);
      addEventListener('message', this.listen);
      frame.addEventListener('load', () => this.greet());
    }

    // null stops it.
    load(url) {
      clearInterval(this.timer);
      this.state = null;
      this.active = !!url;
      this.frame.src = url || 'about:blank';
    }

    greet() {
      clearInterval(this.timer);
      if (!this.active) return;
      let asked = 0;
      const ask = () => {
        if (++asked > GIVE_UP) clearInterval(this.timer); else this.send({ event: 'listening' });
      };
      this.timer = setInterval(ask, ASK_MS);
      ask();
    }

    send(message) {
      this.frame.contentWindow?.postMessage(JSON.stringify({ ...message, id: 'braintease', channel: 'widget' }), YOUTUBE);
    }
    command(func, ...args) { this.send({ event: 'command', func, args }); }
    play() { this.command('playVideo'); }
    pause() { this.command('pauseVideo'); }

    onMessage({ source, origin, data }) {
      if (!this.active || origin !== YOUTUBE || source !== this.frame.contentWindow || typeof data !== 'string') return;
      let message;
      try { message = JSON.parse(data); } catch { return; }
      const { event, info } = message || {};
      if (event === 'initialDelivery' || event === 'alreadyInitialized') {
        clearInterval(this.timer);
        this.command('addEventListener', 'onStateChange');
        this.command('addEventListener', 'onError');
      }
      if (event === 'onError') return this.tell(DEAD.includes(Number(info)) ? 'dead' : 'failed');
      const code = event === 'onStateChange' ? info : info?.playerState;
      if (code in STATES) this.tell(STATES[code]);
    }

    tell(state) {
      if (state === this.state) return;
      this.state = state;
      this.onState(state);
    }

    destroy() {
      clearInterval(this.timer);
      removeEventListener('message', this.listen);
    }
  }

  BT.Player = Player;
})(globalThis.BrainTease = globalThis.BrainTease || {});
