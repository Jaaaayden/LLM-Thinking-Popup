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
    let gone = false;
    const timers = new Set();
    const session = { solved: 0, timeMs: 0 };
    let skipDaily = false;

    const title = el('span', { class: 'soft' });
    const time = el('span', { class: 'soft', title: 'Time on this puzzle' });
    const space = el('div', { class: 'board-space' });
    const status = el('div', { class: 'status', role: 'status' });
    const hint = el('button', { onclick: showHint, title: 'Shows the piece, then its target' }, 'Hint');
    const skip = el('button', { onclick: () => load(true) }, 'Skip');
    const next = el('button', { class: 'primary', hidden: true, onclick: () => load() }, 'Next puzzle');
    const sound = el('button', { onclick: toggleSound });
    const score = el('span', { class: 'soft' });
    root.append(
      el('div', { class: 'row spread' }, title, time), space, status,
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
      const average = session.solved ? ` · average ${seconds(session.timeMs / session.solved)}` : '';
      score.textContent = `${session.solved} solved now${average}`;
    }

    const save = () => ctx.save(puzzle && !puzzle.solved
      ? { data: puzzle.data, played: puzzle.played, elapsed: clock.read() } : null);

    async function load(skipped = false) {
      for (const id of timers) clearTimeout(id);
      timers.clear();
      // A skipped daily puzzle waits until tomorrow's.
      if (skipped && puzzle?.data.daily) skipDaily = true;
      skip.disabled = hint.disabled = true;
      next.hidden = true;
      say('Loading puzzle...');
      const data = await BT.puzzles.next({ ...ctx.settings, daily: ctx.settings.daily && !skipDaily });
      if (gone) return;
      if (data) return start(data);
      puzzle = clock = null;
      board = null;
      space.replaceChildren(el('div', { class: 'empty' },
        el('p', {}, 'No puzzle: Lichess did not answer.'), el('button', { class: 'primary', onclick: () => load() }, 'Try again')));
      say('');
    }

    function start(data, played = 0, elapsed = 0) {
      puzzle = new BT.Puzzle(data, played);
      clock = new BT.ActiveClock({ elapsed });
      hints = 0;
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
      title.textContent = [data.daily ? 'Daily puzzle' : 'Puzzle', data.rating && `rated ${data.rating}`].filter(Boolean).join(' · ');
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
      BT.puzzles.done(puzzle.data);
      tick();
      ctx.sounds.play('success');
      say(`Solved in ${seconds(ms)}!`, 'good');
      skip.hidden = hint.hidden = true;
      next.hidden = false;
      // With the answer ready, stop here instead of pulling the user on.
      if (!ctx.answerReady) later(load, NEXT_MS);
      ctx.finished();
    }

    function showHint() {
      if (!puzzle?.playersTurn) return;
      hints = Math.min(2, hints + 1);
      board.mark('hint', puzzle.answer.slice(0, hints));
      say(hints === 1 ? `Hint: move the piece on ${puzzle.answer[0]}` : `Hint: ${puzzle.answer.join(' to ')}`);
    }

    const touch = () => clock?.last && clock.touch();
    const onHide = () => { if (clock && !puzzle.solved) document.hidden ? clock.pause() : clock.resume(); };
    root.addEventListener('pointerdown', touch);
    document.addEventListener('visibilitychange', onHide);
    const ticker = setInterval(tick, 1000);
    showSound();

    if (saved) start(saved.data, saved.played, saved.elapsed); else await load();

    return {
      onKey: (e) => {
        touch();
        return board?.onKey(e) || false;
      },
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

  BT.activities.push({ id: 'chess', label: 'Chess', mount });
})(globalThis.BrainTease);
