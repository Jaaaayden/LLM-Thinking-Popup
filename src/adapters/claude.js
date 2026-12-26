// Claude. UNVERIFIED: nobody has checked these selectors on the live site for us.
// The comment above each one says which public project uses it.
// To fix one, edit its line. Once seen working, set seen: 'YYYY-MM-DD'.
(function (BT) {
  BT.adapters.push({
    id: 'claude',
    name: 'Claude',
    host: 'claude.ai',
    busy: [
      // chatwait, yab, agent-tincan
      { selector: '[data-is-streaming="true"]', seen: null },
      // CodeWebChat, chatgpt-gemini-timeline
      { selector: 'button[data-testid="chat-input-stop"]', seen: null },
      // yab, agent-tincan; English only
      { selector: 'button[aria-label^="Stop response" i]', seen: null }
    ],
    // Only used to notice a sent prompt that no busy selector reacts to.
    send: [
      // agent-tincan
      { selector: 'button[aria-label^="Send" i]', seen: null }
    ]
  });
})(globalThis.BrainTease);
