// Gemini. UNVERIFIED: nobody has checked these selectors on the live site for us.
// The comment above each one says which public project uses it.
// To fix one, edit its line. Once seen working, set seen: 'YYYY-MM-DD'.
(function (BT) {
  BT.adapters.push({
    id: 'gemini',
    name: 'Gemini',
    host: 'gemini.google.com',
    busy: [
      // owner's own fix; English only
      { selector: 'button[aria-label="Stop response" i]', seen: null },
      // BrainTease 1.1
      { selector: 'mat-icon[fonticon="stop"]', seen: null },
      // BrainTease 1.1
      { selector: 'mat-icon[data-mat-icon-name="stop"]', seen: null },
      // BrainTease 1.1
      { selector: '.stop-button', seen: null },
      // BrainTease 1.1
      { selector: '.loading-dots', seen: null },
      // BrainTease 1.1
      { selector: '.generating-text', seen: null },
      // BrainTease 1.1; the most general one, suspect it first if a card never ends
      { selector: '[data-loading="true"]', seen: null },
      // BrainTease 1.1
      { selector: '.response-loading', seen: null }
    ],
    // Only used to notice a sent prompt that no busy selector reacts to.
    send: [
      // agent-tincan
      { selector: 'button.send-button', seen: null },
      // agent-tincan
      { selector: 'button[aria-label^="Send" i]', seen: null }
    ]
  });
})(globalThis.BrainTease);
