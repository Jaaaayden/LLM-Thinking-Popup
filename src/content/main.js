(async function (BT) {
  const adapter = BT.adapterFor(location.hostname);
  if (!adapter) return;

  let settings = await BT.settings.load();
  BT.settings.onChange((next) => { settings = next; });

  // Every chat has a card of its own. Going to another chat puts this one's away
  // and takes the other one's out, so only one is ever running.
  //   visits: chat -> { open, begun, unit, closed, dismissed }
  //     open       its card was up when the user left
  //     begun      in the middle of something
  //     dismissed  closed by hand: the number of that reply, to stay away from the
  //                rest of it, or 'away' once the user has left in the middle
  //     closed     closed by hand, so that it can be offered again
  // visits.js keeps the same for when the page is loaded again.
  const visits = new Map();
  const nameOf = (chat) => `${adapter.id}/${chat || `new-${crypto.randomUUID()}`}`;
  const RETURN_MS = 1200; // long enough to see whether that chat is still answering
  const LOAD_MS = 10000; // for a page that is loaded again to show its last reply
  let here = null;
  let returning = null; // timer: the chat came back on screen and nothing goes on

  const isOff = () => settings.activity === 'off' || settings.sitesOff.includes(adapter.id);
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
    onProgress: () => keepOpen(),
    // byHand: with the cross, "Close now" or Esc
    onClosed({ byHand }) {
      if (!byHand) return BT.visits.save(here, null);
      const { begun, unit } = card;
      Object.assign(visit(), { closed: true, begun, unit });
      if (detector.tracker.stage === 'answering') visit().dismissed = detector.tracker.reply;
      BT.visits.save(here, { closed: true, begun, unit });
      BT.pill.show({ text: 'Closed', action: 'Reopen', onAction: reopen });
    }
  });
  // Kept as it goes: a page that is being closed has no time to save.
  const keepOpen = () => BT.visits.save(here, { open: true, begun: card.begun, unit: card.unit });
  function open(how) {
    if (card.isOpen) return;
    visits.delete(here);
    BT.visits.save(here, { open: true, begun: !!how.begun, unit: '' });
    return card.show(here, how);
  }
  function reopen() {
    if (chrome.runtime?.id) return open({ begun: true });
    BT.pill.show({ text: 'BrainTease was updated', action: 'Reload page', onAction: () => location.reload() });
  }

  let feed = 'closed'; // closed, open, or paused while the AI asks something
  const toBackground = (message) => {
    try { chrome.runtime.sendMessage(message).catch(() => {}); } catch { /* the extension was reloaded */ }
  };

  function show(how) {
    BT.pill.hide();
    if (settings.activity !== 'feed') return open(how);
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
      const { begun, unit } = card;
      if (card.isOpen) keepOpen();
      else if (visits.get(here)?.closed) BT.visits.save(here, { closed: true, begun, unit });
      BT.visits.save(before, null);
      return;
    }
    clearTimeout(returning);
    BT.pill.hide();
    if (card.isOpen) {
      const { begun, unit } = card;
      Object.assign(visit(), { open: true, closed: false, dismissed: null, begun, unit });
      card.close();
      BT.visits.save(here, { open: true, begun, unit });
    }
    if (visits.get(here)?.dismissed === detector.tracker.reply) visit().dismissed = 'away';
    here = nameOf(to);
    if (visits.has(here)) returning = setTimeout(settle, RETURN_MS); else comeBack();
  }

  // Back in a chat whose answer is there already: no card in the way, only a
  // small offer to go on with what was begun.
  function settle() {
    if (detector.tracker.stage !== 'idle' || card.isOpen) return;
    // Kept as it is: the page may yet go on with the answer, and there is a next time.
    const { open: wasOpen, closed, begun, unit } = visit();
    if (!(wasOpen || closed) || isOff() || settings.activity === 'feed') return;
    if (wasOpen && settings.onReady === 'stay') return show({ begun });
    if (begun) BT.pill.show({ text: 'Answer ready', action: `Resume ${unit || 'it'}`, onAction: reopen });
  }

  // The page was loaded again, opened in another tab, or left before that.
  async function comeBack() {
    const chat = here;
    const { open: wasOpen, closed, begun, unit } = await BT.visits.load(chat).catch(() => null) || {};
    if ((!wasOpen && !closed) || here !== chat || visits.has(chat) || card.isOpen) return;
    visits.set(chat, { open: wasOpen, closed, begun, unit, dismissed: closed ? 'away' : null });
    const until = Date.now() + LOAD_MS;
    const look = () => {
      if (here !== chat || !visits.has(chat)) return;
      if (BT.lastReply(adapter, document) || Date.now() > until) returning = setTimeout(settle, RETURN_MS);
      else returning = setTimeout(look, 250);
    };
    look();
  }

  const detector = new BT.Detector(adapter, {
    delayMs() {
      const { open: wasOpen, dismissed } = visits.get(here) || {};
      return (wasOpen || dismissed === 'away') && !detector.sentAt ? 0 : settings.startDelay * 1000;
    },
    onStart({ reply }) {
      const { open: wasOpen, begun, unit, dismissed } = visit();
      if (isOff()) return;
      // A prompt sent since then: this is another answer.
      const away = dismissed === 'away' && !detector.sentAt;
      if (away) visit().dismissed = reply;
      if (away && settings.activity !== 'feed') {
        BT.pill.show({ text: unit ? `Your ${unit}` : adapter.name, action: 'Reopen', onAction: reopen, stay: true });
      }
      if (visit().dismissed === reply) return;
      visits.delete(here);
      show({ begun: wasOpen && begun && !detector.sentAt });
    },
    onStage(stage, how) {
      if (stage === 'ready') {
        const { closed, begun, unit } = visit();
        if (closed) visits.set(here, { closed, begun, unit }); else visits.delete(here);
        if (BT.pill.stays) BT.pill.hide();
      }
      // It waits for the user; if it then goes on by itself, so does the offer.
      if (stage === 'question' && BT.pill.stays) {
        BT.pill.hide();
        visit().dismissed = 'away';
      }
      card.setWait(stage, how);
      feedStage(stage);
    },
    onChat
  });
  here = nameOf(detector.chat);
  await comeBack();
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
