(async function (BT) {
  const adapter = BT.adapterFor(location.hostname);
  if (!adapter) return;

  let settings = await BT.settings.load();
  BT.settings.onChange((next) => { settings = next; });

  const card = new BT.Card({ onReady: () => settings.onReady });
  let feedOpen = false;
  const toBackground = (message) => {
    try { chrome.runtime.sendMessage(message).catch(() => {}); } catch { /* the extension was reloaded */ }
  };

  function show() {
    if (settings.activity !== 'feed') return card.show();
    feedOpen = true;
    toBackground({
      type: 'feed-open',
      site: settings.feedSite,
      screen: { left: screen.availLeft, top: screen.availTop, width: screen.availWidth, height: screen.availHeight }
    });
  }

  const detector = new BT.Detector(adapter, {
    delayMs: () => settings.startDelay * 1000,
    onStart() {
      if (settings.activity !== 'off' && !settings.sitesOff.includes(adapter.id)) show();
    },
    onReady() {
      card.ready();
      if (feedOpen) toBackground({ type: 'feed-ready', then: settings.feedOnReady });
      feedOpen = false;
    }
  });
  detector.init();

  // From the popup.
  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message.type === 'open') show();
    if (message.type === 'check') {
      reply({
        id: adapter.id,
        name: adapter.name,
        busy: BT.checkSelectors(adapter.busy, document),
        send: BT.checkSelectors(adapter.send, document)
      });
    }
  });
})(globalThis.BrainTease);
