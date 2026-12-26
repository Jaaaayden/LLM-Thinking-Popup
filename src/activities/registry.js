// An activity is
//   { id, label, mount(root, ctx, saved) -> { unmount(), onKey?(event), onReady?() } }
// mount fills root and may return a promise. `saved` is whatever the activity
// last gave ctx.save, so it can go on where it stopped.
//   onKey   returns true when it used the key (Esc closes the card otherwise)
//   onReady the answer is ready
// ctx = { settings, sounds, answerReady,
//   save(state)   keep state for the next wait; null forgets it
//   touched()     the user is busy with this, so do not close it
//   finished()    one puzzle or card is done: counts today for the streak
//   stage(url)    show a YouTube embed above the activity; null hides it }
(function (BT) {
  BT.activities = [];
})(globalThis.BrainTease = globalThis.BrainTease || {});
