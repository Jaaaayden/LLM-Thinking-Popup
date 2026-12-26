(async function (BT) {
  const adapter = BT.adapterFor(location.hostname);
  if (!adapter) return;

  let settings = await BT.settings.load();
  BT.settings.onChange((next) => { settings = next; });

  const card = new BT.Card({ onReady: () => settings.onReady });
  const detector = new BT.Detector(adapter, {
    delayMs: () => settings.startDelay * 1000,
    onStart() {
      if (settings.activity === 'off' || settings.sitesOff.includes(adapter.id)) return;
      card.show();
    },
    onReady: () => card.ready()
  });
  detector.init();
})(globalThis.BrainTease);
