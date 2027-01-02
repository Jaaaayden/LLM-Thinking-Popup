(function (BT) {
  const { el } = BT;
  const GAME = 'sudoku';

  function mount(root, ctx, saved) {
    let { given, grid, step = 'easy2' } = saved || {};
    let base = saved?.base; // the setting it was made for
    let slips = 0; // numbers that clashed: they count for the difficulty, not for a streak
    let clock;
    let at = 0;
    let size = 4;
    let cells = [];
    let done = false;
    let gone = false;

    const play = BT.play(root, ctx, GAME);
    const board = el('div', { class: 'sudoku', role: 'grid' });
    play.space.append(board);
    const next = el('button', { class: 'primary', onclick: () => { ctx.started(); fresh(); } }, 'Next sudoku');
    const clear = el('button', { class: 'clear', onclick: () => put(0), title: 'Backspace' }, 'Erase');
    const pad = el('div', { class: 'pad' });

    async function fresh() {
      const { settings } = ctx;
      base = settings.baseSudoku;
      const now = BT.ramp.step(GAME, base, await BT.ramp.load(GAME), settings.harder);
      if (gone) return;
      ({ step } = now);
      given = BT.sudoku.make(step);
      grid = [...given];
      begin(0, 0);
      save();
    }

    function begin(elapsed, wrong) {
      clock = new BT.ActiveClock({ elapsed });
      done = false;
      slips = wrong;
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
      play.caption(el('span', { title: 'Every row, column and block holds each number once' }, `1 to ${size}, once each`));
      play.level(step, base || step);
      play.say('');
      pad.dataset.size = size;
      pad.replaceChildren(...Array.from({ length: size }, (_, i) => el('button', { onclick: () => put(i + 1) }, String(i + 1))), clear);
      play.controls(pad);
      draw();
    }
    const save = () => { if (given) ctx.save(done ? null : { given, grid, step, base, slips, elapsed: clock.read() }); };

    function draw() {
      const bad = BT.sudoku.clashes(grid);
      const same = grid[at];
      cells.forEach((cell, i) => {
        cell.textContent = grid[i] || '';
        cell.className = [given[i] && 'given', !done && i === at && 'at', !done && same && grid[i] === same && 'same', bad.includes(i) && 'clash'].filter(Boolean).join(' ');
        cell.ariaLabel = `row ${Math.floor(i / size) + 1}, column ${(i % size) + 1}: ${grid[i] || 'empty'}`;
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
    function finish() {
      const ms = clock.read();
      clock.pause();
      ctx.sounds.play('sudoku/solved');
      play.say(BT.solvedText({ mistakes: slips }), 'good');
      play.controls(next);
      BT.ripple(cells, size, at);
      play.solved({ how: slips ? 'helped' : 'clean', ms, step });
      ctx.finished();
    }

    const touch = () => { if (clock && !done) clock.touch(); };
    root.addEventListener('pointerdown', touch);
    const onHide = () => { if (clock && !done) document.hidden || ctx.paused ? clock.pause() : clock.resume(); };
    document.addEventListener('visibilitychange', onHide);
    const ticker = setInterval(() => { if (clock) play.time(clock.read()); }, 1000);
    // One that was not begun follows a change of the difficulty.
    const untouched = base && base !== ctx.settings.baseSudoku && grid.every((n, i) => n === given[i]);
    if (grid && !untouched) begin(saved.elapsed, saved.slips || 0); else fresh();

    return {
      onKey(e) {
        if (!clock || e.ctrlKey || e.metaKey || e.altKey) return false;
        if (done) {
          if (e.key !== 'Enter' || e.target.closest?.('button')) return false;
          next.click();
          return true;
        }
        touch();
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
