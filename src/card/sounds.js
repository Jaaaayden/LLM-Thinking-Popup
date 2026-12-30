(function (BT) {
  const FILES = {
    success: 'success-sound', error: 'error-sound', illegal: 'illegal', moveSelf: 'move-self',
    moveOpponent: 'move-opponent', capture: 'capture', castle: 'castle', promote: 'promote', check: 'move-check'
  };

  class Sounds {
    constructor(enabled) {
      this.enabled = enabled;
      this.loaded = {};
    }

    play(name) {
      if (!this.enabled) return;
      const sound = this.loaded[name] ||= new Audio(`/assets/${FILES[name]}.mp3`);
      sound.volume = 0.5;
      sound.currentTime = 0;
      sound.play().catch(() => {}); // Chrome blocks sound before the first click
    }

    playMove(move, { byOpponent = false, check = false } = {}) {
      if (check) return this.play('check');
      if (move.captured) return this.play('capture');
      if (/[kq]/.test(move.flags)) return this.play('castle');
      if (move.promotion) return this.play('promote');
      this.play(byOpponent ? 'moveOpponent' : 'moveSelf');
    }
  }

  BT.Sounds = Sounds;
})(globalThis.BrainTease);
