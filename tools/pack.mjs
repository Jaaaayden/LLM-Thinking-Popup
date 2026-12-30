// Copies only what the extension needs to dist/braintease, for the store:
//   npm run pack
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const out = path.join(root, 'dist', 'braintease');
fs.rmSync(out, { recursive: true, force: true });
for (const name of ['manifest.json', 'LICENSE', 'assets', 'data', 'lib', 'popup', 'src']) {
  fs.cpSync(path.join(root, name), path.join(out, name), { recursive: true });
}
console.log(out);
