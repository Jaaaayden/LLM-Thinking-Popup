(function (BT) {
  async function mount(root, ctx, saved) {
    const own = BT.videos.parseLinks(await BT.videos.loadText()).links;
    const links = own.length ? own : BT.videos.DEFAULTS;
    let at = ((saved?.at ?? Math.floor(Math.random() * links.length)) + (saved ? 1 : 0)) % links.length;

    const count = BT.el('span', { class: 'soft' });
    root.append(BT.el('div', { class: 'row spread' }, count, BT.el('button', {
      onclick() { at = (at + 1) % links.length; play(); }
    }, links.length > 1 ? 'Next video' : 'Play again')));

    function play() {
      ctx.stage(BT.videos.embedUrl(links[at]));
      count.textContent = `${at + 1} of ${links.length}${own.length ? '' : ' · add your own in settings'}`;
      ctx.save({ at });
      ctx.started();
    }
    play();
    BT.stats.update((s) => BT.stats.touchDay(s, new Date()));
    return {
      onPlayer(state) {
        if (state === 'playing' && !ctx.answerReady) ctx.started();
        if (state !== 'ended') return;
        ctx.finished();
        // A playlist goes on by itself.
        if (ctx.answerReady || links[at].list) return;
        at = (at + 1) % links.length;
        play();
      },
      unmount: () => ctx.stage(null)
    };
  }

  BT.activities.push({ id: 'video', label: 'Video', unit: 'video', mount });
})(globalThis.BrainTease);
