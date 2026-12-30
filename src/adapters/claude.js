// Claude. Lines with a date were seen working on the live site that day (Max
// plan). The others come from the public projects named above them.
// To fix a line, edit it. Once seen working, set seen: 'YYYY-MM-DD'.
(function (BT) {
  BT.adapters.push({
    id: 'claude',
    name: 'Claude',
    host: 'claude.ai',
    chat: /^\/chat\/([^/]+)/,
    // Both show from 0.8 s after Send, also while a tool runs.
    busy: [
      { selector: '[data-testid="assistant-message"][data-is-streaming="true"]', seen: '2026-12-27' },
      { selector: '[data-testid="chat-input-stop"]', seen: '2026-12-27' }
    ],
    // NOT seen live. If they miss, the text of the reply still decides, and at
    // worst the card says "Answer ready" and the puzzle is kept.
    ask: [
      // The same card by what it shows: choices marked A, B, C (a screenshot of 2026-12-29)
      { selector: '(choices marked A, B, C)', find: BT.lettered, seen: null },
      { selector: '(letters A, B in boxes)', find: BT.badges, seen: null },
      // The question card with choices: RTLY, claude-desktop-rtl, claude-rethought
      { selector: '[data-ask-user-input-banner]', seen: null },
      // "Allow this tool?": claude-rethought
      { selector: '[data-approval-prompt]', seen: null }
    ],
    reply: [
      { selector: '[data-testid="assistant-message"]', seen: '2026-12-27' }
    ],
    send: [
      { selector: '[data-testid="chat-input-send"]', seen: '2026-12-27' }
    ]
  });
})(globalThis.BrainTease);
