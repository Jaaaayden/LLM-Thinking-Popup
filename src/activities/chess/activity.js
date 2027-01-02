(function (BT) {
  const { el } = BT;
  const LEAD_MS = 500; // look at the position before the opponent moves
  const REPLY_MS = 320;
  const NEXT_MS = 1100; // look at the solved position
  const BACK_MS = 450; // a wrong move is seen this long

  async function mount(root, ctx, saved) {
    let puzzle = null;
    let clock = null;
    let board = null;
    let pointed = 0; // what the hint shows for this move: 1 the piece, 2 also its target
    let slips = { mistakes: 0, hints: 0 }; // the first one costs the level and the streak
    let key = null; // this puzzle's mark, once it has one
    let wrong = false; // a wrong move is on show and about to be taken back
    let gone = false;
    const timers = new Set();
    const session = { solved: 0, timeMs: 0 };

    const view = BT.play(root, ctx, 'chess');
    const { space, say } = view;
    const level = el('span', { class: 'rating' });
    view.tag(level);
    const hint = el('button', { onclick: showHint, title: 'Shows the piece, then its target' }, 'Hint');
    const skip = el('button', { onclick: () => load(true) }, 'Skip');
    const next = el('button', { class: 'primary', onclick: () => { ctx.started(); load(); } }, 'Next puzzle');

    const later = (fn, ms) => {
      const id = setTimeout(() => { timers.delete(id); if (!gone) fn(); }, ms);
      timers.add(id);
    };
    const tick = () => { if (clock) view.time(clock.read()); };

    const save = () => ctx.save(puzzle && !puzzle.solved
      ? { data: puzzle.data, played: puzzle.played, elapsed: clock.read(), slips, key } : null);
    const slipped = () => slips.mistakes + slips.hints > 0;

    function showLevel(now, change = 0) {
      // The first few move it by hundreds, which would look like a verdict.
      const about = !BT.level.settled(now);
      level.textContent = `Your ELO: ${about ? '~' : ''}${Math.round(now.rating)}`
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
    // How the last ones went moves the next puzzle, see ramp.js.
    async function showLift() {
      if (!ctx.settings.harder) return view.lift({});
      const lift = BT.ramp.chess((await BT.run.load()).streak, await BT.ramp.loadChess());
      if (!gone) view.lift(lift);
    }
    const result = (ms) => view.result({
      how: !slipped() ? 'clean' : slips.mistakes + slips.hints === 1 ? 'helped' : 'miss', ms, label: puzzle.data.rating, ...slips, key
    });
    // what: 'mistakes' or 'hints'
    function slip(what) {
      const first = !slipped();
      slips = { ...slips, [what]: slips[what] + 1 };
      key ||= crypto.randomUUID();
      save();
      result();
      if (first) { rate(false); BT.ramp.recordChess(false).then(showLift); }
    }

    async function load(skipped = false) {
      for (const id of timers) clearTimeout(id);
      timers.clear();
      skip.disabled = hint.disabled = true;
      if (skipped && puzzle) await BT.puzzles.done(puzzle.data);
      const data = await BT.puzzles.next(ctx.settings);
      if (!gone) start(data);
    }

    function start(data, { played = 0, elapsed = 0, slips: before, slipped: lost, key: mark = null } = {}) {
      puzzle = new BT.Puzzle(data, played);
      clock = new BT.ActiveClock({ elapsed });
      if (ctx.paused) clock.pause();
      pointed = 0;
      // Until 1.7 mistakes and hints were one number, or only a yes.
      slips = typeof before === 'object' ? before : { mistakes: before ?? (lost ? 1 : 0), hints: 0 };
      key = mark;
      wrong = false;
      if (!board) {
        space.replaceChildren();
        board = new BT.Board(space, {
          targets: (square) => (wrong ? [] : puzzle.targets(square)),
          onMove: play,
          onIllegal: () => ctx.sounds.play('chess/illegal')
        });
      }
      board.reset(puzzle.player);
      show();
      view.caption([data.daily ? 'Daily puzzle' : data.again ? 'Second try' : 'Puzzle', data.rating && `ELO: ${data.rating}`].filter(Boolean).join(' · '));
      skip.disabled = hint.disabled = false;
      view.controls(hint, skip);
      tick();
      if (puzzle.playersTurn) {
        ask(played > 1);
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
    const ask = (again = false) => {
      const side = puzzle.player === 'w' ? 'White' : 'Black';
      say(again ? `Where you left off: ${side} to play` : `${side} to play: find the best move`);
    };

    function reply() {
      const move = puzzle.next();
      show();
      ctx.sounds.playMove(move, { byOpponent: true, check: puzzle.game.in_check() });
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
        // Let the move be seen, then take it back. That comes first: nothing
        // that goes wrong with saving or sound may leave it on the board.
        wrong = true;
        later(() => { wrong = false; show(); }, BACK_MS);
        show(fen, [from, to]);
        board.flash(to, 'wrong');
        say('Not that one. Try again!', 'bad');
        ctx.sounds.play('chess/wrong');
        slip('mistakes');
        return;
      }
      pointed = 0;
      show();
      board.flash(to, 'right');
      ctx.sounds.playMove(move, { check });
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
      result(ms);
      // Speed counts for a puzzle that was new and went without help.
      const moves = Math.ceil((puzzle.data.moves.length - (puzzle.data.lead ? 1 : 0)) / 2);
      const pace = slipped() || puzzle.data.again ? null : BT.ramp.recordChess(true, ms / moves);
      const saved = Promise.all([BT.puzzles.done(puzzle.data), slipped() || rate(true), pace]);
      tick();
      ctx.sounds.play('chess/solved');
      const theme = BT.choose.THEMES[puzzle.data.theme];
      const text = `${BT.solvedText(slips)}${theme ? ` ${theme}.` : ''}`;
      say(text, 'good');
      saved.then(async ([, , form]) => {
        await showLift();
        if (!gone && puzzle.solved && ctx.settings.harder && form?.last === 'quick') say(text.replace('Solved!', `Solved quickly! Next +${BT.ramp.chess(0, form).pace} ELO.`), 'good');
      });
      skip.disabled = hint.disabled = true;
      // The next one comes by itself. With the answer ready, stop here instead of pulling the user on.
      // It may also get ready while the solved one is on show.
      if (ctx.answerReady) view.controls(next);
      else later(() => saved.then(() => { if (ctx.answerReady) view.controls(next); else load(); }), NEXT_MS);
      ctx.finished();
    }

    function showHint() {
      if (!puzzle?.playersTurn || wrong) return;
      if (pointed < 2) { pointed++; slip('hints'); }
      board.mark('hint', puzzle.answer.slice(0, pointed));
      say(pointed === 1 ? `Hint: move the piece on ${puzzle.answer[0]}` : `Hint: ${puzzle.answer.join(' to ')}`);
    }

    const touch = () => clock?.last && clock.touch();
    const onHide = () => { if (clock && !puzzle.solved) document.hidden || ctx.paused ? clock.pause() : clock.resume(); };
    root.addEventListener('pointerdown', touch);
    document.addEventListener('visibilitychange', onHide);
    const ticker = setInterval(tick, 1000);
    showLevel(await BT.level.load());
    showLift();

    if (saved) start(saved.data, saved); else await load();

    return {
      onKey: (e) => {
        touch();
        if (e.key === 'Enter' && next.isConnected && !e.target.closest?.('button')) {
          next.click();
          return true;
        }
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
