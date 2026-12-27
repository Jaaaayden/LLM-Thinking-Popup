// Reads untrusted files and text away from the page, which ends this worker if
// it takes too long. In: { file } or { text, options } or { blocks }.
importScripts('../../../../lib/fzstd.min.js', '../parse.js', 'html.js', 'zip.js', 'sqlite.js', 'anki.js', 'delimited.js', 'guess.js', 'read.js');

onmessage = async ({ data: { file, text, options, blocks, name } }) => {
  const { importer, ImportError } = globalThis.BrainTease;
  try {
    const result = file ? await importer.fromFile(file) : blocks ? importer.fromBlocks(blocks, name) : importer.fromText(text, options);
    postMessage({ result });
  } catch (error) {
    if (!(error instanceof ImportError)) console.warn('[BrainTease] import:', error);
    postMessage({ error: error instanceof ImportError ? error.message : 'Could not read this. Try exporting it again.' });
  }
};
