// What the level games share: three difficulties, levels made ahead in a
// worker, the clock, Undo, Clear, Hint, and picking up where the user stopped.
//   BT.levelGame({ id, label,
//     help(level)          the first line under the board
//     start(level)         an empty board, as plain data
//     begun(level, drawn), solved(level, drawn)
//     hint(level, drawn)   -> { drawn, marks, text }: the board without its
//                             mistakes, what to point at, and what to say
//     View })              draws the board and turns input into api.change()
(function (BT) {
  const { el, seconds } = BT;
  const LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
  const FORMAT = 1; // of what is saved; other formats are dropped
  const UNDO = 60;
  const SEEN = 500; // levels remembered, so that none comes back
  const fingerprint = ({ stones, walls, clues }) => {
    const random = BT.random.seeded(JSON.stringify([stones, walls, clues]));
    return Math.floor(random() * 36 ** 6).toString(36);
  };

  function mount(game, root, ctx, saved) {
    // boards and ahead: one per difficulty, so changing it loses nothing.
    const store = saved?.format === FORMAT ? saved : {
      format: FORMAT, player: crypto.randomUUID(), made: 0, difficulty: 'easy', boards: {}, ahead: {}, seen: []
    };
    let board = null; // { level, drawn, undo, hints, elapsed }
    let clock = new BT.ActiveClock();
    let view = null;
    let done = false;
    let gone = false;
    let solves = 0;
    const making = {};

    const time = el('span', { class: 'soft', title: 'Time on this level' });
    const choices = Object.entries(LEVELS).map(([id, name]) => el('button', { 'data-level': id, onclick: () => choose(id) }, name));
    const space = el('div', { class: 'board-space' });
    const status = el('div', { class: 'status level-status', role: 'status' });
    const tools = el('div', { class: 'row pad' });
    const undo = el('button', { onclick: undoOne, title: 'Undo (U or Ctrl+Z)' }, 'Undo');
    const clear = el('button', { onclick: clearAll, title: 'Start this level again' }, 'Clear');
    const hint = el('button', { onclick: showHint, title: 'Hint (H)' }, 'Hint');
    const skip = el('button', { onclick: () => nextLevel(), title: 'Try another level' }, 'Skip');
    const next = el('button', { class: 'primary', onclick: () => nextLevel(), title: 'Next level (Enter)' }, 'Next level');
    root.append(el('div', { class: 'row spread' }, el('div', { class: 'levels', role: 'group', 'aria-label': 'Difficulty' }, ...choices), time),
      space, status, tools);

    const worker = new Worker('/src/activities/levels/maker.js');
    const waiting = {};
    worker.onmessage = ({ data }) => waiting[data.difficulty]?.(data.level);
    const make = (difficulty) => making[difficulty] ||= new Promise((resolve) => {
      waiting[difficulty] = resolve;
      worker.postMessage({ game: game.id, difficulty, seed: `${store.player} ${store.made++}` });
    }).then((level) => {
      delete making[difficulty];
      // Two seeds in a few thousand give the same small board: skip it.
      const mark = fingerprint(level);
      if (store.seen.includes(mark)) return make(difficulty);
      store.seen = [...store.seen, mark].slice(-SEEN);
      if (!gone) { store.ahead[difficulty] = level; save(); }
      return level;
    });

    // One more of this difficulty while it is played, then one of the others.
    async function makeAhead(first) {
      for (const difficulty of [first, ...Object.keys(LEVELS)]) {
        if (gone || store.difficulty !== first) return;
        if (!store.ahead[difficulty]) await make(difficulty);
      }
    }

    function save() {
      if (board && !done) board.elapsed = clock.read();
      ctx.save(store);
    }
    const say = (text, kind = '') => {
      status.textContent = text;
      status.className = `status level-status ${kind}`;
    };

    // Shows this difficulty's board: the one begun before, or a new one.
    async function show(difficulty) {
      store.difficulty = difficulty;
      choices.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.level === difficulty)));
      if (!store.boards[difficulty]) {
        if (!store.ahead[difficulty]) {
          close();
          tools.replaceChildren();
          say('Making a level...');
          await make(difficulty);
          if (gone || store.difficulty !== difficulty || store.boards[difficulty]) return;
        }
        const level = store.ahead[difficulty];
        delete store.ahead[difficulty];
        store.boards[difficulty] = { level, drawn: game.start(level), undo: [], hints: 0, elapsed: 0 };
      }
      close();
      board = store.boards[difficulty];
      done = false;
      clock = new BT.ActiveClock({ elapsed: board.elapsed });
      view = new game.View(space, { level: board.level, get drawn() { return board.drawn; }, change, say, sounds: ctx.sounds });
      tools.replaceChildren(undo, clear, hint, skip);
      say(game.begun(board.level, board.drawn) ? 'Where you left off' : game.help(board.level));
      draw();
      onHide();
      save();
      makeAhead(difficulty);
    }
    function close() {
      view?.remove();
      view = board = null;
    }

    function draw(marks) {
      view.draw(marks);
      undo.disabled = !board.undo.length;
      clear.disabled = !game.begun(board.level, board.drawn);
      time.textContent = seconds(clock.read());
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
      if (done || !board?.undo.length) return;
      view.cancel();
      board.drawn = board.undo.pop();
      say('');
      draw();
      save();
    }
    function clearAll() {
      if (done || !board || !game.begun(board.level, board.drawn)) return;
      view.cancel();
      say(game.help(board.level));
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
      store.boards[store.difficulty] = null;
      save();
      solves++;
      BT.stats.update((s) => BT.stats.addSolve(s, ms, solves));
      ctx.sounds.play('success');
      say(`Solved in ${seconds(ms)}${hints ? ` with ${hints} ${hints === 1 ? 'hint' : 'hints'}` : ''}!`, 'good');
      tools.replaceChildren(next);
      view.celebrate();
      ctx.finished();
    }
    function nextLevel() {
      ctx.started?.();
      store.boards[store.difficulty] = null;
      show(store.difficulty);
    }
    function choose(difficulty) {
      if (difficulty === store.difficulty && !done) return;
      if (board && !done) save();
      ctx.started?.();
      show(difficulty);
    }

    const touch = () => { if (board && !done && !ctx.paused) clock.touch(); };
    const onHide = () => {
      if (!board || done) return;
      if (document.hidden || ctx.paused) clock.pause(); else clock.resume();
      time.textContent = seconds(clock.read());
    };
    // A button pressed with the mouse should not catch the keys that follow.
    const onClick = (e) => { if (e.detail && e.target.closest('button')) view?.focus(); };
    root.addEventListener('pointerdown', touch);
    root.addEventListener('click', onClick);
    document.addEventListener('visibilitychange', onHide);
    const ticker = setInterval(() => { if (board) time.textContent = seconds(clock.read()); }, 1000);
    show(store.difficulty);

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
      onPause() { view?.cancel(); onHide(); },
      onResume: onHide,
      unmount() {
        view?.cancel();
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
