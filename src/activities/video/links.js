// Reads YouTube links, one per line: videos, shorts, live streams and playlists.
(function (BT) {
  const KEY = 'videoLinks';
  const DEFAULTS = ['jNQXAC9IVRw', '9bZkp7q19f0', 'dQw4w9WgXcQ'];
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

  function embedUrl({ video, list }) {
    const params = new URLSearchParams({ autoplay: 1, mute: 1, playsinline: 1, rel: 0 });
    if (list) params.set('list', list);
    return `https://www.youtube.com/embed/${video || 'videoseries'}?${params}`;
  }

  const loadText = async () => (await chrome.storage.local.get([KEY]))[KEY] || '';
  const saveText = (text) => chrome.storage.local.set({ [KEY]: text });

  BT.videos = { KEY, DEFAULTS: DEFAULTS.map((video) => ({ video })), parseLink, parseLinks, embedUrl, loadText, saveText };
})(globalThis.BrainTease = globalThis.BrainTease || {});
