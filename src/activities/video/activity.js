(function (BT) {
  const KEY = 'videoHistory'; // see pick.js
  const TRIES = 4; // in a row that would not play, before saying so
  const LIST_MS = 6000; // a playlist goes on by itself, unless it was the last one

  async function mount(root, ctx) {
    const all = await BT.videos.loadAll();
    const topics = BT.pickVideo.chosen(ctx.settings.videoTopics, all.some((v) => v.topic === 'mine'));
    let videos = all.filter((v) => topics.includes(v.topic));
    if (!videos.length) videos = all; // only own links picked, and none left
    let video = null;
    let failures = 0;
    let gone = false;
    let timer = null;

    const title = BT.el('div', { class: 'topic' });
    const about = BT.el('div', { class: 'soft topic', role: 'status' });
    root.append(BT.el('div', { class: 'row spread' },
      BT.el('div', { class: 'video-text' }, title, about), BT.el('button', { onclick: () => play() }, 'Next video')));

    const read = async () => ({ ...BT.pickVideo.empty(), ...(await chrome.storage.local.get([KEY]))[KEY] });
    const write = (history) => chrome.storage.local.set({ [KEY]: history });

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
        ({ video } = next);
        const topic = BT.topics.find((t) => t.id === video.topic)?.name;
        title.textContent = title.title = video.title || 'From your links';
        about.textContent = [video.channel, topic].filter(Boolean).join(' · ') || (video.link.list ? 'Playlist' : 'Video');
        ctx.stage(BT.videos.embedUrl(video.link));
        ctx.started();
      });
      return queue;
    }

    function stop() {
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
        if (!ctx.answerReady) ctx.started(); // also the next one of a playlist
      }
      if (state === 'ended') {
        ctx.finished();
        if (ctx.answerReady) return;
        if (video.link.list) timer = setTimeout(play, LIST_MS); else play();
      }
      if (state === 'dead' || state === 'failed') skip(state === 'dead' ? video.id : null);
    }

    async function skip(id) {
      video = null;
      if (id) queue = queue.then(async () => write(BT.pickVideo.dead(await read(), id, Date.now())));
      if (++failures >= TRIES) stop(); else play();
    }

    await play();
    BT.stats.update((s) => BT.stats.touchDay(s, new Date()));
    return {
      onPlayer,
      unmount() {
        gone = true;
        clearTimeout(timer);
        ctx.stage(null);
      }
    };
  }

  BT.activities.push({ id: 'video', label: 'Video', unit: 'video', mount });
})(globalThis.BrainTease);
