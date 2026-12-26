(function (BT) {
  const VIDEOS = ['jNQXAC9IVRw', '9bZkp7q19f0', 'dQw4w9WgXcQ'];
  const embed = (id) => `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&playsinline=1`;

  function mount(root, ctx) {
    let at = Math.floor(Math.random() * VIDEOS.length);
    const play = () => ctx.stage(embed(VIDEOS[at]));
    root.append(BT.el('div', { class: 'row' }, BT.el('button', {
      onclick() { at = (at + 1) % VIDEOS.length; play(); }
    }, 'Next video')));
    play();
    BT.stats.update((s) => BT.stats.touchDay(s, new Date()));
    return { unmount: () => ctx.stage(null) };
  }

  BT.activities.push({ id: 'video', label: 'Video', mount });
})(globalThis.BrainTease);
