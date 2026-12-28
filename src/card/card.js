// Runs one activity at a time inside the card's iframe.
(async function (BT) {
  const RESUME_KEY = 'resume'; // { [activity id]: saved state }
  const root = document.getElementById('root');
  const tabs = document.getElementById('tabs');
  const settings = await BT.settings.load();

  // Straight to the content script of this tab: the page cannot listen in.
  const port = await new Promise((resolve) => {
    chrome.tabs.getCurrent((tab) => {
      resolve(chrome.tabs.connect(tab.id, { frameId: 0, name: `card:${location.hash.slice(1)}` }));
    });
  });
  const send = (message) => { try { port.postMessage(message); } catch { /* card is closing */ } };

  let resume = (await chrome.storage.local.get([RESUME_KEY]))[RESUME_KEY] || {};
  let current = null; // what mount returned
  let mounts = 0;

  const ctx = {
    settings,
    sounds: new BT.Sounds(settings.sound),
    answerReady: false,
    paused: false,
    touched: () => send({ type: 'touched' }),
    started: () => send({ type: 'started' }),
    nothing: () => send({ type: 'nothing' }),
    stage: (url) => send({ type: 'stage', url }),
    finished() {
      BT.stats.update((s) => BT.stats.touchDay(s, new Date()));
      send({ type: 'finished' });
    }
  };

  // chosen: picked by hand, so it counts as begun.
  async function open(id, chosen = false) {
    const activity = BT.activities.find((a) => a.id === id) || BT.activities[0];
    const mount = ++mounts;
    current?.unmount();
    current = null;
    ctx.stage(null);
    send({ type: 'opened', unit: activity.unit, chosen });
    root.replaceChildren();
    for (const tab of tabs.children) tab.setAttribute('aria-selected', String(tab.dataset.id === activity.id));
    // Bound to this activity: one that is replaced may still save on its way out.
    const own = Object.assign(Object.create(ctx), {
      save(state) {
        resume = { ...resume, [activity.id]: state };
        chrome.storage.local.set({ [RESUME_KEY]: resume });
      }
    });
    const mounted = await activity.mount(root, own, resume[activity.id] || null);
    // Another tab was picked while this one loaded.
    if (mount !== mounts) return mounted.unmount();
    current = mounted;
    if (ctx.paused) current.onPause?.();
  }

  // The AI waits for the user: the activity keeps its place and takes no input.
  function pause(on) {
    if (ctx.paused === on) return;
    ctx.paused = root.inert = on;
    document.getElementById('paused').hidden = !on;
    if (on) current?.onPause?.(); else current?.onResume?.();
  }
  document.getElementById('carryOn').onclick = () => {
    pause(false);
    send({ type: 'carryOn' });
  };

  for (const { id, label } of BT.activities) {
    tabs.append(BT.el('button', {
      role: 'tab',
      'data-id': id,
      onclick() {
        BT.settings.save({ activity: id });
        open(id, true);
      }
    }, label));
  }

  addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (!ctx.paused) {
      if (e.key !== 'Escape') ctx.touched();
      if (current?.onKey?.(e)) return e.preventDefault();
    }
    if (e.key === 'Escape') send({ type: 'close' });
  });
  root.addEventListener('pointerdown', () => ctx.touched());
  let noticed = 0;
  addEventListener('pointermove', (e) => {
    if (e.timeStamp - noticed < 400) return;
    noticed = e.timeStamp;
    send({ type: 'noticed' });
  });

  port.onMessage.addListener(({ type, over, asking, state }) => {
    if (type === 'wait') {
      const ready = over && !ctx.answerReady;
      ctx.answerReady = over;
      pause(asking);
      if (ready) current?.onReady?.();
    }
    if (type === 'player') current?.onPlayer?.(state);
    if (type === 'closing') {
      current?.unmount();
      current = null;
    }
  });

  await open(settings.activity);
})(globalThis.BrainTease);
