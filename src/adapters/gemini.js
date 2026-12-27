// Gemini. Lines with a date were seen working on the live site that day.
// To fix a line, edit it. Once seen working, set seen: 'YYYY-MM-DD'.
(function (BT) {
  BT.adapters.push({
    id: 'gemini',
    name: 'Gemini',
    host: 'gemini.google.com',
    chat: /^\/(?:u\/\d+\/)?(?:app|gem\/[^/]+)\/([^/]+)/,
    busy: [
      // The send button turns into Stop. Up from 0.5 s to the end.
      { selector: '.send-button.stop', seen: '2026-12-27' },
      { selector: 'mat-icon[fonticon="stop"]', seen: '2026-12-27' },
      // In the chat itself, but only until the first words arrive.
      { selector: 'pending-response', seen: '2026-12-27' }
      // aria-busy is no sign: it stays on for 5 s after the end.
    ],
    // No card was seen. A "connect your Google apps" dialog is not a question.
    ask: [],
    reply: [
      { selector: 'message-content', seen: '2026-12-27' }
    ],
    send: [
      { selector: '.send-button:not(.stop)', seen: '2026-12-27' }
    ]
  });
})(globalThis.BrainTease);
