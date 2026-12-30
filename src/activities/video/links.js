// Reads YouTube links, one per line: videos, shorts, live streams and playlists.
(function (BT) {
  const KEY = 'videoLinks';
  const ID = /^[\w-]{11}$/;

  // -> { video?, list? } or null
  function parseLink(line) {
    let url;
    try { url = new URL(/^https?:/i.test(line) ? line : `https://${line}`); } catch { return null; }
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    if (!['youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(host)) return null;
    const parts = url.pathname.split('/').filter(Boolean);
    const video = host === 'youtu.be' ? parts[0]
      : ['shorts', 'embed', 'live', 'v'].includes(parts[0]) ? parts[1] : url.searchParams.get('v');
    const list = url.searchParams.get('list');
    const found = {};
    if (ID.test(video || '')) found.video = video;
    // Watch Later and Liked videos are private: YouTube never embeds them.
    if (list && /^[\w-]{12,}$/.test(list)) found.list = list;
    return found.video || found.list ? found : null;
  }

  function parseLinks(text) {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    const links = lines.map(parseLink);
    return { links: links.filter(Boolean), bad: lines.filter((_, i) => !links[i]) };
  }

  // from: seconds to start at
  function embedUrl({ video, list }, from = 0) {
    const params = new URLSearchParams({ autoplay: 1, mute: 1, playsinline: 1, rel: 0, enablejsapi: 1 });
    if (list) params.set('list', list);
    if (from > 0) params.set('start', Math.floor(from));
    return `https://www.youtube.com/embed/${video || 'videoseries'}?${params}`;
  }

  const loadText = async () => (await chrome.storage.local.get([KEY]))[KEY] || '';
  const saveText = (text) => chrome.storage.local.set({ [KEY]: text });

  // Every video there is: data/videos.json, made and checked by
  // tools/build-videos.mjs, and the user's own links as the topic 'mine'.
  const builtIn = async () => (await fetch(chrome.runtime.getURL('data/videos.json'))).json();
  async function loadAll() {
    const own = parseLinks(await loadText()).links;
    const { videos } = await builtIn();
    return [
      ...own.map((link, i) => ({
        id: link.list || link.video, topic: 'mine', channel: null, title: 'From your links', part: `${i + 1} of ${own.length}`, link
      })),
      ...videos.map(([id, topic, channel, , title]) => ({ id, topic, channel, title, link: { video: id } }))
    ];
  }

  BT.videos = { KEY, parseLink, parseLinks, embedUrl, loadText, saveText, builtIn, loadAll };
})(globalThis.BrainTease = globalThis.BrainTease || {});
