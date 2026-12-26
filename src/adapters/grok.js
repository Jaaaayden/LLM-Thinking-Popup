// Grok. UNVERIFIED: nobody has checked these selectors on the live site for us.
// The comment above each one says which public project uses it.
// To fix one, edit its line. Once seen working, set seen: 'YYYY-MM-DD'.
(function (BT) {
  BT.adapters.push({
    id: 'grok',
    name: 'Grok',
    host: 'grok.com',
    busy: [
      // PreMiD, llm-wait-injector, agent-tincan; English only
      { selector: 'button[aria-label="Stop model response" i]', seen: null },
      // OneClickPrompts, noted 2026-12
      { selector: 'button[data-testid="composer-stop"]', seen: null },
      // agent-tincan
      { selector: '[data-streaming="true"]', seen: null }
    ],
    // Only used to notice a sent prompt that no busy selector reacts to.
    send: [
      // agent-tincan
      { selector: 'button[type="submit"][aria-label="Submit" i]', seen: null }
    ]
  });
})(globalThis.BrainTease);
