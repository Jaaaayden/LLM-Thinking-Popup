// Which video comes next. No storage and no DOM.
// A video is { id, topic, channel, title, link }. The history is
//   { seen: [id, ...] oldest first, topics: [topic, ...] least recent first,
//     channels: the last two, dead: { [id]: day it did not play } }
(function (BT) {
  const LOW = 0.2; // a topic with a fifth left starts again with its oldest half
  const IN_A_ROW = 2; // from one channel
  const RETRY_DEAD = 30 * 864e5;

  const empty = () => ({ seen: [], topics: [], channels: [], dead: {} });

  // -> { video, history } or null when nothing is left to play
  function next(videos, history, now, random = Math.random) {
    const alive = videos.filter((v) => !(now - history.dead[v.id] < RETRY_DEAD));
    if (!alive.length) return null;
    const [a, b] = history.channels.slice(-IN_A_ROW);
    const others = alive.filter((v) => !(v.channel && a === b && v.channel === a));
    const playable = others.length ? others : alive;

    const turn = (topic) => history.topics.indexOf(topic);
    const topics = [...new Set(playable.map((v) => v.topic))];
    const oldest = Math.min(...topics.map(turn));
    const waiting = topics.filter((t) => turn(t) === oldest);
    const topic = waiting[Math.floor(random() * waiting.length)];

    // Runs low: forget the older half of what was seen in this topic.
    let { seen } = history;
    const inTopic = new Set(alive.filter((v) => v.topic === topic).map((v) => v.id));
    const old = seen.filter((id) => inTopic.has(id));
    if (inTopic.size - old.length <= Math.floor(inTopic.size * LOW)) {
      const forget = new Set(old.slice(0, Math.ceil(old.length / 2)));
      seen = seen.filter((id) => !forget.has(id));
    }
    const mine = playable.filter((v) => v.topic === topic);
    let fresh = mine.filter((v) => !seen.includes(v.id));
    // All that is unseen may be from the channel that has to wait.
    if (!fresh.length) fresh = [mine.reduce((x, y) => (seen.indexOf(y.id) < seen.indexOf(x.id) ? y : x))];
    // The user's own links go in the order they were written.
    const video = topic === 'mine' ? fresh[0] : fresh[Math.floor(random() * fresh.length)];
    return {
      video,
      history: {
        ...history,
        seen: [...seen.filter((id) => id !== video.id), video.id],
        topics: [...history.topics.filter((t) => t !== topic), topic],
        channels: [...history.channels, video.channel].slice(-IN_A_ROW)
      }
    };
  }

  // Removed, private or no longer embeddable: left out for a month.
  function dead(history, id, now) {
    const kept = Object.entries(history.dead).filter(([, at]) => now - at < RETRY_DEAD);
    return { ...history, dead: { ...Object.fromEntries(kept), [id]: now } };
  }

  // The topics to play. Nothing chosen yet means the user's own links if there
  // are any, as before, and otherwise everything.
  const chosen = (topics, hasOwn) => topics || (hasOwn ? ['mine'] : BT.topics.map((t) => t.id));

  BT.pickVideo = { empty, next, dead, chosen };
})(globalThis.BrainTease = globalThis.BrainTease || {});
