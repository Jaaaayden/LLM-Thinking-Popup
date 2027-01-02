// Runs one activity at a time inside the card's iframe.
(async function (BT) {
  // Every chat keeps its own place: { activity, at, states: { [activity id]: saved } }
  // under `place:` and the chat. What all chats share is under `shared:` and the
  // activity. The oldest places go once there are too many.
  const PLACES_KEY = 'places'; // [[chat, last used], ...]
  const MOST_PLACES = 40;
  const root = document.getElementById('root');
  const tabs = document.getElementById('tabs');
  const settings = await BT.settings.load();
  const from = new URLSearchParams(location.hash.slice(1));
  let chat = from.get('chat') || 'any';

  // Straight to the content script of this tab: the page cannot listen in.
  const port = await new Promise((resolve) => {
    chrome.tabs.getCurrent((tab) => {
      resolve(chrome.tabs.connect(tab.id, { frameId: 0, name: `card:${from.get('id')}` }));
    });
  });
  const send = (message) => { try { port.postMessage(message); } catch { /* card is closing */ } };

  // A card that is still open after the extension was updated can no longer save.
  // It goes on working, and says so once.
  let lost = false;
  function write(values) {
    try {
      chrome.storage.local.set(values).catch(gone);
    } catch { gone(); }
  }
  function gone() {
    if (lost) return;
    lost = true;
    document.body.append(BT.el('p', { id: 'updated', role: 'alert' }, 'BrainTease was updated. Reload this tab to keep saving.'));
  }

  const placeKey = () => `place:${chat}`;
  let place = { states: {}, ...(await chrome.storage.local.get([placeKey()]))[placeKey()] };
  const savePlace = () => write({ [placeKey()]: place });
  async function usePlace(before) {
    const list = (await chrome.storage.local.get([PLACES_KEY]))[PLACES_KEY] || [];
    const next = [...list.filter(([name]) => name !== chat && name !== before), [chat, Date.now()]];
    const old = next.splice(0, Math.max(0, next.length - MOST_PLACES));
    write({ [PLACES_KEY]: next });
    if (old.length) chrome.storage.local.remove(old.flatMap(([name]) => [`place:${name}`, `visit:${name}`])); // visits.js
  }
  function rename(next) {
    const before = chat;
    chat = next;
    savePlace();
    chrome.storage.local.remove([`place:${before}`]);
    usePlace(before);
  }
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
    hole: ({ left, top, width, height }) => send({ type: 'hole', hole: { left, top, width, height } }),
    unmute: () => send({ type: 'unmute' }),
    finished() {
      BT.stats.update((s) => BT.stats.touchDay(s, new Date()));
      send({ type: 'finished' });
    }
  };

  BT.settings.onChange((next) => { // for the next puzzle, but sound at once
    Object.assign(settings, next);
    if (ctx.sounds.enabled === settings.sound) return;
    ctx.sounds.enabled = settings.sound;
    ctx.sounds.changed?.();
  });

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
    place = { ...place, activity: activity.id, at: Date.now() };
    savePlace();
    // Bound to this activity: one that is replaced may still save on its way out.
    const sharedKey = `shared:${activity.id}`;
    const own = Object.assign(Object.create(ctx), {
      shared: (await chrome.storage.local.get([sharedKey]))[sharedKey] || null,
      save(state) {
        place = { ...place, states: { ...place.states, [activity.id]: state } };
        savePlace();
      },
      saveShared: (state) => write({ [sharedKey]: state })
    });
    if (mount !== mounts) return;
    const mounted = await activity.mount(root, own, place.states[activity.id] || null);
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
    if (e.key === 'Escape' && !e.repeat) send({ type: 'close' });
  });
  // Before the board hears of it: the press that solves a puzzle does not begin the next one.
  root.addEventListener('pointerdown', () => { ctx.touched(); ctx.sounds.wake(); }, true);
  let noticed = 0;
  addEventListener('pointermove', (e) => {
    if (e.timeStamp - noticed < 400) return;
    noticed = e.timeStamp;
    send({ type: 'noticed' });
  });

  port.onMessage.addListener(({ type, over, asking, state, at, chat: name }) => {
    if (type === 'chat') rename(name);
    if (type === 'playerAt') current?.onPlayerAt?.(at);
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

  usePlace();
  chrome.storage.local.remove(['resume']); // 1.4 had one place for all chats
  // What was on in this chat, unless the popup has asked for something else since.
  const { activityPicked = 0 } = await chrome.storage.local.get(['activityPicked']);
  await open(place.at > activityPicked ? place.activity : settings.activity);
})(globalThis.BrainTease);
