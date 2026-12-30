// How each site's page is built, as one mock per site. Used by the adapter
// tests in jsdom and by the end-to-end chat page. Attributes only; the text is
// ours. `seen` is the date the structure was noted from the live page, or null
// when it is put together from what other projects report.
//   turns   [{ you, answer, writing }]; answer is HTML
//   state   idle, typed, answering or asking
(function (root) {
  const button = (attrs, on = true) => (on ? `<button ${attrs}></button>` : '');

  const SHOT = ['letters', 'plain'];
  const BADGE = 'width:34px;height:34px;display:flex;align-items:center;justify-content:center;border-radius:8px;background:#8883';
  const sites = {
    chatgpt: {
      seen: '2026-12-27',
      url: 'https://chatgpt.com/',
      chatUrl: (id) => `/c/${id}`,
      page: ({ turns, state }) => `<div data-sidebar-awaiting-input="false"></div>
        <main data-app-action-timeline-scroll aria-busy="true">${turns.map((t, i) => `
          <div data-virtualized-turn data-turn-key="${i}" data-talvt-turn-state="${t.writing ? 'in_progress' : 'complete'}">
            <div data-user-message-bubble>${t.you}</div>
            <div data-chatgpt-assistant-response ${t.writing ? '' : 'data-final-response'}>
              <div data-markdown-text-style="assistant-message">${t.answer}</div>${button('aria-label="Copy"', !t.writing)}</div>
          </div>`).join('')}</main>
        <form>{box}${state === 'typed' ? button('type="submit" id="send" aria-label="Send" data-composer-primary-action')
          : state === 'answering' ? button('type="button" aria-label="Stop" data-composer-primary-action')
            : button('type="button" aria-label="Start Voice" data-composer-primary-action data-composer-voice-start="true"')}</form>`,
      box: 'role="textbox" data-composer-markdown'
    },
    claude: { // SHOT: cards as on the screenshots, where Claude shows no Stop button
      seen: '2026-12-27', // except the two cards
      url: 'https://claude.ai/new',
      chatUrl: (id) => `/chat/${id}`,
      page: ({ turns, state, card }) => `<main>${turns.map((t, i) => `
          <div data-testid="user-message">${t.you}</div>
          <div data-testid="assistant-message" data-turn-key="${i}" data-is-streaming="${!!t.writing && !SHOT.includes(card)}" ${t.writing ? 'data-busy' : ''}>
            <span class="sr-only">Claude responded: ${t.answer.replace(/<[^>]+>/g, '')}</span><div>${t.answer}</div>${button('aria-label="Copy"', !t.writing)}</div>`).join('')}
          <div role="status" data-testid="response-status-announcer"></div></main>
        <form>${state !== 'asking' ? '' : card === 'letters' // as on a screenshot of 2026-12-29, own names unknown
          ? `<div><p>Did it notify you?</p>${['A', 'B', 'C'].map((l) => `<button type="button"><span>${l}</span><span>Yes, ${l}</span></button>`).join('')}</div>`
          : card === 'plain' // the same, if nothing in it is a button: badges, and a field in the last row
          ? `<div>${['Yes, right away', 'Yes, but late', 'No'].map((text, i) => `<div style="display:flex;gap:12px;margin:20px 0"><div style="${BADGE}">${'ABC'[i]}</div><div>${text}</div></div>`).join('')}
            <div style="display:flex;gap:12px"><div style="${BADGE}">D</div><input placeholder="Something else"></div></div>`
          : card === 'permission'
          ? '<div data-approval-prompt><p>Claude wants to use a tool</p><button>Allow once</button><button>Deny</button></div>'
          : '<div data-approval-prompt><div data-ask-user-input-banner data-cds="AskUserQuestion"><p>How many hours a day?</p><div role="listbox"><div role="option">1</div><div role="option">2</div></div></div></div>'}
          {box}${button('type="submit" id="send" data-testid="chat-input-send" aria-label="Send message"', state === 'typed')}
          ${button('type="button" data-testid="chat-input-stop" aria-label="Stop response"', state === 'answering' || (state === 'asking' && !SHOT.includes(card)))}</form>`,
      box: 'role="textbox" data-testid="chat-input" data-composer-editor="marlin"',
      cards: true
    },
    gemini: {
      seen: '2026-12-27',
      url: 'https://gemini.google.com/app',
      chatUrl: (id) => `/app/${id}`,
      page: ({ turns, state }) => `<main>${turns.map((t) => `<user-query>${t.you}</user-query>
          <model-response aria-busy="true">${t.writing && !t.answer ? '<pending-response></pending-response>' : ''}<message-content>${t.answer}</message-content></model-response>`).join('')}</main>
        <input-area-v2>{box}${state === 'typed' ? '<button id="send" class="send-button" aria-label="Send message"><mat-icon fonticon="arrow_upward"></mat-icon></button>'
          : state === 'answering' ? '<button class="send-button stop" aria-label="Stop response"><mat-icon fonticon="stop"></mat-icon></button>' : ''}</input-area-v2>
        <button aria-label="Stop sharing this chat"></button>`,
      box: 'role="textbox" data-placeholder="Ask Gemini"'
    },
    grok: {
      seen: '2026-12-27',
      url: 'https://grok.com/',
      chatUrl: (id) => `/c/${id}`,
      page: ({ turns, state }) => `<main data-testid="chat-transcript-scroller">${turns.map((t) => `
          <div data-testid="user-message">${t.you}</div><div data-testid="assistant-message" role="article"><div data-response-markdown>${t.answer || 'Grok Thinking'}</div>${t.asked || (t.writing && state === 'asking') ? `<div data-testid="conversation-question">${state !== 'asking' ? 'Q: hours? A: 2' : `
            <section data-testid="question-tray" data-slot="request-card-root" aria-label="Grok is asking a question"><form data-slot="questionnaire-root"><fieldset>
              <label role="option"><input type="radio" name="q">1 hour</label><label role="option"><input type="radio" name="q">2 hours</label></fieldset></form></section>`}</div>` : ''}${t.writing ? '' : '<button>Explain more?</button>'}</div>`).join('')}</main>
        <form data-composer><div data-testid="chat-input">{box}</div>${state === 'answering'
          ? button('type="button" data-testid="composer-stop" aria-label="Stop"')
          : `<button type="submit" id="send" data-composer-action="send" data-testid="chat-submit" ${state === 'typed' ? '' : 'disabled'}></button><button type="button" data-composer-action="voice"></button>`}</form>`,
      box: 'role="textbox" data-query-bar-editor'
    },
    perplexity: {
      seen: '2026-12-27',
      url: 'https://www.perplexity.ai/',
      chatUrl: (id) => `/session/${id}`,
      page: ({ turns, state }) => `<main aria-busy="true">${turns.map((t) => `<h1 class="group/user-bubble"><span data-renderer="lm">${t.you}</span></h1>
          <div data-workflow-final-text><div data-renderer="lm">${t.answer}</div></div>${t.writing ? '' : '<button>How does the Calvin cycle work?</button>'}`).join('')}</main>
        <div>{box}${state === 'answering'
          ? '<button type="button" aria-label="Stop response (Esc)"><svg><use href="#pplx-icon-player-stop-filled"></use></svg></button>'
          : button('type="button" id="send" aria-label="Submit"', state === 'typed')}</div>`,
      box: 'id="ask-input" data-lexical-editor="true"'
    }
  };

  // The whole body, with an empty or filled message box.
  const render = (id, view, text = '') => sites[id].page({ turns: [], ...view })
    .replace('{box}', `<div class="box" contenteditable="true" ${sites[id].box}>${text}</div>`);

  if (typeof module === 'object') module.exports = { sites, render }; else root.mock = { sites, render };
})(globalThis);
