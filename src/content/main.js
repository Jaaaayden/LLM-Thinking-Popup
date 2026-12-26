(async function (BT) {
  const adapter = BT.adapterFor(location.hostname);
  if (!adapter) return;

  let settings = await BT.settings.load();
  BT.settings.onChange((next) => { settings = next; });

  const detector = new BT.Detector(adapter, {
    delayMs: () => settings.startDelay * 1000,
    onStart() {
      if (settings.sitesOff.includes(adapter.id)) return;
      if (settings.activity === 'chess' || settings.activity === 'video') {
        window.overlayManager.show(settings.activity);
      }
      if (settings.activity === 'video') window.overlayManager.stats.updateStreak();
    },
    onReady: () => window.overlayManager.hide()
  });
  detector.init();
})(globalThis.BrainTease);
