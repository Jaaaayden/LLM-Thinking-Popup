// Which address the feed window opens: the user's own feed, or now and then a
// topic from outside it.
(function (BT) {
  const FEEDS = {
    youtube: 'https://www.youtube.com/shorts',
    instagram: 'https://www.instagram.com/reels/'
  };
  const SOMETIMES = 1 / 3;

  // 'street photography, jazz' -> topics that each hold one phrase
  function ownTopics(text) {
    const phrases = [...new Set((text || '').split(/[,\n]/).map((p) => p.trim().replace(/^#/, '').replace(/\s+/g, ' ').slice(0, 60)).filter(Boolean))];
    return phrases.filter((p) => /[\p{L}\p{N}]/u.test(p)).map((p) => ({ id: `own:${p.toLowerCase()}`, name: p, tags: [p] }));
  }

  // YouTube: the Shorts of a hashtag, or a search for more than one word.
  // Instagram: the page of a hashtag, which cannot hold spaces or signs.
  function topicUrl(site, tag) {
    const hashtag = encodeURIComponent(tag.replace(/[^\p{L}\p{M}\p{N}_]/gu, '').toLowerCase());
    if (site === 'instagram') return `https://www.instagram.com/explore/tags/${hashtag}/`;
    return /[^\p{L}\p{M}\p{N}_]/u.test(tag)
      ? `https://www.youtube.com/results?search_query=${encodeURIComponent(tag)}`
      : `https://www.youtube.com/hashtag/${hashtag}/shorts`;
  }

  // recent: tags opened before, latest last.
  // -> { topic, tag } to open instead of the user's own feed, or null for that
  function pickTopic({ mix, topics, own, recent = [] }, random = Math.random) {
    if (mix !== 'always' && !(mix === 'sometimes' && random() < SOMETIMES)) return null;
    // Only ticked topics: every other one is avoided.
    const list = [...BT.topics.filter((t) => !topics || topics.includes(t.id)), ...ownTopics(own)];
    if (!list.length) return null;
    const age = (tag) => recent.lastIndexOf(tag);
    const least = (items, ageOf) => {
      const oldest = Math.min(...items.map(ageOf));
      const same = items.filter((item) => ageOf(item) === oldest);
      return same[Math.floor(random() * same.length)];
    };
    const topic = least(list, (t) => Math.max(...t.tags.map(age)));
    return { topic: topic.id, tag: least(topic.tags, age) };
  }

  BT.feed = { FEEDS, ownTopics, topicUrl, pickTopic };
})(globalThis.BrainTease = globalThis.BrainTease || {});
