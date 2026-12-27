// Marks 6 examples of each label as held back, by a hash of their text:
//   node tools/split-examples.mjs
// Run once, before the question rule was written. Running it again on the same
// examples picks the same ones.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const file = new URL('../test/question-examples.js', import.meta.url);
const examples = createRequire(import.meta.url)(file.pathname.replace(/^\/(\w:)/, '$1'));
const hash = (e) => createHash('sha256').update(e.text).digest('hex');
const held = new Set([true, false].flatMap((ask) =>
  examples.map((e, i) => ({ i, ask: e.ask, key: hash(e) })).filter((e) => e.ask === ask)
    .sort((a, b) => a.key.localeCompare(b.key)).slice(0, 6).map((e) => e.i)));
let i = 0;
const out = fs.readFileSync(file, 'utf8').replace(/^ {2}\{ ask: (true|false),( held: true,)?/gm,
  (_, ask) => `  { ask: ${ask},${held.has(i++) ? ' held: true,' : ''}`);
fs.writeFileSync(file, out);
console.log(`${examples.length} examples, held back: ${[...held].sort((a, b) => a - b).join(', ')}`);
