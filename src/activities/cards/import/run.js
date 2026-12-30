// The page's side of worker.js: one job at a time, and never longer than this.
(function (BT) {
  const MAX_MS = 45000;
  let running = null;

  BT.runImport = (job) => new Promise((resolve, reject) => {
    running?.stop();
    const worker = new Worker(chrome.runtime.getURL('src/activities/cards/import/worker.js'));
    const stop = (message) => {
      clearTimeout(timer);
      worker.terminate();
      running = null;
      if (message) reject(new Error(message));
    };
    const timer = setTimeout(() => stop('This took too long to read, so it was stopped. Try a smaller deck.'), job.maxMs || MAX_MS);
    running = { stop: () => stop('Replaced by a newer import.') };
    worker.onmessage = ({ data }) => { stop(data.error); resolve(data.result); };
    worker.onerror = () => stop('Could not read this. Try exporting it again.');
    worker.postMessage(job);
  });
})(globalThis.BrainTease = globalThis.BrainTease || {});
