(function (BT) {
  const { el, seconds } = BT;

  function mount(root, ctx, saved) {
    let { given, grid } = saved || {};
    let clock;
    let at = 0;
    let done = false;

    const time = el('span', { class: 'soft' });
    const board = el('div', { class: 'sudoku', role: 'grid', 'aria-label': '4 by 4 sudoku' });
    const status = el('div', { class: 'status', role: 'status' });
    const pad = el('div', { class: 'row pad' });
    const next = el('button', { class: 'primary', onclick: () => { ctx.started(); fresh(); } }, 'New grid');
    root.append(el('div', { class: 'row spread' }, el('span', { class: 'soft' }, 'Each row, column and block: 1 to 4'), time),
      el('div', { class: 'board-space' }, board), status, pad);

    const cells = Array.from({ length: 16 }, (_, i) => el('button', { role: 'gridcell', onclick: () => pick(i) }));
    board.append(...cells);
    const digits = [1, 2, 3, 4].map((n) => el('button', { onclick: () => put(n) }, String(n)));
    const clear = el('button', { onclick: () => put(0), title: 'Backspace' }, 'Clear');

    function fresh() {
      given = BT.sudoku.generate();
      grid = [...given];
      begin(0);
    }
    function begin(elapsed) {
      clock = new BT.ActiveClock({ elapsed });
      done = false;
      at = grid.indexOf(0);
      status.textContent = 'Fill the empty cells';
      status.className = 'status';
      pad.replaceChildren(...digits, clear);
      draw();
    }
    const save = () => ctx.save(done ? null : { given, grid, elapsed: clock.read() });

    function draw() {
      const bad = BT.sudoku.clashes(grid);
      cells.forEach((cell, i) => {
        cell.textContent = grid[i] || '';
        cell.className = [given[i] && 'given', !done && i === at && 'at', bad.includes(i) && 'clash'].filter(Boolean).join(' ');
        cell.ariaLabel = `row ${(i >> 2) + 1}, column ${(i % 4) + 1}: ${grid[i] || 'empty'}`;
      });
      time.textContent = seconds(clock.read());
    }
    function pick(i) {
      at = i;
      draw();
    }
    function put(n) {
      if (done || given[at]) return;
      grid[at] = n;
      if (n) ctx.sounds.play(BT.sudoku.clashes(grid).includes(at) ? 'illegal' : 'moveSelf');
      done = BT.sudoku.solved(grid);
      draw();
      save();
      if (!done) return;
      const ms = clock.read();
      clock.pause();
      ctx.sounds.play('success');
      status.textContent = `Solved in ${seconds(ms)}!`;
      status.className = 'status good';
      pad.replaceChildren(next);
      ctx.finished();
    }

    const touch = () => { if (!done) clock.touch(); };
    root.addEventListener('pointerdown', touch);
    const onHide = () => { if (!done) document.hidden || ctx.paused ? clock.pause() : clock.resume(); };
    document.addEventListener('visibilitychange', onHide);
    const ticker = setInterval(() => { time.textContent = seconds(clock.read()); }, 1000);
    if (grid) begin(saved.elapsed); else fresh();

    return {
      onKey(e) {
        if (e.ctrlKey || e.metaKey || e.altKey || done) return false;
        touch();
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[e.key];
        if (step) {
          const to = at + step;
          const sameRow = (to >> 2) === (at >> 2);
          if (to >= 0 && to < 16 && (Math.abs(step) === 4 || sameRow)) pick(to);
          return true;
        }
        if (/^[1-4]$/.test(e.key)) { put(Number(e.key)); return true; }
        if (['Backspace', 'Delete', '0'].includes(e.key)) { put(0); return true; }
        return false;
      },
      onPause: onHide,
      onResume: onHide,
      unmount() {
        save();
        clearInterval(ticker);
        root.removeEventListener('pointerdown', touch);
        document.removeEventListener('visibilitychange', onHide);
      }
    };
  }

  BT.activities.push({ id: 'sudoku', label: 'Sudoku', unit: 'sudoku', mount });
})(globalThis.BrainTease);
