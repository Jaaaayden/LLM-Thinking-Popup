// "Make cards": asks the chat page under this card for its answer and opens the
// import preview with it. Runs only on a click. Returns a message on failure.
(function (BT) {
  const DRAFT = 'cardDraft'; // in storage.session: gone when the browser closes

  BT.makeCards = async () => {
    const tab = await chrome.tabs.getCurrent();
    let answer = null;
    try { answer = await chrome.tabs.sendMessage(tab.id, { type: 'read-answer' }, { frameId: 0 }); } catch { /* the tab must be reloaded */ }
    if (!answer) return 'Reload this tab first.';
    if (!answer.blocks.length) return 'Select the text, then press again.';
    await chrome.storage.session.set({ [DRAFT]: answer });
    await chrome.tabs.create({ url: chrome.runtime.getURL('src/notes/notes.html#draft'), openerTabId: tab.id, index: tab.index + 1 });
    return '';
  };

  // Hands the draft over once.
  BT.takeDraft = async () => {
    const draft = (await chrome.storage.session.get([DRAFT]))[DRAFT] || null;
    await chrome.storage.session.remove([DRAFT]);
    return draft;
  };
})(globalThis.BrainTease = globalThis.BrainTease || {});
