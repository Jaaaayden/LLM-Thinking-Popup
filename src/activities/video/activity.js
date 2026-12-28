(function (BT) {
  const KEY = 'videoHistory'; // see pick.js
  // The video being watched: { entry, at: { time, duration, video, muted } }. One
  // for all chats and tabs, so it goes on wherever Video is opened next.
  const NOW_KEY = 'videoNow';
  const TRIES = 4; // in a row that would not play, before saying so
  const LIST_MS = 6000; // a playlist goes on by itself, unless it was the last one
  const EVERY_MS = 2000; // how often the place is written down
  const BACK = 2; // seconds to go back, to find the thread again
  const ENDING = 8; // seconds before the end that count as seen

  async function mount(root, ctx) {
    const all = await BT.videos.loadAll();
    const topics = BT.pickVideo.chosen(ctx.settings.videoTopics, all.some((v) => v.topic === 'mine'));
    let videos = all.filter((v) => topics.includes(v.topic));
    if (!videos.length) videos = all; // only own links picked, and none left
    let video = null;
    let at = null;
    let writtenAt = 0;
    let failures = 0;
    let gone = false;
    let timer = null;
    let sound = false; // turn it on again once it plays

    const title = BT.el('div', { class: 'topic' });
    const about = BT.el('div', { class: 'soft topic', role: 'status' });
    const hole = BT.el('div', { class: 'video-hole' });
    root.append(BT.el('div', { class: 'video' }, BT.el('div', { class: 'video-space' }, hole),
      BT.el('div', { class: 'row spread' }, BT.el('div', { class: 'video-text' }, title, about),
        BT.el('button', { onclick: () => play() }, 'Next video'))));
    // The player is a frame of the chat page that lies over this hole.
    const place = () => { if (hole.isConnected) ctx.hole(hole.getBoundingClientRect()); };
    const watch = new ResizeObserver(place);
    watch.observe(hole);
    watch.observe(root);

    const get = async (key) => (await chrome.storage.local.get([key]))[key];
    const read = async () => ({ ...BT.pickVideo.empty(), ...await get(KEY) });
    const write = (history) => chrome.storage.local.set({ [KEY]: history });
    const keep = () => {
      writtenAt = Date.now();
      try { chrome.storage.local.set({ [NOW_KEY]: video && { entry: video, at } }).catch(() => {}); } catch { /* updated */ }
    };

    function show(entry, from = 0) {
      video = entry;
      const topic = BT.topics.find((t) => t.id === video.topic)?.name;
      title.textContent = title.title = video.title;
      const where = [video.channel || (video.link.list ? 'Playlist' : 'Video'), topic || video.part].join(' · ');
      about.textContent = from ? `${where} · from ${clockTime(from)}` : where;
      place();
      ctx.stage(BT.videos.embedUrl(video.link, from));
      ctx.started();
    }
    const clockTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

    // Goes on where it stopped, if that video is still one to play.
    async function resume() {
      const now = await get(NOW_KEY);
      const { time = 0, duration = 0, video: id, muted } = now?.at || {};
      if (gone || !now?.entry || !videos.some((v) => v.id === now.entry.id)) return false;
      if (duration && time > duration - ENDING && !now.entry.link.list) return false;
      sound = muted === false;
      at = now.at;
      // In a playlist, start at the video it had got to.
      const link = now.entry.link.list && id ? { ...now.entry.link, video: id } : now.entry.link;
      show({ ...now.entry, link }, Math.max(0, time - BACK));
      return true;
    }

    // One change of video at a time: Next may be pressed while another loads.
    let queue = Promise.resolve();
    function play() {
      clearTimeout(timer);
      queue = queue.catch(() => {}).then(async () => {
        const next = BT.pickVideo.next(videos, await read(), Date.now());
        if (gone) return;
        if (!next) return stop();
        await write(next.history);
        if (gone) return;
        sound = at?.muted === false;
        at = null;
        show(next.video);
        keep();
      });
      return queue;
    }

    function stop() {
      video = at = null;
      keep();
      title.textContent = 'No video would play here.';
      about.textContent = 'Check the connection, then press Next video.';
      ctx.stage(null);
      failures = 0;
      ctx.finished();
    }

    function onPlayer(state) {
      if (!video) return;
      if (state === 'playing') {
        failures = 0;
        clearTimeout(timer);
        if (sound) { sound = false; ctx.unmute(); }
        if (!ctx.answerReady) ctx.started(); // also the next one of a playlist
      }
      if (state === 'paused' && at) keep();
      if (state === 'ended') {
        at = null;
        chrome.storage.local.remove([NOW_KEY]);
        ctx.finished();
        if (ctx.answerReady) return;
        if (video.link.list) timer = setTimeout(play, LIST_MS); else play();
      }
      if (state === 'dead' || state === 'failed') skip(state === 'dead' ? video.id : null);
    }
    function onPlayerAt(now) {
      if (!video) return;
      at = now;
      if (Date.now() - writtenAt > EVERY_MS) keep();
    }

    async function skip(id) {
      video = null;
      if (id) queue = queue.then(async () => write(BT.pickVideo.dead(await read(), id, Date.now())));
      if (++failures >= TRIES) stop(); else play();
    }

    if (!await resume()) await play();
    BT.stats.update((s) => BT.stats.touchDay(s, new Date()));
    return {
      onPlayer,
      onPlayerAt,
      unmount() {
        gone = true;
        if (video && at) keep();
        watch.disconnect();
        clearTimeout(timer);
        ctx.stage(null);
      }
    };
  }

  BT.activities.push({ id: 'video', label: 'Video', unit: 'video', mount });
})(globalThis.BrainTease);
