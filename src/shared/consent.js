// The store asks for a yes before an extension reads a page. Until then nothing on
// the page is looked at: main.js waits here. Asked once, on a chat site or in the popup.
(function (BT) {
  const KEY = 'agreed'; // the version of the text that was agreed to
  const VERSION = 1; // raise it when what is read or sent changes
  const POLICY = 'https://jaydenle.com/braintease/privacy';
  const text = (site) => [
    `It looks at this page to see when ${site} is answering, and reads the last message to see whether it asks you something.`,
    'Nothing from your chats is sent anywhere. Cards you make from a chat are kept in your browser.'
  ];

  const given = async () => (await chrome.storage.local.get([KEY]))[KEY] >= VERSION;
  const give = () => chrome.storage.local.set({ [KEY]: VERSION });

  const CSS = `
    :host { all: initial; position: fixed; right: 16px; top: 72px; z-index: 2147483647; font: 14px/1.45 system-ui, sans-serif;
      --bg: #fff; --text: #1f2328; --soft: #5c646d; --accent: #1f7a3d; --focus: #1f6bd0; --button: #f0f1f4; --hover: #e4e6e9; --edge: #0000001f; }
    section { box-sizing: border-box; width: min(340px, calc(100vw - 32px)); padding: 20px; border: 1px solid var(--edge); border-radius: 16px; background: var(--bg); color: var(--text); box-shadow: 0 1px 3px #0000001f, 0 12px 40px #00000033; }
    h2 { margin: 0 0 8px; font-size: 16px; } p { margin: 0 0 8px; } a { color: var(--soft); }
    div { display: flex; align-items: center; gap: 8px; margin-top: 16px; } a { margin-left: auto; font-size: 13px; }
    button { height: 34px; padding: 0 14px; border: 0; border-radius: 8px; background: var(--button); color: inherit; font: inherit; cursor: pointer; }
    button:hover { background: var(--hover); }
    button.yes, button.yes:hover { background: var(--accent); color: #fff; font-weight: 600; }
    button:focus-visible, a:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
    @media (prefers-color-scheme: dark) { :host { --bg: #202225; --text: #e8e8ea; --soft: #aeb2b9; --accent: #27834a; --focus: #8ab4ff; --button: #303338; --hover: #3c4046; --edge: #ffffff2b; } }`;

  // Resolves once the user has agreed, here, in another tab or in the popup.
  //   quiet: do not ask here, e.g. on a site that is switched off
  function ask(site, { quiet = false } = {}) {
    return new Promise((resolve) => {
      let host = null;
      const onChange = (changes, area) => {
        if (area !== 'local' || !(changes[KEY]?.newValue >= VERSION)) return;
        chrome.storage.onChanged.removeListener(onChange);
        host?.remove();
        resolve();
      };
      chrome.storage.onChanged.addListener(onChange);
      if (quiet) return;
      const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
      host = el('div', { id: 'braintease-notice' });
      const root = host.attachShadow({ mode: 'open' });
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
      root.adoptedStyleSheets = [sheet];
      const card = el('section', {},
        el('h2', {}, 'Before BrainTease starts'),
        ...text(site).map((line) => el('p', {}, line)),
        el('div', {},
          el('button', { className: 'yes', onclick: () => give() }, 'Agree and start'),
          el('button', { onclick: () => host.remove() }, 'Not now'),
          el('a', { href: POLICY, target: '_blank', rel: 'noreferrer' }, 'Privacy')));
      card.setAttribute('role', 'dialog');
      card.setAttribute('aria-label', 'Before BrainTease starts');
      root.append(card);
      document.documentElement.append(host);
    });
  }

  BT.consent = { KEY, VERSION, POLICY, text, given, give, ask };
})(globalThis.BrainTease = globalThis.BrainTease || {});
