(async function (BT) {
  const adapter = BT.adapterFor(location.hostname);
  if (!adapter) return;

  let settings = await BT.settings.load();
  BT.settings.onChange((next) => { settings = next; });

  // Every chat has a card of its own. Going to another chat puts this one's away
  // and takes the other one's out, so only one is ever running.
  //   visits: chat -> { open, begun, unit, dismissed }
  //     open       its card was up when the user left
  //     begun      in the middle of something
  //     dismissed  closed by hand: the number of that reply, to stay away from the
  //                rest of it, or 'away' once the user has left in the middle
  const visits = new Map();
  const nameOf = (chat) => `${adapter.id}/${chat || `new-${crypto.randomUUID()}`}`;
  const RETURN_MS = 1200; // long enough to see whether that chat is still answering
  let here = null;
  let returning = null; // timer: the chat came back on screen and nothing goes on

  const visit = () => {
    if (!visits.has(here)) visits.set(here, {});
    return visits.get(here);
  };

  const card = new BT.Card({
    site: adapter.name,
    closes: () => settings.onReady === 'close',
    fullView: () => settings.view === 'full',
    saveView(full) {
      settings.view = full ? 'full' : 'small';
      BT.settings.save({ view: settings.view });
    },
    // byHand: with the cross, "Close now" or Esc
    onClosed({ byHand }) {
      if (!byHand) return;
      if (detector.tracker.stage === 'answering') visit().dismissed = detector.tracker.reply;
      BT.pill.show({ text: 'Closed', action: 'Reopen', onAction: reopen });
    }
  });
  function reopen() {
    visit().dismissed = null;
    card.show(here, { begun: true });
  }

  let feed = 'closed'; // closed, open, or paused while the AI asks something
  const toBackground = (message) => {
    try { chrome.runtime.sendMessage(message).catch(() => {}); } catch { /* the extension was reloaded */ }
  };

  function show(how) {
    BT.pill.hide();
    if (settings.activity !== 'feed') return card.show(here, how);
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

  function onChat({ to, renamed }) {
    if (renamed) { // the same chat, with its real address
      const before = here;
      here = nameOf(to);
      if (visits.has(before)) visits.set(here, visits.get(before));
      visits.delete(before);
      card.rename(here);
      return;
    }
    clearTimeout(returning);
    BT.pill.hide();
    if (card.isOpen) {
      Object.assign(visit(), { open: true, begun: card.begun, unit: card.unit });
      card.close();
    }
    if (visits.get(here)?.dismissed === detector.tracker.reply) visit().dismissed = 'away';
    here = nameOf(to);
    if (visits.has(here)) returning = setTimeout(settle, RETURN_MS);
  }

  // Back in a chat whose answer is there already: no card in the way, only a
  // small offer to go on with what was begun.
  function settle() {
    if (detector.tracker.stage !== 'idle' || card.isOpen) return;
    const { open, begun, unit } = visit();
    visits.delete(here);
    if (!open || settings.activity === 'off') return;
    if (settings.onReady === 'stay') show({ begun });
    else if (begun) BT.pill.show({ text: 'Answer ready', action: `Resume ${unit || 'it'}`, onAction: () => card.show(here, { begun: true }) });
  }

  const detector = new BT.Detector(adapter, {
    delayMs: () => (visits.get(here)?.open ? 0 : settings.startDelay * 1000),
    onStart({ reply }) {
      const { open, begun, dismissed } = visit();
      if (dismissed === 'away') visit().dismissed = reply;
      if (visit().dismissed === reply || settings.activity === 'off' || settings.sitesOff.includes(adapter.id)) return;
      visits.delete(here);
      show({ begun: open && begun });
    },
    onStage(stage, how) {
      if (stage === 'ready') visits.delete(here);
      card.setWait(stage, how);
      feedStage(stage);
    },
    onChat
  });
  here = nameOf(detector.chat);
  detector.init();

  // From the popup.
  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message.type === 'open') show({ begun: true });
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
