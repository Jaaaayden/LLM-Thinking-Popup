// Gemini. UNVERIFIED: nobody has checked these selectors on the live site for us.
// The comment above each one says which public project uses it.
// To fix one, edit its line. Once seen working, set seen: 'YYYY-MM-DD'.
(function (BT) {
  BT.adapters.push({
    id: 'gemini',
    name: 'Gemini',
    host: 'gemini.google.com',
    chat: /^\/(?:u\/\d+\/)?(?:app|gem\/[^/]+)\/([^/]+)/,
    busy: [
      // ttokttok-pet and chatgpt-gemini-timeline, 2026-10
      { selector: '.send-button.stop', seen: null },
      // BrainTease 1.1, Ophel
      { selector: 'button mat-icon[fonticon="stop"]', seen: null },
      // owner's own fix; English only
      { selector: 'button[aria-label="Stop response" i]', seen: null }
    ],
    ask: [],
    reply: [
      // agent-tincan
      { selector: 'message-content', seen: null },
      { selector: 'model-response', seen: null }
    ],
    send: [
      // agent-tincan
      { selector: 'button.send-button:not(.stop)', seen: null }
    ]
  });
})(globalThis.BrainTease);
