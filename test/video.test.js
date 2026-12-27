const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./helpers/load');

const { pickVideo, topics, videos: links } = load('src/shared/topics.js', 'src/activities/video/links.js', 'src/activities/video/pick.js');
const { checked, videos } = JSON.parse(fs.readFileSync(path.join(load.ROOT, 'data/videos.json'), 'utf8'));
const all = videos.map(([id, topic, channel, , title]) => ({ id, topic, channel, title }));
const of = (...ids) => all.filter((v) => ids.includes(v.topic));

function play(list, times, history = pickVideo.empty(), now = 1e12) {
  const played = [];
  for (let i = 0; i < times; i++) {
    const next = pickVideo.next(list, history, now);
    if (!next) break;
    played.push(next.video);
    ({ history } = next);
  }
  return { played, history };
}

test('the built-in videos: known topics, three channels or more each, no double', () => {
  assert.match(checked, /^\d{4}-\d\d-\d\d$/);
  assert.strictEqual(new Set(all.map((v) => v.id)).size, all.length);
  for (const { id } of topics) {
    const own = of(id);
    assert.ok(own.length >= 15, `${id} has ${own.length}`);
    assert.ok(new Set(own.map((v) => v.channel)).size >= 3, id);
  }
  for (const [id, topic, , seconds] of videos) {
    assert.match(id, /^[\w-]{11}$/);
    assert.ok(topics.some((t) => t.id === topic), topic);
    assert.ok(seconds >= 45 && seconds <= 720, id);
  }
});

test('topics take turns', () => {
  const { played } = play(of('science', 'cooking', 'sport'), 30);
  for (let i = 0; i + 3 <= 30; i++) assert.strictEqual(new Set(played.slice(i, i + 3).map((v) => v.topic)).size, 3);
});

test('never more than two in a row from one channel', () => {
  for (const topic of topics) {
    const { played } = play(of(topic.id), 300);
    for (let i = 2; i < played.length; i++) {
      const three = played.slice(i - 2, i + 1).map((v) => v.channel);
      assert.ok(new Set(three).size > 1, `${three[0]} three times`);
    }
  }
});

test('no repeat until a topic runs low, and then the oldest first', () => {
  const list = of('maths');
  const { played } = play(list, 400);
  const enough = Math.floor(list.length * 0.8);
  assert.strictEqual(new Set(played.slice(0, enough).map((v) => v.id)).size, enough);
  const gaps = played.map((v, i) => played.slice(0, i).findLastIndex((u) => u.id === v.id)).map((j, i) => (j < 0 ? Infinity : i - j));
  assert.ok(Math.min(...gaps) >= Math.floor(list.length / 4), `again after ${Math.min(...gaps)}`);
});

test('a dead video is not played again for a month', () => {
  const list = of('art');
  const gone = list[3].id;
  const history = pickVideo.dead(pickVideo.empty(), gone, 1e12);
  assert.ok(play(list, 200, history).played.every((v) => v.id !== gone));
  assert.ok(play(list, 200, history, 1e12 + 31 * 864e5).played.some((v) => v.id === gone));
  const none = list.reduce((h, v) => pickVideo.dead(h, v.id, 1e12), pickVideo.empty());
  assert.strictEqual(pickVideo.next(list, none, 1e12), null);
});

test('own links play in order, and alone until topics are picked', () => {
  const mine = ['a', 'b', 'c'].map((id) => ({ id, topic: 'mine', channel: null }));
  assert.deepStrictEqual(play(mine, 3).played.map((v) => v.id), ['a', 'b', 'c']);
  assert.strictEqual(play([mine[0]], 3).played.length, 3); // one link, over and over
  assert.deepStrictEqual(pickVideo.chosen(null, true), ['mine']);
  assert.strictEqual(pickVideo.chosen(null, false).length, topics.length);
  assert.deepStrictEqual(pickVideo.chosen(['art'], true), ['art']);
});

test('the player is asked for messages', () => {
  assert.match(links.embedUrl({ video: 'aaaaaaaaaaa' }), /[?&]enablejsapi=1/);
});
