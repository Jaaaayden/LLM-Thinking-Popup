// Grok. UNVERIFIED: nobody has checked these selectors on the live site for us.
// The comment above each one says which public project uses it.
// To fix one, edit its line. Once seen working, set seen: 'YYYY-MM-DD'.
(function (BT) {
  BT.adapters.push({
    id: 'grok',
    name: 'Grok',
    host: 'grok.com',
    chat: /^\/c\/([^/]+)/,
    busy: [
      // voyager, captured live by its author 2026-11-16
      { selector: '[data-testid="composer-stop"]', seen: null },
      // agent-tincan
      { selector: '[data-streaming="true"]', seen: null },
      // PreMiD, llm-wait-injector, agent-tincan; English only
      { selector: 'button[aria-label="Stop model response" i]', seen: null }
    ],
    ask: [],
    reply: [
      // voyager
      { selector: '[data-testid="assistant-message"]', seen: null },
      // agent-tincan
      { selector: 'div[id^="response-"].items-start', seen: null }
    ],
    send: [
      // voyager
      { selector: 'button[data-testid="chat-submit"]', seen: null }
    ]
  });
})(globalThis.BrainTease);
