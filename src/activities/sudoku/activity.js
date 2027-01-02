(function (BT) {
  const { el } = BT;
  const GAME = 'sudoku';

  // Saved for this chat: { given, grid, step, base, slips, hints, elapsed }, and `kept`, the
  // same for grids begun at another difficulty. Until 1.8 there were no hints and no kept ones.
  function mount(root, ctx, saved) {
    let { given, grid, step = 'easy2' } = saved || {};
    let base = saved?.base; // the setting it was made for
    const kept = { ...saved?.kept }; // step -> a grid that was begun, so that changing the difficulty loses nothing
    let slips = 0; // numbers that clashed: they count for the difficulty, not for a streak
    let hints = 0;
    let wrong = []; // cells that the last hint pointed at
    let told = false; // the line says what the last hint found
    let rated = null; // the last result, on its way to storage
    let clock;
    let at = 0;
    let size = 4;
    let cells = [];
    let done = false;
    let gone = false;

    const play = BT.play(root, ctx, GAME);
    const board = el('div', { class: 'sudoku', role: 'grid' });
    play.space.append(board);
    // Picked with the mouse, the keys go back to the grid; with the keyboard, they stay in the menu.
    let byKey = false;
    const level = el('select', {
      class: 'base', 'aria-label': 'Difficulty', onpointerdown: () => { byKey = false; }, onkeydown: () => { byKey = true; },
      onchange() { if (!byKey) level.blur(); choose(level.value); }
    },
      ...Object.entries(BT.ramp.BASES).map(([id, name]) => el('option', { value: id }, name)));
    play.caption(level);
    const next = el('button', { class: 'primary', onclick: () => { ctx.started(); fresh(); }, title: 'Next sudoku (Enter)' }, 'Next sudoku');
    const clear = el('button', { class: 'clear', onclick: () => put(0), title: 'Backspace' }, 'Erase');
    const pad = el('div', { class: 'pad' });
    const hint = el('button', { onclick: showHint, title: 'Hint (H)' }, 'Hint');
    const skip = el('button', { onclick: () => { ctx.started(); fresh(); }, title: 'Try another sudoku' }, 'Skip');

    // The next grid, as hard as the last ones say.
    let asked = 0; // only the last of several quick presses brings a grid
    async function fresh() {
      const mine = ++asked;
      await rated;
      const { settings } = ctx;
      const now = BT.ramp.step(GAME, settings.baseSudoku, await BT.ramp.load(GAME), settings.harder);
      if (!gone && mine === asked) show(now.step);
    }
    // The one begun before at this difficulty, or a new one.
    function show(at, from = ctx.settings.baseSudoku) {
      step = at;
      base = from;
      const before = kept[step];
      delete kept[step];
      given = before?.given || BT.sudoku.make(step);
      grid = before?.grid || [...given];
      begin(before);
      save();
    }
    // Another difficulty to start at, as in levels/frame.js.
    async function choose(to) {
      const mine = ++asked;
      ctx.started();
      if (begun()) kept[step] = state();
      ctx.settings.baseSudoku = to;
      BT.settings.save({ baseSudoku: to });
      await BT.ramp.reset(GAME);
      if (!gone && mine === asked) show(to, to); // the settings may just have been read back from before this choice
    }
    const begun = () => !done && !!grid && grid.some((n, i) => n !== given[i]);

    function begin(before) {
      clock = new BT.ActiveClock({ elapsed: before?.elapsed });
      if (document.hidden || ctx.paused) clock.pause();
      done = false;
      slips = before?.slips || 0;
      hints = before?.hints || 0;
      wrong = [];
      level.value = base;
      size = BT.sudoku.sizeOf(given);
      at = grid.indexOf(0);
      const [wide, high] = BT.sudoku.blockOf(size);
      board.style.setProperty('--n', size);
      board.setAttribute('aria-label', `${size} by ${size} sudoku`);
      cells = Array.from({ length: size * size }, (_, i) => {
        const col = i % size;
        const row = Math.floor(i / size);
        return el('button', {
          role: 'gridcell', onclick: () => pick(i),
          'data-edge': [(col + 1) % wide === 0 && col < size - 1 && 'right', (row + 1) % high === 0 && row < size - 1 && 'bottom'].filter(Boolean).join(' ')
        });
      });
      board.replaceChildren(...cells);
      play.level(step, base || step);
      help();
      pad.dataset.size = size;
      pad.replaceChildren(...Array.from({ length: size }, (_, i) => el('button', { onclick: () => put(i + 1) }, String(i + 1))), clear);
      play.controls(pad, hint, skip);
      draw();
    }
    function help() {
      told = false;
      play.say(`1 to ${size}, once each in row, column and block`, 'soft');
    }
    function sayWrong() {
      told = true;
      play.say(wrong.length === 1 ? `The crossed out ${grid[wrong[0]]} is wrong` : `The ${wrong.length} crossed out are wrong`, 'bad');
    }
    const state = () => ({ given, grid, slips, hints, elapsed: clock.read() });
    const save = () => {
      if (!given) return;
      // Never twice: the one at hand is not among those that were put aside.
      const aside = Object.fromEntries(Object.entries(kept).filter(([at]) => done || at !== step));
      const others = Object.keys(aside).length ? { kept: aside } : null;
      ctx.save(done ? others : { ...state(), step, base, ...others });
    };

    function draw() {
      const bad = BT.sudoku.clashes(grid);
      const same = grid[at];
      cells.forEach((cell, i) => {
        cell.textContent = grid[i] || '';
        cell.className = [given[i] && 'given', !done && i === at && 'at', !done && same && grid[i] === same && 'same', bad.includes(i) && 'clash', wrong.includes(i) && 'wrong'].filter(Boolean).join(' ');
        cell.ariaLabel = `row ${Math.floor(i / size) + 1}, column ${(i % size) + 1}: ${grid[i] || 'empty'}${wrong.includes(i) ? ', wrong' : ''}`;
      });
      // A number that is on the board often enough is done with.
      [...pad.children].forEach((b, i) => b.classList.toggle('used', i < size && grid.filter((n, j) => n === i + 1 && !bad.includes(j)).length >= size));
      play.time(clock.read());
    }
    function pick(i) {
      at = i;
      draw();
    }
    function put(n) {
      if (done || given[at] || grid[at] === n) return; // the same again, e.g. a double click, is no second mistake
      grid[at] = n;
      wrong = wrong.filter((i) => i !== at);
      if (wrong.length) sayWrong(); else if (told) help();
      if (n) {
        const clash = BT.sudoku.clashes(grid).includes(at);
        if (clash) slips++;
        if (clash) ctx.sounds.play('sudoku/wrong');
        else if (!BT.sudoku.solved(grid)) ctx.sounds.play('sudoku/number', BT.Sounds.scale(n - 1)); // each number its own note
      } else ctx.sounds.play('sudoku/clear');
      done = BT.sudoku.solved(grid);
      draw();
      if (n && !done && BT.sudoku.clashes(grid).includes(at) && !BT.calm()) {
        cells[at].animate(['0', '-7%', '7%', '-4%', '0'].map((x) => ({ transform: `translateX(${x})` })), { duration: 260, easing: 'ease-out' });
      }
      save();
      if (done) finish();
    }
    // Wrong numbers first; without any, the number of the picked cell, or of another if that is taken.
    function showHint() {
      if (done || !grid) return;
      const now = BT.sudoku.hint(given, grid, at);
      if (!now) return;
      if (now.wrong) {
        // Still the same ones: nothing new to say, so it is no second hint.
        if (now.wrong.join() !== wrong.join()) hints++;
        wrong = now.wrong;
        at = wrong[0];
        sayWrong();
        draw();
        return save();
      }
      hints++;
      at = now.at;
      grid[at] = now.n;
      told = true;
      play.say(now.only ? `Only ${now.n} fits here` : `This one is ${now.n}`);
      ctx.sounds.play('sudoku/number', BT.Sounds.scale(now.n - 1));
      done = BT.sudoku.solved(grid);
      draw();
      save();
      if (done) finish();
    }

    function finish() {
      const ms = clock.read();
      clock.pause();
      ctx.sounds.play('sudoku/solved');
      play.say(BT.solvedText({ mistakes: slips, hints }), 'good');
      play.controls(next);
      BT.ripple(cells, size, at);
      rated = play.solved({ how: slips || hints ? 'helped' : 'clean', ms, step });
      ctx.finished();
    }

    const touch = () => { if (clock && !done) clock.touch(); };
    root.addEventListener('pointerdown', touch);
    const onHide = () => { if (clock && !done) document.hidden || ctx.paused ? clock.pause() : clock.resume(); };
    document.addEventListener('visibilitychange', onHide);
    const ticker = setInterval(() => { if (clock) play.time(clock.read()); }, 1000);
    // One that was not begun follows a change of the difficulty.
    const untouched = base && base !== ctx.settings.baseSudoku && grid.every((n, i) => n === given[i]);
    if (grid && !untouched) {
      base = ctx.settings.baseSudoku; // what the menu shows; "now Easy" says what this one is
      delete kept[step];
      begin(saved);
    } else fresh();

    return {
      onKey(e) {
        if (!clock || e.ctrlKey || e.metaKey || e.altKey) return false;
        if (e.target.closest?.('select')) return false; // the menu's own
        if (done) {
          const button = e.target.closest?.('button'); // one with a job of its own; the cells have none left
          if (e.key !== 'Enter' || (button && !board.contains(button))) return false;
          next.click();
          return true;
        }
        touch();
        if (e.key.toLowerCase() === 'h') { showHint(); return true; }
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -size, ArrowDown: size }[e.key];
        if (step) {
          const to = at + step;
          const sameRow = Math.floor(to / size) === Math.floor(at / size);
          if (to >= 0 && to < size * size && (Math.abs(step) === size || sameRow)) pick(to);
          return true;
        }
        if (/^[1-9]$/.test(e.key) && Number(e.key) <= size) { put(Number(e.key)); return true; }
        if (['Backspace', 'Delete', '0'].includes(e.key)) { put(0); return true; }
        return false;
      },
      onPause: onHide,
      onResume: onHide,
      unmount() {
        gone = true;
        save();
        clearInterval(ticker);
        root.removeEventListener('pointerdown', touch);
        document.removeEventListener('visibilitychange', onHide);
      }
    };
  }

  // A wave from the last cell over the board.
  BT.ripple = (cells, size, from) => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    cells.forEach((cell, i) => {
      const far = Math.hypot((i % size) - (from % size), Math.floor(i / size) - Math.floor(from / size));
      cell.animate?.([{}, { background: '#1f7a3d66', transform: 'scale(.94)' }, {}], { duration: 360, delay: far * 55, easing: 'ease-out' });
    });
  };

  BT.activities.push({ id: 'sudoku', label: 'Sudoku', unit: 'sudoku', mount });
})(globalThis.BrainTease);
