// What every puzzle looks like: a line of text right above the board, the board,
// and next to it (or below, in a narrow card) the controls and how it is going:
// the streak in chess, the user's own times in the other puzzles.
//   const play = BT.play(root, ctx, game)
//   play.space           put the board here
//   play.caption(...)    the text above the board; play.time(ms)
//   play.say(text, kind) the line that also says "Solved": '', 'good', 'bad', or 'soft' for how to play
//   play.controls(...)   the buttons; play.tag(node) goes next to the text
//   play.result({ how, ... })         chess only, see run.js. Returns the run
//   play.level(step, base)            the others: whose times to show, and how far it is to the next step
//   play.solved({ how, ms, step })    and this one's result, see ramp.js. Returns the form
(function (BT) {
  const { el, seconds } = BT;
  const ICON = { clean: 'M3.5 8.5l3 3 6-7', helped: 'M4 8h8', miss: 'M4.5 4.5l7 7M11.5 4.5l-7 7' };
  const FLAME = 'M8 1.6c.6 2.6 3.9 4 3.9 7.6A3.9 3.9 0 0 1 8 13.2 3.9 3.9 0 0 1 4.1 9.2c0-1.6.8-2.6 1.6-3.4.2 1 .7 1.6 1.3 1.8C6.7 5.4 7 3.3 8 1.6z';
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

  // What was solved stands out; what comes after it is quieter.
  function solvedLine(text) {
    const end = text.indexOf('!') + 1;
    return [icon(ICON.clean, { class: 'tick' }), el('b', {}, text.slice(0, end)), el('span', { class: 'soft' }, text.slice(end))];
  }

  // The difficulty menu above the board. Chrome leaves the focus in it after a look with
  // the mouse, where the next key would pick another entry: byMouse says that is so.
  BT.difficultyMenu = (choose) => {
    const menu = el('select', {
      class: 'base', 'aria-label': 'Difficulty', onpointerdown: () => { menu.byMouse = true; }, onblur: () => { menu.byMouse = false; },
      onchange: () => choose(menu.value)
    }, ...Object.entries(BT.ramp.BASES).map(([id, name]) => el('option', { value: id }, name)));
    menu.byMouse = false;
    return menu;
  };

  const count = (n, one, many) => n && `${n} ${n === 1 ? one : many}`;
  // -> 'Solved!', or 'Solved with 1 mistake and 2 hints!'
  BT.solvedText = ({ mistakes = 0, hints = 0 } = {}) => {
    const help = [count(mistakes, 'mistake', 'mistakes'), count(hints, 'hint', 'hints')].filter(Boolean).join(' and ');
    return `Solved${help && ` with ${help}`}!`;
  };

  BT.play = function play(root, ctx, game) {
    const caption = el('div', { class: 'caption' });
    const time = el('span', { class: 'time' });
    const sound = el('button', { class: 'icon', onclick: toggleSound });
    const space = el('div', { class: 'board-space' });
    const chip = el('span', { class: 'chip', hidden: true });
    const total = el('b', { class: 'count' }, '0');
    const best = el('span', { class: 'soft best' });
    const bar = el('i');
    const goal = el('span', { class: 'soft goal' });
    const marks = el('ol', { class: 'marks', 'aria-label': 'Puzzles today' });
    const up = el('span', { class: 'raised' });
    const pips = el('span', { class: 'pips', 'aria-hidden': 'true' }, ...Array.from({ length: BT.ramp.NEED }, () => el('i')));
    const ahead = el('span', { class: 'soft' });
    const next = el('div', { class: 'next', title: BT.play.RULE, hidden: true }, pips, ahead);
    const lift = el('span', { class: 'soft lift', title: 'ELO added to the puzzles you usually get' });
    const mine = el('span', { class: 'mine' });
    const own = Object.fromEntries(['now', 'best', 'usual', 'today'].map((name) => [name, el('dd')]));
    const more = (text) => el('span', { class: 'more' }, text); // left out where there is little room
    const TIMES = { now: ['this one'], best: [more('your '), 'best'], usual: [more('your '), 'usual'], today: [more('solved '), 'today'] };
    const status = el('div', { class: 'status', role: 'status' });
    const tag = el('div', { class: 'tag' });
    const controls = el('div', { class: 'controls' });
    root.append(el('div', { class: 'play', 'data-game': game },
      el('div', { class: 'above' }, chip, caption, up, el('span', { class: 'clock' }, time, mine), sound),
      space,
      el('div', { class: 'beside' },
        game !== 'chess' ? el('dl', { class: 'times' }, ...Object.entries(TIMES).map(([name, text]) => el('div', { class: name }, el('dt', {}, ...text), own[name])), next)
          : el('div', { class: 'run' },
          el('div', { class: 'streak' }, icon(FLAME, { class: 'flame' }), total, el('span', { class: 'words' }, el('span', {}, 'in a row today'), best)),
          el('div', { class: 'bar' }, bar), goal),
        el('div', { class: 'says' }, status, tag),
        controls,
        ...(game === 'chess' ? [lift, marks] : []))));
    const frame = root.firstChild;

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

    // Whole rows only, with the newest marks. A row with mistakes or hints is higher.
    function fit() {
      const all = [...marks.children];
      all.forEach((li) => { li.hidden = false; });
      if (!marks.clientHeight) return;
      for (const li of all) {
        if (marks.scrollHeight <= marks.clientHeight) return;
        li.hidden = true;
      }
    }
    new ResizeObserver(fit).observe(marks);

    // One <li> per mark. The one that changed pops in.
    let drawn = null;
    function draw(run, { fresh = false, key, milestone = 0 } = {}) {
      drawn = run;
      const [, to] = BT.run.around(run.streak);
      total.textContent = run.streak;
      best.textContent = run.best > run.streak ? `best ${run.best}` : run.streak > 1 ? 'your best' : '';
      goal.textContent = run.streak ? `Goal: ${to} in a row` : `${to} in a row lights the flame`;
      bar.style.width = `${(run.streak / to) * 100}%`;
      frame.classList.toggle('hot', run.streak >= 3);
      chip.hidden = !run.streak;
      chip.replaceChildren(icon(FLAME, { class: 'flame' }), String(run.streak));
      chip.title = `${run.streak} in a row today${run.best > run.streak ? `, best ${run.best}` : ''}`;
      marks.replaceChildren(...run.marks.map(({ how, ms, label, mistakes, hints }) => el('li', {
        class: how,
        title: [ms ? `Solved in ${seconds(ms)}` : 'Not solved', label && `ELO: ${label}`, count(mistakes, 'mistake', 'mistakes'), count(hints, 'hint', 'hints')].filter(Boolean).join(' · ')
      }, icon(ICON[how]), ...[label, mistakes && `${mistakes} wrong`, count(hints, 'hint', 'hints')].filter(Boolean).map((text) => el('small', {}, String(text))))));
      fit();
      if (!fresh || calm()) return;
      const at = key ? run.marks.findIndex((m) => m.key === key) : -1;
      marks.children[at < 0 ? run.marks.length - 1 : at]?.animate([{ transform: 'scale(.2)', opacity: 0 }, {}], { duration: 260, easing: SPRING });
      if (run.streak) for (const node of [total, chip]) node.animate([{}, { transform: 'scale(1.28)' }, {}], { duration: 320, easing: 'ease-out' });
      if (milestone) for (const node of [chip, root.querySelector('.run')]) node.animate([{}, { boxShadow: '0 0 0 4px #f59e0b66, 0 0 28px #f59e0b80', offset: .3 }, {}], { duration: 900, easing: 'ease-out' });
    }
    if (game === 'chess') BT.run.load().then((run) => { if (!drawn) draw(run); });
    ctx.sounds.changed = showSound; // switched somewhere else, see card.js
    showSound();

    // The user's times at this step. fresh: they have just changed.
    let step = null;
    let base = null;
    // How far it is to the next step. -> the same as a sentence, for right after a puzzle
    function drawNext(form) {
      const { NAMES, NEED, STEPS } = BT.ramp;
      const { harder } = ctx.settings;
      const now = BT.ramp.step(game, base, form, harder);
      const [at, to] = [step, now.step].map((name) => STEPS[game].indexOf(name));
      up.replaceChildren(...(step === base ? [] : [el('span', { class: 'word' }, 'now '), NAMES[step]])); // the word goes where there is no room
      up.title = step === base ? '' : `You start at ${NAMES[base]}. ${BT.play.RULE}`;
      const left = now.next && `${now.left} more in a row for ${NAMES[now.next]}`;
      const text = to !== at ? `Next: ${NAMES[now.step]}` : left || 'The hardest there is';
      const full = to > at ? NEED : to < at ? 0 : NEED - now.left;
      [...pips.children].forEach((pip, i) => pip.classList.toggle('on', i < full));
      ahead.textContent = text;
      next.hidden = !harder;
      return harder && (now.next || to !== at) ? text : '';
    }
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
      time(ms) { time.textContent = own.now.textContent = seconds(ms); },
      // Chess: what the next puzzle gets on top, see ramp.js.
      lift({ row, pace }) {
        const signed = (n) => `${n > 0 ? '+' : '−'}${Math.abs(n)}`;
        const parts = [row && `${signed(row)} for the streak`, pace && `${signed(pace)} for ${pace > 0 ? 'speed' : 'taking longer'}`].filter(Boolean);
        lift.textContent = parts.length ? `Next: your usual ${parts.join(', ')}` : '';
      },
      async level(at, from) {
        step = at;
        base = from;
        const form = await BT.ramp.load(game);
        if (step !== at) return;
        drawTimes(form);
        drawNext(form);
      },
      async solved(result) {
        const form = await BT.ramp.record(game, result);
        if (root.isConnected && step === result.step) {
          drawTimes(form, true);
          const text = drawNext(form);
          if (text && frame.classList.contains('solved')) status.append(' ', el('span', { class: 'soft then' }, text));
        }
        return form;
      },
      say(text, kind = '') {
        const solved = text.startsWith('Solved');
        frame.classList.toggle('solved', solved);
        frame.classList.toggle('aided', solved && text.includes(' with '));
        if (solved) status.replaceChildren(...solvedLine(text)); else status.textContent = text;
        status.className = `status ${kind}`;
      },
      tag: (...parts) => tag.replaceChildren(...parts),
      controls: (...buttons) => controls.replaceChildren(...buttons),
      async result(result) {
        const done = await BT.run.record({ game, ...result });
        if (root.isConnected) draw(done.after, { fresh: true, key: result.key, milestone: done.milestone });
        return done;
      }
    };
  };
  BT.play.RULE = '3 in a row without a mistake or hint go a step up, and quick ones count twice. Two in a row with help go a step down.';
})(globalThis.BrainTease = globalThis.BrainTease || {});
