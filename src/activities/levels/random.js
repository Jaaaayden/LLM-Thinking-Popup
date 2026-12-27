// Repeatable random numbers: the same seed always gives the same level.
(function (BT) {
  // sfc32, started from the letters of the seed. Its 128 bits of state keep two
  // seeds from meeting, which a 32-bit generator would do after 77,000 levels.
  function seeded(seed) {
    const s = [0x9e3779b9, 0x243f6a88, 0xb7e15162, 0x71374491];
    for (const letter of String(seed)) {
      for (let i = 0; i < 4; i++) s[i] = Math.imul(s[i] ^ letter.charCodeAt(0), 0x01000193 + i * 0x35a2) ^ (s[i] >>> 13);
    }
    let [a, b, c, d] = s;
    const next = () => {
      const t = (a + b + d) | 0;
      d = (d + 1) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = ((c << 21) | (c >>> 11)) + t | 0;
      return (t >>> 0) / 4294967296;
    };
    for (let i = 0; i < 15; i++) next();
    return next;
  }

  const below = (random, n) => Math.floor(random() * n);
  const pick = (random, list) => list[below(random, list.length)];
  function shuffle(random, list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = below(random, i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  BT.random = { seeded, below, pick, shuffle };
})(globalThis.BrainTease = globalThis.BrainTease || {});
