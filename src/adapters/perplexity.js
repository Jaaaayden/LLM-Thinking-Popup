// Perplexity. UNVERIFIED: only the idle page was seen (2026-12-27), never an
// answer. The comment above each line says which public project uses it.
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
      // A guess: the page names its icons this way, e.g. #pplx-icon-search
      { selector: 'button use[href^="#pplx-icon-"][href*="stop"]', seen: null },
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
