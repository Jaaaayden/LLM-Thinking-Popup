(function (BT) {
  const { el, seconds } = BT;
  const LEAD_MS = 500; // look at the position before the opponent moves
  const REPLY_MS = 450;
  const NEXT_MS = 1600; // look at the solved position

  async function mount(root, ctx, saved) {
    let puzzle = null;
    let clock = null;
    let board = null;
    let hints = 0;
    let slipped = false; // a mistake or a hint: this puzzle is lost for the level
    let gone = false;
    const timers = new Set();
    const session = { solved: 0, timeMs: 0 };

    const title = el('span', { class: 'soft' });
    const time = el('span', { class: 'soft', title: 'Time on this puzzle' });
    const level = el('span', { class: 'rating' });
    const space = el('div', { class: 'board-space' });
    const status = el('div', { class: 'status', role: 'status' });
    const hint = el('button', { onclick: showHint, title: 'Shows the piece, then its target' }, 'Hint');
    const skip = el('button', { onclick: () => load(true) }, 'Skip');
    const next = el('button', { class: 'primary', hidden: true, onclick: () => { ctx.started(); load(); } }, 'Next puzzle');
    const sound = el('button', { onclick: toggleSound });
    const score = el('div', { class: 'soft score' });
    root.append(
      el('div', { class: 'row' }, title, el('span', { style: 'flex:1' }), level, time), space, status,
      el('div', { class: 'row' }, hint, skip, next, el('span', { style: 'flex:1' }), sound), score
    );

    const later = (fn, ms) => {
      const id = setTimeout(() => { timers.delete(id); if (!gone) fn(); }, ms);
      timers.add(id);
    };
    const say = (text, kind = '') => {
      status.textContent = text;
      status.className = `status ${kind}`;
    };

    function toggleSound() {
      ctx.settings.sound = ctx.sounds.enabled = !ctx.sounds.enabled;
      BT.settings.save({ sound: ctx.settings.sound });
      showSound();
    }
    function showSound() {
      sound.textContent = ctx.sounds.enabled ? 'Sound on' : 'Sound off';
    }

    function tick() {
      if (clock) time.textContent = seconds(clock.read());
      if (session.solved) score.textContent = `${session.solved} solved now · average ${seconds(session.timeMs / session.solved)}`;
    }

    const save = () => ctx.save(puzzle && !puzzle.solved
      ? { data: puzzle.data, played: puzzle.played, elapsed: clock.read(), slipped } : null);

    function showLevel(now, change = 0) {
      // The first few move it by hundreds, which would look like a verdict.
      const about = !BT.level.settled(now);
      level.textContent = `Level ${about ? '~' : ''}${Math.round(now.rating)}`
        + (change && !about ? ` ${change > 0 ? '+' : '−'}${Math.abs(change)}` : '');
      level.title = about ? 'Still finding your puzzle level' : 'Your puzzle level';
      level.classList.toggle('good', change > 0);
      if (change && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        level.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
      }
    }

    // Only the first try counts, once.
    async function rate(won) {
      const change = await BT.puzzles.result(puzzle.data, won);
      if (change && !gone) showLevel(change.after, Math.round(change.after.rating) - Math.round(change.before.rating));
    }
    function slip() {
      if (slipped) return;
      slipped = true;
      save();
      rate(false);
    }

    async function load(skipped = false) {
      for (const id of timers) clearTimeout(id);
      timers.clear();
      skip.disabled = hint.disabled = true;
      next.hidden = true;
      if (skipped && puzzle) await BT.puzzles.done(puzzle.data);
      const data = await BT.puzzles.next(ctx.settings);
      if (!gone) start(data);
    }

    function start(data, played = 0, elapsed = 0, lost = false) {
      puzzle = new BT.Puzzle(data, played);
      clock = new BT.ActiveClock({ elapsed });
      if (ctx.paused) clock.pause();
      hints = 0;
      slipped = lost;
      if (!board) {
        space.replaceChildren();
        board = new BT.Board(space, {
          targets: (square) => puzzle.targets(square),
          onMove: play,
          onIllegal: () => ctx.sounds.play('illegal')
        });
      }
      board.reset(puzzle.player);
      show();
      title.textContent = [data.daily ? 'Daily puzzle' : data.again ? 'Second try' : 'Puzzle', data.rating && `rated ${data.rating}`].filter(Boolean).join(' · ');
      skip.disabled = hint.disabled = false;
      skip.hidden = hint.hidden = false;
      next.hidden = true;
      tick();
      if (puzzle.playersTurn) {
        ask(played > 1 ? 'Where you left off. ' : '');
      } else {
        say('Watch the move...');
        later(reply, LEAD_MS);
      }
      save();
    }

    const show = (fen = puzzle.game.fen(), last = puzzle.lastMove) => {
      board.show(BT.pieces(fen));
      board.mark('last', last || []);
      board.mark('hint');
    };
    const ask = (before = '') => say(`${before}${puzzle.player === 'w' ? 'White' : 'Black'} to play: find the best move`);

    function reply() {
      const move = puzzle.next();
      ctx.sounds.playMove(move, { byOpponent: true, check: puzzle.game.in_check() });
      show();
      save();
      if (puzzle.solved) return win();
      if (puzzle.played > 1) say('Good move. Keep going!', 'good'); else ask();
    }

    async function play(from, to) {
      let promotion = 'q';
      if (puzzle.promotes(from, to)) {
        promotion = await board.askPromotion(puzzle.player);
        if (gone) return;
        if (!promotion) return show();
      }
      const { result, move, fen, check } = puzzle.try(from, to, promotion);
      if (result === 'illegal') return show();
      if (result === 'wrong') {
        ctx.sounds.play('error');
        say('Not that one. Try again!', 'bad');
        slip();
        // Let the move be seen, then take it back.
        show(fen, [from, to]);
        later(() => show(), 400);
        return;
      }
      hints = 0;
      ctx.sounds.playMove(move, { check });
      show();
      save();
      if (result === 'solved') return win();
      say('Good move!', 'good');
      later(reply, REPLY_MS);
    }

    function win() {
      const ms = clock.read();
      clock.pause();
      session.solved++;
      session.timeMs += ms;
      BT.stats.update((s) => BT.stats.addSolve(s, ms, session.solved));
      const saved = Promise.all([BT.puzzles.done(puzzle.data), slipped || rate(true)]);
      tick();
      ctx.sounds.play('success');
      const theme = BT.choose.THEMES[puzzle.data.theme];
      say(`Solved in ${seconds(ms)}!${theme ? ` ${theme}.` : ''}`, 'good');
      skip.hidden = hint.hidden = true;
      next.hidden = false;
      // With the answer ready, stop here instead of pulling the user on.
      if (!ctx.answerReady) later(() => saved.then(() => load()), NEXT_MS);
      ctx.finished();
    }

    function showHint() {
      if (!puzzle?.playersTurn) return;
      hints = Math.min(2, hints + 1);
      slip();
      board.mark('hint', puzzle.answer.slice(0, hints));
      say(hints === 1 ? `Hint: move the piece on ${puzzle.answer[0]}` : `Hint: ${puzzle.answer.join(' to ')}`);
    }

    const touch = () => clock?.last && clock.touch();
    const onHide = () => { if (clock && !puzzle.solved) document.hidden || ctx.paused ? clock.pause() : clock.resume(); };
    root.addEventListener('pointerdown', touch);
    document.addEventListener('visibilitychange', onHide);
    const ticker = setInterval(tick, 1000);
    showSound();
    showLevel(await BT.level.load());

    if (saved) start(saved.data, saved.played, saved.elapsed, saved.slipped); else await load();

    return {
      onKey: (e) => {
        touch();
        return board?.onKey(e) || false;
      },
      onPause() { onHide(); tick(); }, // the time shown lags up to a second
      onResume: onHide,
      unmount() {
        if (puzzle) save();
        gone = true;
        clearInterval(ticker);
        timers.forEach(clearTimeout);
        root.removeEventListener('pointerdown', touch);
        document.removeEventListener('visibilitychange', onHide);
      }
    };
  }

  BT.activities.push({ id: 'chess', label: 'Chess', unit: 'puzzle', mount });
})(globalThis.BrainTease);
