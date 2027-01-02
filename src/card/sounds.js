// Plays what synth.js makes. Sounds overlap instead of cutting each other off,
// so a quick stroke is heard while it is drawn.
(function (BT) {
  const GAP = 0.035; // between two of the same kind, in seconds
  const LATE = 0.15; // what would come later than this is left out
  const IDLE_MS = 10000;

  class Sounds {
    constructor(enabled) {
      this.enabled = enabled;
      this.made = {};
      this.next = {}; // when each kind may sound again
    }

    // Chrome allows sound only after the first click or key.
    wake() {
      if (!this.enabled) return null;
      this.audio ||= new AudioContext({ latencyHint: 'interactive' });
      clearTimeout(this.idle);
      this.idle = setTimeout(() => this.audio.suspend(), IDLE_MS);
      return this.audio.state === 'running' ? null : this.audio.resume();
    }

    // name: see synth.js; note: semitones higher
    play(name, note = 0) {
      if (!this.enabled) return;
      const asked = performance.now();
      const waking = this.wake();
      if (!waking) return this.start(name, note);
      waking.then(() => { if (performance.now() - asked < LATE * 1000) this.start(name, note); }, () => {});
    }
    start(name, note) {
      const { audio } = this;
      const at = Math.max(audio.currentTime, this.next[name] || 0);
      if (at > audio.currentTime + LATE) return;
      this.next[name] = at + GAP;
      const source = audio.createBufferSource();
      source.buffer = this.made[name] ||= this.make(name);
      source.playbackRate.value = 2 ** (note / 12);
      source.connect(audio.destination);
      source.start(at);
    }
    make(name) {
      const samples = BT.synth.render(BT.synth.VOICES[name]);
      const buffer = this.audio.createBuffer(1, samples.length, BT.synth.RATE);
      buffer.copyToChannel(samples, 0);
      return buffer;
    }

    playMove(move, { byOpponent = false, check = false } = {}) {
      if (check) return this.play('chess/check');
      if (move.captured) return this.play('chess/capture');
      if (/[kq]/.test(move.flags)) return this.play('chess/castle');
      if (move.promotion) return this.play('chess/promote');
      this.play(byOpponent ? 'chess/reply' : 'chess/move');
    }
  }

  // Steps of a scale in which any two notes go together, in semitones.
  const SCALE = [0, 2, 4, 7, 9];
  Sounds.scale = (step) => SCALE[step % 5] + 12 * Math.floor(step / 5);

  BT.Sounds = Sounds;
})(globalThis.BrainTease = globalThis.BrainTease || {});
