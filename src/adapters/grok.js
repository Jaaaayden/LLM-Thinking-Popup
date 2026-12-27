// Grok. Lines with a date were seen working on the live site that day, free plan.
// The others come from the public projects named above them.
// To fix a line, edit it. Once seen working, set seen: 'YYYY-MM-DD'.
(function (BT) {
  BT.adapters.push({
    id: 'grok',
    name: 'Grok',
    host: 'grok.com',
    chat: /^\/c\/([^/]+)/,
    busy: [
      // Up from 1 s after Enter to the end. aria-busy is no sign.
      { selector: '[data-testid="composer-stop"]', seen: '2026-12-27' },
      // The same button by its label, should the id change; English only
      { selector: 'form button[aria-label="Stop" i]', seen: null },
      // agent-tincan
      { selector: '[data-streaming="true"]', seen: null }
    ],
    // No card was seen. The suggestions under an answer are not questions.
    ask: [],
    reply: [
      { selector: '[data-testid="assistant-message"] [data-response-markdown]', seen: '2026-12-27' },
      { selector: '[data-testid="assistant-message"]', seen: '2026-12-27' }
    ],
    send: [
      { selector: '[data-testid="chat-submit"]', seen: '2026-12-27' }
    ]
  });
})(globalThis.BrainTease);
