// Perplexity. UNVERIFIED: nobody has checked these selectors on the live site for us.
// The comment above each one says which public project uses it.
// To fix one, edit its line. Once seen working, set seen: 'YYYY-MM-DD'.
(function (BT) {
  BT.adapters.push({
    id: 'perplexity',
    name: 'Perplexity',
    host: 'www.perplexity.ai',
    chat: /^\/(?:search|thread)\/(?!new(?:\/|$))([^/]+)/,
    busy: [
      // yab, agent-tincan, Prompt-Navigator
      { selector: 'button[data-testid="stop-generating-response-button"]', seen: null },
      // yab, seen live by its author 2026-10-15; English only
      { selector: 'button[aria-label^="Stop response" i]', seen: null },
      // yab, chatgpt-gemini-timeline; English only
      { selector: 'button[aria-label="Stop" i]', seen: null }
    ],
    ask: [],
    reply: [
      // agent-tincan
      { selector: '[id^="markdown-content-"]', seen: null },
      // Prompt-Navigator
      { selector: '.prose', seen: null }
    ],
    send: [
      // agent-tincan, checked live by its author
      { selector: 'button[aria-label="Submit" i]', seen: null },
      { selector: 'button[data-testid="submit-button"]', seen: null }
    ]
  });
})(globalThis.BrainTease);
