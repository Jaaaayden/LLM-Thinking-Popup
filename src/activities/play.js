// What every puzzle looks like: a line of text right above the board, the board,
// and next to it (or below, in a narrow card) the controls and how it is going:
// the streak in chess, the user's own times in the other puzzles.
//   const play = BT.play(root, ctx, game)
//   play.space           put the board here
//   play.caption(...)    the text above the board; play.time(ms)
//   play.say(text, kind) the line that also says "Solved": '', 'good' or 'bad'
//   play.controls(...)   the buttons; play.tag(node) goes next to the text
//   play.result({ how, ms, label })   chess only, see run.js. Returns the run
//   play.level(step)                  the others: whose times to show
//   play.solved({ how, ms, step })    and this one's result, see ramp.js. Returns the form
(function (BT) {
  const { el, seconds } = BT;
  const ICON = { clean: 'M3.5 8.5l3 3 6-7', helped: 'M4 8h8', miss: 'M4.5 4.5l7 7M11.5 4.5l-7 7' };
  const FLAME = 'M8 1.6c.6 2.6 3.9 4 3.9 7.6A3.9 3.9 0 0 1 8 13.2 3.9 3.9 0 0 1 4.1 9.2c0-1.6.8-2.6 1.6-3.4.2 1 .7 1.6 1.3 1.8C6.7 5.4 7 3.3 8 1.6z';
  const NAMES = { clean: 'Solved', helped: 'Solved with help', miss: 'Missed' };
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SPRING = 'cubic-bezier(.3, 1.5, .5, 1)';

  function icon(path, props = {}) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    for (const [key, value] of Object.entries(props)) svg.setAttribute(key, value);
    for (const d of [].concat(path)) {
      const node = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      node.setAttribute('d', d);
      svg.append(node);
    }
    return svg;
  }

  BT.play = function play(root, ctx, game) {
    const caption = el('div', { class: 'caption' });
    const time = el('span', { class: 'time' });
    const sound = el('button', { class: 'icon', onclick: toggleSound });
    const space = el('div', { class: 'board-space' });
    const chip = el('span', { class: 'chip', hidden: true });
    const count = el('b', { class: 'count' }, '0');
    const best = el('span', { class: 'soft best' });
    const bar = el('i');
    const goal = el('span', { class: 'soft goal' });
    const marks = el('ol', { class: 'marks', 'aria-label': 'Puzzles today' });
    const up = el('span', { class: 'raised', title: BT.play.RAISED });
    const mine = el('span', { class: 'mine' });
    const own = Object.fromEntries(['now', 'best', 'usual', 'today'].map((name) => [name, el('dd')]));
    const more = (text) => el('span', { class: 'more' }, text); // left out where there is little room
    const TIMES = { now: ['this one'], best: [more('your '), 'best'], usual: [more('your '), 'usual'], today: [more('solved '), 'today'] };
    const status = el('div', { class: 'status', role: 'status' });
    const tag = el('div', { class: 'tag' });
    const controls = el('div', { class: 'controls' });
    root.append(el('div', { class: 'play', 'data-game': game },
      el('div', { class: 'above' }, chip, caption, up, el('i', { class: 'gap' }), mine, time, sound),
      space,
      el('div', { class: 'beside' },
        game !== 'chess' ? el('dl', { class: 'times' }, ...Object.entries(TIMES).map(([name, text]) => el('div', { class: name }, el('dt', {}, ...text), own[name])))
          : el('div', { class: 'run' },
          el('div', { class: 'streak' }, icon(FLAME, { class: 'flame' }), count, el('span', { class: 'words' }, el('span', {}, 'in a row today'), best)),
          el('div', { class: 'bar' }, bar), goal, marks),
        el('div', { class: 'says' }, status, tag),
        controls)));

    function toggleSound() {
      ctx.settings.sound = ctx.sounds.enabled = !ctx.sounds.enabled;
      BT.settings.save({ sound: ctx.settings.sound });
      showSound();
    }
    function showSound() {
      const { enabled } = ctx.sounds;
      sound.replaceChildren(icon(['M2.5 6.2h2.3l3.2-2.7v9l-3.2-2.7H2.5z', enabled ? 'M10.5 5.8a3.2 3.2 0 0 1 0 4.400M12.3 4a5.8 5.8 0 0 1 0 8' : 'M11 6.2l3.4 3.6M14.4 6.2L11 9.8']));
      sound.title = sound.ariaLabel = enabled ? 'Sound on' : 'Sound off';
    }

    // Whole rows only, with the newest marks.
    function fit() {
      const all = [...marks.children];
      all.forEach((li) => { li.hidden = false; });
      const room = marks.clientHeight;
      if (!room || !all.length) return;
      const gap = 8;
      const rows = Math.max(0, Math.floor((room + gap) / (all[0].offsetHeight + gap)));
      const columns = getComputedStyle(marks).gridTemplateColumns.split(' ').length;
      all.slice(0, Math.max(0, all.length - rows * columns)).forEach((li) => { li.hidden = true; });
    }
    new ResizeObserver(fit).observe(marks);

    // One <li> per mark. The newest pops in.
    let drawn = null;
    function draw(run, { fresh = false, milestone = 0 } = {}) {
      drawn = run;
      const [from, to] = BT.run.around(run.streak);
      count.textContent = run.streak;
      best.textContent = run.best > run.streak ? `best ${run.best}` : run.streak > 1 ? 'your best' : '';
      goal.textContent = `${to - run.streak} more to ${to}`;
      bar.style.width = `${((run.streak - from) / (to - from)) * 100}%`;
      root.firstChild.classList.toggle('hot', run.streak >= 3);
      chip.hidden = !run.streak;
      chip.replaceChildren(icon(FLAME, { class: 'flame' }), String(run.streak));
      chip.title = `${run.streak} in a row today${run.best > run.streak ? `, best ${run.best}` : ''}`;
      marks.replaceChildren(...run.marks.map(({ how, ms, label }) => el('li', {
        class: how, title: [NAMES[how], label, ms && seconds(ms)].filter(Boolean).join(' · ')
      }, icon(ICON[how]), el('small', {}, String(label || (ms ? seconds(ms) : ''))))));
      fit();
      if (!fresh || calm()) return;
      marks.lastChild?.animate([{ transform: 'scale(.2)', opacity: 0 }, {}], { duration: 260, easing: SPRING });
      if (run.streak) for (const node of [count, chip]) node.animate([{}, { transform: 'scale(1.28)' }, {}], { duration: 320, easing: 'ease-out' });
      if (milestone) for (const node of [chip, root.querySelector('.run')]) node.animate([{}, { boxShadow: '0 0 0 4px #f59e0b66, 0 0 28px #f59e0b80', offset: .3 }, {}], { duration: 900, easing: 'ease-out' });
    }
    if (game === 'chess') BT.run.load().then((run) => { if (!drawn) draw(run); });
    showSound();

    // The user's times at this step. fresh: they have just changed.
    let step = null;
    function drawTimes(form, fresh = false) {
      const ms = (list) => (list?.[step] ? seconds(list[step]) : '–');
      const better = fresh && own.best.textContent !== ms(form.best);
      own.best.textContent = ms(form.best);
      own.usual.textContent = ms(form.usual);
      own.today.textContent = form.today;
      mine.textContent = form.best?.[step] ? `best ${seconds(form.best[step])}` : '';
      own.best.parentNode.classList.toggle('new', better);
      if (better && !calm()) own.best.animate([{}, { transform: 'scale(1.25)' }, {}], { duration: 320, easing: 'ease-out' });
    }

    return {
      space,
      caption: (...parts) => caption.replaceChildren(...parts),
      // Steps above the user's setting.
      raise(n) { up.textContent = n > 0 ? `+${n}` : ''; },
      time(ms) { time.textContent = own.now.textContent = seconds(ms); },
      async level(at) {
        step = at;
        const form = await BT.ramp.load(game);
        if (step === at) drawTimes(form);
      },
      async solved(result) {
        const form = await BT.ramp.record(game, result);
        if (root.isConnected && step === result.step) drawTimes(form, true);
        return form;
      },
      say(text, kind = '') {
        status.textContent = text;
        status.className = `status ${kind}`;
      },
      tag: (...parts) => tag.replaceChildren(...parts),
      controls: (...buttons) => controls.replaceChildren(...buttons),
      async result(result) {
        const done = await BT.run.record({ game, ...result });
        if (root.isConnected) draw(done.after, { fresh: true, milestone: done.milestone });
        return done;
      }
    };
  };
  BT.play.RAISED = 'Harder than your setting, because you are on a roll';
})(globalThis.BrainTease = globalThis.BrainTease || {});
