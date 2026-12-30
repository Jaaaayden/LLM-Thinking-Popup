const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./helpers/load');
const { synth, Sounds } = load('src/card/synth.js', 'src/card/sounds.js');

test('every sound starts at once, is short, and neither clips nor clicks', () => {
  for (const [name, voice] of Object.entries(synth.VOICES)) {
    const samples = synth.render(voice);
    const peak = samples.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
    assert.ok(samples.every(Number.isFinite), name);
    assert.ok(Math.abs(peak - voice[0]) < 0.01 && peak < 0.25, `${name}: ${peak}`);
    assert.ok(samples.findIndex((x) => Math.abs(x) > peak / 5) < 0.01 * synth.RATE, `${name} starts late`);
    assert.ok(samples.length < (name.endsWith('/solved') ? 1.5 : 1.4) * synth.RATE, `${name} is long`);
    assert.ok(Math.abs(samples[0]) < peak / 3 && Math.abs(samples.at(-1)) < 0.001, `${name} clicks`);
  }
  // One that is played for every cell of a stroke is over before the next few.
  assert.ok(synth.render(synth.VOICES['meander/cell']).length < 0.3 * synth.RATE);
});

test('every sound that is asked for exists, and every one made is used', () => {
  const files = fs.readdirSync(path.join(load.ROOT, 'src'), { recursive: true }).filter((f) => f.endsWith('.js') && !f.endsWith('synth.js'));
  const source = files.map((f) => fs.readFileSync(path.join(load.ROOT, 'src', f), 'utf8')).join('\n');
  const asked = new Set([...source.matchAll(/'((?:chess|meander|parcels|sudoku|cards)\/[a-z]+)'/g)].map((m) => m[1]));
  for (const what of ['cell', 'back', 'number', 'solved']) asked.add(`meander/${what}`); // put together from parts
  asked.add('parcels/solved');
  assert.deepStrictEqual([...asked].sort(), Object.keys(synth.VOICES).sort());
});

// An AudioContext that only writes down what starts when.
function player(state = 'running') {
  const started = [];
  let resume;
  const audio = {
    state, currentTime: 0, destination: {}, suspend() {},
    resume: () => new Promise((done) => { resume = () => { audio.state = 'running'; done(); }; }),
    createBuffer: () => ({ copyToChannel() {} }),
    createBufferSource: () => { const s = { playbackRate: {}, connect() {}, start: (at) => started.push([Number(at.toFixed(3)), Number(s.playbackRate.value.toFixed(2))]) }; return s; }
  };
  globalThis.AudioContext = function AudioContext() { return audio; };
  const sounds = new Sounds(true);
  return { sounds, audio, started, resume: () => resume(), end: () => clearTimeout(sounds.idle) };
}

test('quick ones follow each other instead of cutting each other off, and never lag behind', () => {
  const { sounds, audio, started, end } = player();
  for (let i = 0; i < 20; i++) sounds.play('meander/cell', 12); // a flick over 20 cells at once
  assert.deepStrictEqual(started, [0, 0.035, 0.07, 0.105, 0.14].map((at) => [at, 2]));
  audio.currentTime = 1;
  sounds.play('meander/cell');
  sounds.play('meander/number'); // another kind does not wait
  assert.deepStrictEqual(started.slice(5), [[1, 1], [1, 1]]);
  end();
});

test('before the first click nothing is saved up, and off means off', async () => {
  const { sounds, started, resume, end } = player('suspended');
  const { now } = performance;
  let time = 0;
  performance.now = () => time;
  sounds.play('chess/reply');
  time = 5000;
  resume();
  await new Promise(setImmediate);
  assert.deepStrictEqual(started, []); // five seconds late is too late
  sounds.enabled = false;
  sounds.play('chess/move');
  assert.deepStrictEqual(started, []);
  performance.now = now;
  end();
});
