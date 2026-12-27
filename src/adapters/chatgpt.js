// ChatGPT. Lines with a date were seen working on the live site that day, signed
// in, free plan. The others come from public projects named above them; ChatGPT
// serves more than one page, and signed-out visitors get another one.
// To fix a line, edit it. Once seen working, set seen: 'YYYY-MM-DD'.
(function (BT) {
  BT.adapters.push({
    id: 'chatgpt',
    name: 'ChatGPT',
    host: 'chatgpt.com',
    chat: /\/c\/([^/]+)/,
    busy: [
      // One button holds Voice, Send and Stop in turn; only Stop is a plain
      // button without the voice mark. aria-busy is no sign: it is also idle.
      // Dictation was not seen; its label is ruled out to be safe.
      { selector: 'button[data-composer-primary-action][type="button"]:not([data-composer-voice-start], [aria-label*="dictat" i])', seen: '2026-12-27' },
      // The turn itself. Starts about 2 s later and ends together.
      { selector: '[data-talvt-turn-state="in_progress"]', seen: '2026-12-27' },
      // The signed-out page: ttokttok-pet and ChatGo, 2026-10
      { selector: '[data-composer-submit][data-stop-generating]', seen: null },
      { selector: '[data-message-streaming="true"]', seen: null },
      // The page before September 2026
      { selector: 'button[data-testid="stop-button"]', seen: null }
    ],
    // It asked its multiple choice question as plain text, so the text rule does
    // the work. A rating or upgrade prompt after an answer is not a question.
    ask: [],
    reply: [
      { selector: '[data-chatgpt-assistant-response]', seen: '2026-12-27' },
      // agent-tincan, chatgo; older and signed-out pages
      { selector: '[data-message-author-role="assistant"]', seen: null },
      { selector: '[data-assistant-markdown]', seen: null }
    ],
    send: [
      { selector: 'button[data-composer-primary-action][type="submit"]', seen: '2026-12-27' },
      { selector: '[data-composer-submit]:not([data-stop-generating])', seen: null },
      { selector: 'button[data-testid="send-button"]', seen: null }
    ]
  });
})(globalThis.BrainTease);
