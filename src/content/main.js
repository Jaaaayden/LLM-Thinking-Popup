(async function (BT) {
  const adapter = BT.adapterFor(location.hostname);
  if (!adapter) return;

  let settings = await BT.settings.load();
  BT.settings.onChange((next) => { settings = next; });

  let closedReply = null; // closed by hand: stay away for the rest of that reply
  const card = new BT.Card({
    site: adapter.name,
    closes: () => settings.onReady === 'close',
    fullView: () => settings.view === 'full',
    saveView(full) {
      settings.view = full ? 'full' : 'small';
      BT.settings.save({ view: settings.view });
    },
    onClosed() { if (detector.tracker.stage === 'answering') closedReply = detector.tracker.reply; }
  });
  let feed = 'closed'; // closed, open, or paused while the AI asks something
  const toBackground = (message) => {
    try { chrome.runtime.sendMessage(message).catch(() => {}); } catch { /* the extension was reloaded */ }
  };

  function show() {
    if (settings.activity !== 'feed') return card.show();
    feed = 'open';
    toBackground({
      type: 'feed-open',
      site: settings.feedSite,
      screen: { left: screen.availLeft, top: screen.availTop, width: screen.availWidth, height: screen.availHeight }
    });
  }

  function feedStage(stage) {
    if (stage === 'answering') {
      if (feed === 'paused') show();
      return;
    }
    if (feed === 'open') toBackground({ type: 'feed-ready', then: settings.feedOnReady });
    if (feed !== 'closed') feed = stage === 'question' ? 'paused' : 'closed';
  }

  const detector = new BT.Detector(adapter, {
    delayMs: () => settings.startDelay * 1000,
    onStart({ reply }) {
      if (reply !== closedReply && settings.activity !== 'off' && !settings.sitesOff.includes(adapter.id)) show();
    },
    onStage(stage, how) {
      card.setWait(stage, how);
      feedStage(stage);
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
        stage: detector.tracker.stage,
        busy: BT.checkSelectors(adapter.busy, document),
        ask: BT.checkSelectors(adapter.ask, document),
        reply: BT.checkSelectors(adapter.reply, document),
        send: BT.checkSelectors(adapter.send, document)
      });
    }
  });
})(globalThis.BrainTease);
