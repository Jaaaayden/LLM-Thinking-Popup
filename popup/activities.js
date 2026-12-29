// The chess, video and feed parts of the popup that are more than one setting.
(async function (BT) {
  const { el } = BT;
  const $ = (id) => document.getElementById(id);
  const settings = await BT.settings.load();
  const state = (id, text) => { document.querySelector(`[data-activity=${id}] .state`).textContent = text; };

  // Chess: the level, and a linked Chess.com or Lichess account.
  async function drawLevel() {
    const level = await BT.level.load();
    const known = level.played || level.from;
    const from = level.from && `from ${BT.accounts.SITES[level.from].name}`;
    const { value, selectedOptions } = $('puzzleLevel');
    state('chess', value !== 'auto' ? selectedOptions[0].textContent.split(',')[0] : known ? `Level ${Math.round(level.rating)}` : 'Matches my level');
    $('level').replaceChildren(
      el('span', {}, el('b', {}, known ? `Level ${Math.round(level.rating)}` : 'Level not known yet'),
        el('span', { class: 'soft' }, level.played ? `± ${Math.round(level.rd)} · ${level.played} ${level.played === 1 ? 'puzzle' : 'puzzles'}`
          : from || 'solve a few to find it')),
      ...(known ? [el('button', { class: 'link', title: 'Forget the level and find it again', onclick: startOver }, 'Start over')] : []));
  }

  async function startOver() {
    await BT.level.reset();
    const account = await BT.accounts.load();
    if (account?.estimate) await BT.level.start(account.estimate, account.site);
    drawLevel();
  }

  // Chess.com gives no current puzzle rating, only the best and the lowest.
  function figure(label, rating) {
    if (!rating) return null;
    const best = rating.best && rating.best !== rating.now ? `best ${rating.best}` : 'now';
    return el('div', {}, el('span', { class: 'soft' }, label), el('b', {}, String(rating.now ?? rating.best)),
      el('span', { class: 'soft' }, rating.now ? best : 'best ever'));
  }

  async function drawAccount(account) {
    const note = el('p', { class: 'soft', role: 'status' });
    if (account) {
      const { ratings, estimate, site, name } = account;
      const where = BT.accounts.SITES[site].name;
      const found = [figure('Rapid', ratings.rapid), figure('Blitz', ratings.blitz), figure('Puzzles', ratings.puzzle)].filter(Boolean);
      const { played } = await BT.level.load();
      note.textContent = played >= BT.level.OWN_RESULTS ? `Your ${played} puzzles here count for more than these.` : !estimate ? 'No ratings there yet, so your results here decide.'
        : site === 'lichess' && estimate.basis === 'puzzle' ? `Starts you at ${estimate.rating}; then your results here decide.`
          : `Starts you near ${estimate.rating}, an estimate from ${estimate.basis}; then your results here decide.`;
      return $('account').replaceChildren(
        el('div', { class: 'field' }, el('span', {}, el('b', {}, name), el('span', { class: 'soft' }, ` on ${where}`)),
          el('button', { class: 'link', onclick: async () => { await BT.accounts.unlink(); drawAccount(null); } }, 'Unlink')),
        el('div', { class: 'ratings' }, ...found), note);
    }
    const site = el('select', { 'aria-label': 'Site' },
      ...Object.entries(BT.accounts.SITES).map(([id, s]) => el('option', { value: id }, s.name)));
    const name = el('input', { type: 'text', 'aria-label': 'Username', placeholder: 'Username', autocomplete: 'off', spellcheck: false });
    const link = el('button', { type: 'submit' }, 'Link');
    note.textContent = 'Only the username is sent. Not affiliated with either site.';
    $('account').replaceChildren(el('div', {}, 'Start from my rating'), el('form', {
      async onsubmit(e) {
        e.preventDefault();
        if (link.disabled) return;
        link.disabled = true;
        link.textContent = 'Looking…';
        try {
          await drawAccount(await BT.accounts.link(site.value, name.value));
          drawLevel();
        } catch (error) {
          link.disabled = false;
          link.textContent = 'Link';
          note.className = 'bad';
          note.textContent = error.message;
        }
      }
    }, site, name, link), note);
  }

  drawLevel();
  $('puzzleLevel').addEventListener('input', drawLevel);
  chrome.storage.onChanged.addListener((changes) => { if (changes[BT.level.KEY]) drawLevel(); });
  drawAccount(await BT.accounts.load());
  // Fresh ratings are asked for only when the chess settings are looked at.
  const row = document.querySelector('[data-activity=chess]');
  const refresh = () => BT.accounts.refresh().then((account) => { if (account) drawAccount(account); });
  if (row.open) refresh();
  else row.addEventListener('toggle', refresh, { once: true });

  // Topics as buttons that are on or off.
  function chips(root, topics, isOn, toggle) {
    root.replaceChildren(...topics.map(({ id, name }) => el('button', {
      ariaPressed: String(isOn(id)),
      onclick: (e) => {
        const on = e.target.ariaPressed !== 'true';
        e.target.ariaPressed = String(on);
        toggle(id, on);
      }
    }, name)));
  }
  const change = (list, id, on) => (on ? [...list, id] : list.filter((other) => other !== id));

  // Video: what is ticked, and how many videos that makes.
  const { videos, checked } = await BT.videos.builtIn();
  const links = () => BT.videos.parseLinks($('videos').value).links.length;
  const picked = () => BT.pickVideo.chosen(settings.videoTopics, links() > 0);
  function drawVideos() {
    const own = links();
    chips($('videoTopics'), [...(own ? [{ id: 'mine', name: 'My links' }] : []), ...BT.topics], (id) => picked().includes(id), (id, on) => {
      settings.videoTopics = change(picked(), id, on);
      BT.settings.save({ videoTopics: settings.videoTopics });
      count();
    });
    count();
  }
  function count() {
    const topics = picked();
    const n = videos.filter((v) => topics.includes(v[1])).length + (topics.includes('mine') ? links() : 0);
    state('video', n ? `${n} videos` : 'Every topic');
    $('videoCount').textContent = n ? `${n} videos, last checked ${new Date(`${checked}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
      : 'Nothing picked, so every topic plays.';
  }
  drawVideos();
  $('videos').addEventListener('input', drawVideos);

  // Feed: topics to open in place of the user's own feed.
  const all = BT.topics.map((t) => t.id);
  chips($('feedTopics').firstElementChild, BT.topics, (id) => (settings.feedTopics || all).includes(id), (id, on) => {
    settings.feedTopics = change(settings.feedTopics || all, id, on);
    BT.settings.save({ feedTopics: settings.feedTopics });
  });
  $('feedOwn').value = settings.feedOwnTopics;
  $('feedOwn').onchange = () => BT.settings.save({ feedOwnTopics: $('feedOwn').value.slice(0, 500) });
  const mix = document.querySelector('[data-setting=feedMix]');
  const drawMix = () => { $('feedTopics').hidden = mix.value === 'never'; };
  mix.addEventListener('input', drawMix);
  drawMix();
})(globalThis.BrainTease);
