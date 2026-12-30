// Runs the extension's plain scripts in Node and returns their shared namespace.
const path = require('node:path');
const ROOT = path.join(__dirname, '..', '..');

module.exports = function load(...files) {
  for (const file of files) require(path.join(ROOT, file));
  return globalThis.BrainTease;
};
module.exports.ROOT = ROOT;
