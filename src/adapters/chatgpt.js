// ChatGPT. UNVERIFIED: nobody has checked these selectors on the live site for us.
// The comment above each one says which public project uses it.
// To fix one, edit its line. Once seen working, set seen: 'YYYY-MM-DD'.
(function (BT) {
  BT.adapters.push({
    id: 'chatgpt',
    name: 'ChatGPT',
    host: 'chatgpt.com',
    busy: [
      // yab, seen live 2026-10-15
      { selector: 'button[data-stop-generating]', seen: null },
      // yab, seen live 2026-10-15
      { selector: 'button[aria-label^="Stop generating" i]', seen: null },
      // BrainTease 1.1; may be the older page
      { selector: 'button[data-testid="stop-button"]', seen: null },
      // yab; older page
      { selector: 'button[aria-label="Stop streaming" i]', seen: null },
      // BrainTease 1.1
      { selector: '.result-thinking', seen: null },
      // BrainTease 1.1
      { selector: '[data-testid="thinking-indicator"]', seen: null }
    ],
    // Only used to notice a sent prompt that no busy selector reacts to.
    send: [
      // agent-tincan
      { selector: 'button[data-testid="send-button"]', seen: null },
      // agent-tincan
      { selector: 'button[aria-label^="Send" i]', seen: null }
    ]
  });
})(globalThis.BrainTease);
