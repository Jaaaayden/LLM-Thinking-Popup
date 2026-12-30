// An activity is
//   { id, label, unit?, mount(root, ctx, saved)
//       -> { unmount(), onKey?(event), onReady?(), onPause?(), onResume?(), onPlayer?(state) } }
// mount fills root and may return a promise. `saved` is whatever the activity
// last gave ctx.save, so it can go on where it stopped.
//   onKey   returns true when it used the key (Esc closes the card otherwise)
//   onReady the answer is ready
//   onPause the AI has a question for the user: stop clocks, keep the place. The
//           card already covers root and takes no keys. onResume undoes it
//   onPlayer the video shown with ctx.stage is now 'playing', 'paused', 'ended',
//           'dead' (removed or not embeddable) or 'failed'
//   onPlayerAt where it is: { time, duration, video, muted }, about every second
// unit names one of them in "Closes after this puzzle": puzzle, sudoku, card, video...
// ctx = { settings, sounds, answerReady, paused,
//   save(state)   keep state for the next wait in this chat; null forgets it
//   shared, saveShared(state)   the same for all chats together
//   touched()     the user is busy with this, so do not close it. The card says
//                 it by itself on every key press and click
//   finished()    one puzzle or card is done: counts today for the streak. With
//                 the answer ready the card now closes by itself, so do not go
//                 on to the next one: show it and offer a button for it
//   started()     another one was begun on purpose (that button), or something
//                 began that needs no click, such as a video: do not close
//   nothing()     there is nothing to do here, e.g. no card is due: do not wait
//   stage(url)    show a YouTube embed; null hides it
//   hole(rect)    where in this page to show it
//   unmute()      turn its sound on }
(function (BT) {
  BT.activities = [];
})(globalThis.BrainTease = globalThis.BrainTease || {});
