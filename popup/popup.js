(async function (BT) {
  const { el } = BT;
  const $ = (id) => document.getElementById(id);
  const settings = await BT.settings.load();

  // The same question as on a chat site, for whoever opens the popup first.
  if (!await BT.consent.given()) {
    $('consent').querySelector('b').after(...BT.consent.text('the AI').map((line) => el('p', {}, line)));
    $('agree').onclick = async () => { await BT.consent.give(); $('consent').hidden = true; };
    $('consent').hidden = false;
  }
  $('policy').href = BT.consent.POLICY;
  const { NAMES } = BT.ramp;

  // Every control with data-setting reads and writes that setting.
  function set(name, value) {
    settings[name] = value;
    BT.settings.save({ [name]: value });
    draw();
  }
  for (const control of document.querySelectorAll('[data-setting]')) {
    const name = control.dataset.setting;
    if (control.type === 'checkbox') control.checked = settings[name];
    else if (control.type === 'radio') control.checked = control.value === String(settings[name]);
    else control.value = settings[name];
    const number = typeof settings[name] === 'number';
    control.oninput = () => {
      if (name === 'activity') {
        chrome.storage.local.set({ activityPicked: Date.now() }); // also in chats that had another
        unfold(control.value);
      }
      if (name.startsWith('base')) BT.ramp.reset(name.slice(4).toLowerCase()).then(drawSteps);
      set(name, control.type === 'checkbox' ? control.checked : number ? Number(control.value) : control.value);
    };
  }
  // Each activity's settings fold out of its row; the one in use is open.
  function unfold(id) {
    for (const row of document.querySelectorAll('[data-activity]')) row.open = row.dataset.activity === id;
  }
  unfold(settings.activity);
  const state = (id, text) => { document.querySelector(`[data-activity=${id}] .state`).textContent = text; };

  function draw() {
    drawSteps();
    state('feed', document.querySelector('[data-setting=feedSite]').selectedOptions[0].textContent);
    for (const part of document.querySelectorAll('[data-not-for]')) part.hidden = part.dataset.notFor === settings.activity;
    $('delayHint').textContent = settings.startDelay
      ? `Skips quick replies, such as one done in ${settings.startDelay - 1} s.` : 'Shows for every reply, even a quick one.';
  }
  draw();

  // Tabs. The popup opens on the one it was closed on.
  const tabs = [...document.querySelectorAll('[role=tab]')];
  function show(id, slide = true) {
    for (const tab of tabs) {
      const on = tab.id === `tab-${id}`;
      tab.ariaSelected = String(on);
      tab.tabIndex = on ? 0 : -1;
      $(tab.id.slice(4)).hidden = !on;
      if (on) Object.assign($('thumb').style, { width: `${tab.offsetWidth}px`, translate: `${tab.offsetLeft}px 0`, transition: slide ? '' : 'none' });
    }
    try { localStorage.popupTab = id; } catch { /* only a convenience */ }
  }
  tabs.forEach((tab, i) => {
    tab.onclick = () => show(tab.id.slice(4));
    tab.onkeydown = (e) => {
      const to = tabs[i + ({ ArrowLeft: -1, ArrowRight: 1 }[e.key] || 0)];
      if (to && to !== tab) { to.focus(); to.click(); }
    };
  });
  show(tabs.some((tab) => tab.id === `tab-${localStorage.popupTab}`) ? localStorage.popupTab : 'general', false);

  // What the streak has made of each base.
  async function drawSteps() {
    for (const at of document.querySelectorAll('.now')) {
      const { game } = at.dataset;
      const base = settings[`base${game[0].toUpperCase()}${game.slice(1)}`];
      const { step, raised, next, left } = BT.ramp.step(game, base, await BT.ramp.load(game), settings.harder);
      at.textContent = [raised && `Now at ${NAMES[step]}`, settings.harder && next && `${left} more in a row for ${NAMES[next]}`].filter(Boolean).join(', ');
      state(game, NAMES[step]);
    }
  }

  $('sites').append(...BT.adapters.map(({ id, name }) => el('label', {}, name, el('input', {
    type: 'checkbox', class: 'switch', role: 'switch',
    checked: !settings.sitesOff.includes(id),
    onchange: (e) => set('sitesOff', e.target.checked ? settings.sitesOff.filter((s) => s !== id) : [...settings.sitesOff, id])
  }))));

  const cards = (await BT.decks.cards()).length;
  $('cardCount').textContent = cards === 1 ? '1 card' : cards ? `${cards} cards` : 'e.g. from Quizlet or Anki';
  state('cards', cards ? $('cardCount').textContent : 'None yet');
  $('notes').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('src/notes/notes.html') });

  $('videos').value = await BT.videos.loadText();
  $('videos').oninput = () => {
    BT.videos.saveText($('videos').value);
    drawVideos();
  };
  function drawVideos() {
    const { links, bad } = BT.videos.parseLinks($('videos').value);
    $('videoNote').className = bad.length ? 'help bad' : 'help';
    $('videoNote').textContent = bad.length ? `Not a public YouTube link: ${bad[0].slice(0, 60)}`
      : links.length ? `${links.length} ${links.length === 1 ? 'link' : 'links'}` : 'Your own links, played as “My links”.';
  }
  drawVideos();

  async function drawStats() {
    const stats = await BT.stats.load();
    $('streak').textContent = BT.stats.currentStreak(stats, new Date());
    $('solved').textContent = stats.solved;
    $('average').textContent = stats.solved ? BT.seconds(BT.stats.average(stats)) : '–';
    $('best').textContent = stats.best;
    const run = await BT.run.load();
    $('run').textContent = run.streak;
    $('bestRun').textContent = run.best;
  }
  drawStats();
  $('reset').onclick = async () => {
    if ($('reset').textContent === 'Reset stats') { $('reset').textContent = 'Press again to reset'; return; }
    await BT.stats.reset();
    await chrome.storage.local.remove([BT.run.KEY]);
    $('reset').textContent = 'Reset stats';
    drawStats();
  };

  // Asks the content script of the tab under the popup.
  async function ask(message) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    try { return { answer: await chrome.tabs.sendMessage(tab.id, message) }; } catch { return null; }
  }
  const NOT_HERE = `Works on ${BT.adapters.map((a) => a.name).join(', ')}. If this is one of them, reload the tab.`;

  $('open').onclick = async () => {
    const reached = await ask({ type: 'open' });
    if (reached) return window.close();
    $('openNote').textContent = NOT_HERE;
    $('openNote').hidden = false;
  };

  const STAGES = { idle: 'idle', answering: 'answering', question: 'question for you', ready: 'answer ready' };

  // Shows how many elements each selector matches now, next to the last check.
  const LAST = 'lastCheck';
  $('check').onclick = async () => {
    const site = (await ask({ type: 'check' }))?.answer;
    $('result').hidden = false;
    if (!site) return $('result').replaceChildren(el('p', { class: 'bad' }, NOT_HERE));
    const last = (await chrome.storage.local.get([LAST]))[LAST];
    const before = last?.id === site.id ? last.counts : null;
    const counts = Object.fromEntries([...site.busy, ...site.ask, ...site.reply, ...site.send].map((s) => [s.selector, s.count]));
    await chrome.storage.local.set({ [LAST]: { id: site.id, counts } });

    const cell = (count) => el('td', { class: count ? 'good' : count === null ? 'bad' : 'none' },
      count === undefined ? '–' : count === null ? 'error' : String(count));
    const table = (title, list) => el('table', {},
      el('tr', {}, el('th', {}, title), el('th', {}, before ? 'last check' : ''), el('th', {}, 'now')),
      ...list.map((s) => el('tr', {}, el('td', { title: s.seen ? `Seen live ${s.seen}` : 'Not seen on the live site yet' }, s.selector),
        before ? cell(before[s.selector]) : el('td'), cell(s.count))));
    const report = [`BrainTease ${chrome.runtime.getManifest().version}, ${site.name}: ${site.stage}`,
      ...Object.entries(counts).map(([selector, count]) => `${count} ${selector}`), '', site.outline].join('\n');
    const copy = el('button', { class: 'link', title: 'How the page is built, for fixing it. None of your text', onclick: async () => {
      await navigator.clipboard.writeText(report);
      copy.textContent = 'Copied';
    } }, 'Copy report');
    $('result').replaceChildren(
      el('p', {}, el('b', {}, `${site.name}: ${STAGES[site.stage]}`)),
      table('Answering', site.busy),
      ...(site.ask.length ? [table('Question for you', site.ask)] : []),
      table('Replies', site.reply),
      table('Send button', site.send),
      el('p', { class: 'soft' }, `Check once while it answers (some rows of the first list match) and once after (none do). To fix one: src/adapters/${site.id}.js`),
      copy);
  };
})(globalThis.BrainTease);
