// Runs before the page's own scripts, so that an Esc meant for the card never
// reaches them: on Perplexity it would stop the answer.
//   wants(event)  set by the card: true for a press that closes it
//   arm()         the card was closed by an Esc that may still be held down, so
//                 its repeats and its release are not for the page either
(function (BT) {
  const guard = BT.escGuard = { wants: null, armed: false, arm() { guard.armed = true; } };
  const stop = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };

  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.isComposing) return;
    if (guard.armed && e.repeat) return stop(e);
    guard.armed = false;
    if (!guard.wants?.(e)) return;
    stop(e);
    guard.arm();
  }, true);
  addEventListener('keyup', (e) => {
    if (e.key !== 'Escape' || !guard.armed) return;
    guard.armed = false;
    stop(e);
  }, true);
})(globalThis.BrainTease = globalThis.BrainTease || {});
