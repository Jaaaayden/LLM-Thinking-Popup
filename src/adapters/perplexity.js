// Perplexity. Lines with a date were seen working on the live site that day, free
// plan. The others come from the public projects named above them.
// To fix a line, edit it. Once seen working, set seen: 'YYYY-MM-DD'.
(function (BT) {
  BT.adapters.push({
    id: 'perplexity',
    name: 'Perplexity',
    host: 'www.perplexity.ai',
    chat: /^\/(?:session|search|thread)\/(?!new(?:\/|$))([^/]+)/,
    busy: [
      // The stop button by its icon, up from 1.4 s after Enter to the end
      { selector: 'button:has(use[href*="player-stop"])', seen: '2026-12-27' },
      // The same button by its label; English only
      { selector: 'button[aria-label^="Stop response" i]', seen: '2026-12-27' },
      // yab, agent-tincan, Prompt-Navigator
      { selector: 'button[data-testid="stop-generating-response-button"]', seen: null }
      // aria-busy is no sign: it is also on when idle.
    ],
    // It asks in plain text. Suggested follow-ups are not questions from the AI.
    ask: [],
    reply: [
      { selector: '[data-workflow-final-text]', seen: '2026-12-27' },
      // agent-tincan
      { selector: '[id^="markdown-content-"]', seen: null }
    ],
    send: [
      { selector: 'button[aria-label="Submit" i]', seen: '2026-12-27' },
      // agent-tincan
      { selector: 'button[data-testid="submit-button"]', seen: null }
    ]
  });
})(globalThis.BrainTease);
