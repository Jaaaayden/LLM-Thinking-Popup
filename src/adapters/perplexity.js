// Perplexity. UNVERIFIED: nobody has checked these selectors on the live site for us.
// The comment above each one says which public project uses it.
// To fix one, edit its line. Once seen working, set seen: 'YYYY-MM-DD'.
(function (BT) {
  BT.adapters.push({
    id: 'perplexity',
    name: 'Perplexity',
    host: 'www.perplexity.ai',
    busy: [
      // yab, seen live 2026-10-15; English only
      { selector: 'button[aria-label^="Stop response" i]', seen: null },
      // yab, agent-tincan
      { selector: 'button[data-testid="stop-generating-response-button"]', seen: null },
      // yab; English only
      { selector: 'button[aria-label="Stop" i]', seen: null }
    ],
    // Only used to notice a sent prompt that no busy selector reacts to.
    send: [
      // agent-tincan, checked live by its author
      { selector: 'button[aria-label="Submit" i]', seen: null },
      // agent-tincan
      { selector: 'button[data-testid="submit-button"]', seen: null }
    ]
  });
})(globalThis.BrainTease);
