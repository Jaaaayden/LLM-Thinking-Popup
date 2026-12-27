// A worker that makes levels, so that a hard one never holds up the card.
importScripts('random.js', '../meander/puzzle.js', '../parcels/puzzle.js');
onmessage = ({ data: { game, difficulty, seed } }) =>
  postMessage({ difficulty, level: globalThis.BrainTease[game].generate(difficulty, seed) });
