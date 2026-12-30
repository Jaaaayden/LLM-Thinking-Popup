// Every sound is made here, from a few decaying tones and a bit of noise: no
// files, and each game has its own material. Pure, so the tests can measure it.
//   VOICES = { 'game/name': [level, ...parts] }   level: the peak, 0 to 1
//   part = { at, gain, hz, modes: [[ratio, gain, decay], ...], hold, bend, noise: [gain, decay, below, above] }
//     decay in seconds, after `hold` seconds at full strength; bend: how far the tone glides, 0.5 is half as high again;
//     noise between two frequencies
(function (BT) {
  const RATE = 44100;
  const TAIL = 6; // decays until nothing is left
  const FADE = 0.006;
  const GLIDE = 0.03;

  const WOOD = [[1, 1, 0.032], [2.3, 0.55, 0.02], [4.1, 0.3, 0.012], [6.7, 0.14, 0.007]];
  const BAR = [[1, 1, 0.2], [3.93, 0.22, 0.05], [9.5, 0.06, 0.018]]; // a marimba's
  const TINE = [[1, 1, 0.16], [2.01, 0.12, 0.07], [5.4, 0.14, 0.03]]; // a kalimba's
  const DROP = [[1, 1, 0.045], [2, 0.08, 0.02]];
  const BOX = [[1, 1, 0.038], [1.7, 0.4, 0.024]];
  const DULL = [[1, 1, 0.05], [1.5, 0.3, 0.03]];

  const BUZZ = [[1, 1, 0.014], [1.26, 0.62, 0.014], [0.79, 0.6, 0.014], [3, 0.22, 0.01], [5.4, 0.42, 0.008], [6.3, 0.2, 0.008]];

  const knock = (hz, at = 0, gain = 1) => ({ at, gain, hz, modes: WOOD, noise: [0.5, 0.004, 4200, 500] });
  const pack = (hz, at = 0, gain = 1) => ({ at, gain, hz, modes: BOX, noise: [0.7, 0.016, 1500, 200] });
  const tone = (modes, hz, at = 0, gain = 1, bend = 0) => ({ at, gain, hz, modes, bend });
  const paper = (at, gain, decay, below, above) => ({ at, gain, noise: [1, decay, below, above] });
  const buzz = (hz, at = 0, hold = 0.09, gain = 1) => ({ at, gain, hz, modes: BUZZ, hold });
  // The same four notes end every game, on its own instrument.
  const rise = (modes, root, bend) => [1, 1.25, 1.5, 2].map((up, i) => tone(modes, root * up, i * 0.075, [0.7, 0.75, 0.8, 1][i], bend));

  const VOICES = {
    'chess/move': [0.18, knock(235)],
    'chess/reply': [0.14, knock(205)],
    'chess/capture': [0.2, knock(290, 0, 0.8), knock(190, 0.032)],
    'chess/castle': [0.18, knock(235), knock(205, 0.11, 0.9)],
    'chess/promote': [0.12, knock(235), tone(BAR, 587, 0.06, 0.5), tone(BAR, 880, 0.13, 0.6)],
    'chess/check': [0.17, knock(235), tone(BAR, 740, 0.03, 0.4)],
    'chess/illegal': [0.09, knock(130)],
    'chess/wrong': [0.15, buzz(233)],
    'chess/solved': [0.08, ...rise(BAR, 392)],
    'meander/cell': [0.07, tone(DROP, 392, 0, 1, 0.45)],
    'meander/back': [0.05, tone(DROP, 392, 0, 1, -0.3)],
    'meander/number': [0.09, tone(DROP, 523, 0, 1, 0.45), tone(BAR, 784, 0.03, 0.55)],
    'meander/wrong': [0.1, tone(DULL, 150)],
    'meander/solved': [0.08, ...rise(BAR, 523, 0.04)],
    'parcels/grow': [0.07, paper(0, 1, 0.007, 2600, 700)],
    'parcels/place': [0.18, pack(150)],
    'parcels/loose': [0.1, pack(105)],
    'parcels/away': [0.1, paper(0, 1, 0.03, 2200, 500)],
    'parcels/solved': [0.1, pack(150), ...rise(BAR, 330)],
    'sudoku/number': [0.07, tone(TINE, 440)],
    'sudoku/clear': [0.07, paper(0, 1, 0.014, 3000, 800)],
    'sudoku/wrong': [0.13, buzz(277, 0, 0.055, 0.85), buzz(208, 0.095, 0.11)],
    'sudoku/solved': [0.07, ...rise(TINE, 440)],
    'cards/flip': [0.11, paper(0, 0.6, 0.02, 5000, 900), paper(0.045, 1, 0.012, 3200, 500)],
    'cards/good': [0.065, tone(TINE, 523), tone(TINE, 784, 0.07)],
    'cards/again': [0.06, tone(TINE, 330)]
  };

  // The noise is the same every time, so that a sound is too.
  function noise() {
    let seed = 7;
    return () => {
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
      return seed / 0x3fffffff - 1;
    };
  }
  const smooth = (hz) => 1 - Math.exp(-2 * Math.PI * hz / RATE);

  function add(out, { at = 0, gain = 1, hz, modes = [], hold = 0, bend = 0, noise: hiss }) {
    const from = Math.round(at * RATE);
    for (const [ratio, loud, decay] of modes) {
      let phase = 0;
      for (let i = from; i < out.length; i++) {
        const t = (i - from) / RATE;
        phase += 2 * Math.PI * hz * ratio * (1 + bend * (1 - Math.exp(-t / GLIDE))) / RATE;
        out[i] += gain * loud * Math.min(1, t / 0.0012) * Math.exp(-Math.max(0, t - hold) / decay) * Math.sin(phase);
      }
    }
    if (!hiss) return;
    const [loud, decay, below, above] = hiss;
    const next = noise();
    let [low, lower, base] = [0, 0, 0];
    for (let i = from; i < out.length; i++) {
      low += smooth(below) * (next() - low);
      lower += smooth(below) * (low - lower);
      base += smooth(above) * (lower - base);
      out[i] += gain * loud * 2 * (lower - base) * Math.exp(-(i - from) / RATE / decay);
    }
  }

  // -> samples, RATE of them a second
  function render([level, ...parts]) {
    const end = Math.max(...parts.map(({ at = 0, modes = [], hold = 0, noise: hiss }) => at + hold + TAIL * Math.max(...modes.map((m) => m[2]), hiss?.[1] || 0)));
    const out = new Float32Array(Math.ceil(end * RATE));
    for (const part of parts) add(out, part);
    let peak = 0;
    for (const x of out) peak = Math.max(peak, Math.abs(x));
    const fade = FADE * RATE;
    return out.map((x, i) => x / peak * level * Math.min(1, (out.length - 1 - i) / fade));
  }

  BT.synth = { RATE, VOICES, render, parts: { WOOD, BAR, TINE, DROP, BOX, DULL, knock, pack, tone, buzz, paper, rise } };
})(globalThis.BrainTease = globalThis.BrainTease || {});
