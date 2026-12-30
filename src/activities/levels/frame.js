// What the level games share: the difficulty, levels made ahead in a worker, the
// clock, Undo, Clear, Hint, and picking up where the user stopped. The user
// picks a base (easy, medium, hard); ramp.js says which step to play from there.
//   BT.levelGame({ id, label,
//     help(level)          the first line under the board
//     start(level)         an empty board, as plain data
//     begun(level, drawn), solved(level, drawn)
//     hint(level, drawn)   -> { drawn, marks, text }: the board without its
//                             mistakes, what to point at, and what to say
//     View })              draws the board and turns input into api.change()
(function (BT) {
  const { el, seconds } = BT;
  const FORMAT = 2; // of what is saved; other formats are dropped
  const UNDO = 60;
  const SEEN = 500; // levels remembered, so that none comes back
  const fingerprint = ({ stones, walls, clues }) => {
    const random = BT.random.seeded(JSON.stringify([stones, walls, clues]));
    return Math.floor(random() * 36 ** 6).toString(36);
  };

  function mount(game, root, ctx, saved) {
    // This chat's boards, one per step, so changing it loses nothing; and what
    // all chats share: the levels made ahead and those already played.
    const store = saved?.format === FORMAT ? saved : { format: FORMAT, step: null, boards: {} };
    const pool = ctx.shared?.format === FORMAT ? ctx.shared : { format: FORMAT, player: crypto.randomUUID(), made: 0, ahead: {}, seen: [] };
    const setting = `base${game.label}`; // baseMeander, baseParcels
    let form = BT.ramp.empty();
    let board = null; // { level, drawn, undo, hints, elapsed }
    let clock = new BT.ActiveClock();
    let view = null;
    let done = false;
    let gone = false;
    let solves = 0;
    let rated = null; // the last result, on its way to storage
    const making = {};

    const play = BT.play(root, ctx, game.id);
    const { space, say } = play;
    const base = el('select', { class: 'base', 'aria-label': 'Difficulty', onchange: () => choose(base.value) },
      ...Object.entries(BT.ramp.BASES).map(([id, name]) => el('option', { value: id }, name)));
    play.caption(base);
    const undo = el('button', { onclick: undoOne, title: 'Undo (U or Ctrl+Z)' }, 'Undo');
    const clear = el('button', { onclick: clearAll, title: 'Start this level again' }, 'Clear');
    const hint = el('button', { onclick: showHint, title: 'Hint (H)' }, 'Hint');
    const skip = el('button', { onclick: () => nextLevel(), title: 'Try another level' }, 'Skip');
    const next = el('button', { class: 'primary', onclick: () => nextLevel(), title: 'Next level (Enter)' }, 'Next level');

    const worker = new Worker('/src/activities/levels/maker.js');
    const waiting = {};
    worker.onmessage = ({ data }) => waiting[data.difficulty]?.(data.level);
    const make = (step) => making[step] ||= new Promise((resolve) => {
      waiting[step] = resolve;
      worker.postMessage({ game: game.id, difficulty: step, seed: `${pool.player} ${pool.made++}` });
    }).then((level) => {
      delete making[step];
      // Two seeds in a few thousand give the same small board: skip it.
      const mark = fingerprint(level);
      if (pool.seen.includes(mark)) return make(step);
      pool.seen = [...pool.seen, mark].slice(-SEEN);
      if (!gone) { pool.ahead[step] = level; ctx.saveShared?.(pool); }
      return level;
    });

    // One more of this step while it is played, then the ones likely to follow.
    async function makeAhead(first) {
      const steps = BT.ramp.STEPS[game.id];
      const at = steps.indexOf(first);
      for (const step of [first, steps[at + 1], ctx.settings[setting]]) {
        if (gone || store.step !== first) return;
        if (step && !pool.ahead[step]) await make(step);
      }
    }

    function save() {
      if (board && !done) {
        board.elapsed = clock.read();
        board.kept = view?.kept || null;
      }
      ctx.save(store);
    }

    const wanted = () => BT.ramp.step(game.id, ctx.settings[setting], form, ctx.settings.harder);

    // Shows this step's board: the one begun before, or a new one.
    async function show(step) {
      store.step = step;
      store.base = ctx.settings[setting];
      base.value = ctx.settings[setting];
      play.level(step);
      const { step: now, raised: up } = wanted();
      play.raise(now === step ? up : 0);
      if (!store.boards[step]) {
        if (!pool.ahead[step]) {
          close();
          play.controls();
          say('Making a level...');
          await make(step);
          if (gone || store.step !== step || store.boards[step]) return;
        }
        const level = pool.ahead[step];
        delete pool.ahead[step];
        ctx.saveShared?.(pool);
        store.boards[step] = { level, drawn: game.start(level), undo: [], hints: 0, elapsed: 0 };
      }
      close();
      board = store.boards[step];
      done = false;
      clock = new BT.ActiveClock({ elapsed: board.elapsed });
      view = new game.View(space, { level: board.level, get drawn() { return board.drawn; }, change, redraw() { draw(); save(); }, say, sounds: ctx.sounds, kept: board.kept });
      play.controls(undo, clear, hint, skip);
      say(game.begun(board.level, board.drawn) ? 'Where you left off' : game.help(board.level));
      draw();
      onHide();
      save();
      makeAhead(step);
    }
    function close() {
      view?.remove();
      view = board = null;
    }

    function draw(marks) {
      view.draw(marks);
      undo.disabled = !board.undo.length && !view.unfinished;
      clear.disabled = !game.begun(board.level, board.drawn) && !view.unfinished;
      play.time(clock.read());
    }

    // joined: part of the same stroke as the change before, so one Undo takes
    // back both.
    function change(drawn, joined = false) {
      if (done) return;
      if (!joined) board.undo = [...board.undo, board.drawn].slice(-UNDO);
      board.drawn = drawn;
      done = game.solved(board.level, drawn);
      draw();
      if (done) finish(); else save();
    }
    function undoOne() {
      if (done || !board) return;
      if (view.cancel() || !board.undo.length) {
        say('');
        draw();
        return save();
      }
      board.drawn = board.undo.pop();
      say('');
      draw();
      save();
    }
    function clearAll() {
      if (done || !board) return;
      view.cancel();
      say(game.help(board.level));
      if (!game.begun(board.level, board.drawn)) {
        draw();
        return save();
      }
      change(game.start(board.level));
    }
    function showHint() {
      if (done || !board) return;
      view.cancel();
      const { drawn, marks, text } = game.hint(board.level, board.drawn);
      if (drawn !== board.drawn) {
        board.undo.push(board.drawn);
        board.drawn = drawn;
      }
      board.hints++;
      draw(marks);
      say(text);
      save();
    }

    function finish() {
      const ms = clock.read();
      clock.pause();
      const { hints } = board;
      store.boards[store.step] = null;
      save();
      solves++;
      BT.stats.update((s) => BT.stats.addSolve(s, ms, solves));
      ctx.sounds.play('success');
      say(`Solved in ${seconds(ms)}${hints ? ` with ${hints} ${hints === 1 ? 'hint' : 'hints'}` : ''}!`, 'good');
      play.controls(next);
      view.celebrate();
      const how = hints ? 'helped' : 'clean';
      rated = play.solved({ how, ms, step: store.step }).then((now) => { form = now; });
      ctx.finished();
    }
    async function nextLevel() {
      ctx.started?.();
      store.boards[store.step] = null;
      await rated;
      if (!gone) show(wanted().step);
    }
    async function choose(next) {
      if (board && !done) save();
      ctx.started?.();
      ctx.settings[setting] = next;
      BT.settings.save({ [setting]: next });
      form = { ...form, lift: 0 };
      await BT.ramp.reset(game.id);
      if (!gone) show(next);
    }

    // The board is put aside: a stroke ends, but what stands stays.
    const rest = () => (view?.letGo ? view.letGo() : view?.cancel());
    const touch = () => { if (board && !done && !ctx.paused) clock.touch(); };
    const onHide = () => {
      if (!board || done) return;
      if (document.hidden || ctx.paused) clock.pause(); else clock.resume();
      play.time(clock.read());
    };
    // A button pressed with the mouse should not catch the keys that follow.
    const onClick = (e) => { if (e.detail && e.target.closest('button')) view?.focus(); };
    root.addEventListener('pointerdown', touch);
    root.addEventListener('click', onClick);
    document.addEventListener('visibilitychange', onHide);
    const ticker = setInterval(() => { if (board) play.time(clock.read()); }, 1000);
    BT.ramp.load(game.id).then((loaded) => {
      form = loaded;
      // One that was not begun follows a change of the difficulty.
      const last = store.boards[store.step];
      const goOn = last && (store.base === ctx.settings[setting] || game.begun(last.level, last.drawn));
      if (!gone) show(goOn ? store.step : wanted().step);
    });

    return {
      onKey(e) {
        if (!board || e.altKey) return false;
        const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        if (e.ctrlKey || e.metaKey) {
          if (key !== 'z' || e.shiftKey) return false;
          undoOne();
          return true;
        }
        const press = key === 'Enter' || key === ' ';
        if (press && e.target.closest?.('button')) return false; // the button's own
        touch();
        if (done) {
          if (press) nextLevel();
          return press;
        }
        if (view.onKey(key)) return true;
        const action = { u: undoOne, Backspace: undoOne, h: showHint }[key];
        action?.();
        return !!action;
      },
      // True while leaving now would interrupt a level the user has begun.
      inProgress: () => !!board && !done && game.begun(board.level, board.drawn),
      onPause() { rest(); onHide(); },
      onResume: onHide,
      unmount() {
        rest();
        save();
        gone = true;
        worker.terminate();
        clearInterval(ticker);
        root.removeEventListener('pointerdown', touch);
        root.removeEventListener('click', onClick);
        document.removeEventListener('visibilitychange', onHide);
      }
    };
  }

  BT.levelGame = (game) => BT.activities.push({
    id: game.id, label: game.label, unit: 'level', mount: (root, ctx, saved) => mount(game, root, ctx, saved)
  });

  // svg('rect', { x: 1, class: 'cell' })
  BT.svg = (tag, props = {}, ...children) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
    node.append(...children);
    return node;
  };
  BT.calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
})(globalThis.BrainTease);
