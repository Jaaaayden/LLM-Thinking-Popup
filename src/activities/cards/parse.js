// Turns notes into cards: { key, topic, front, back }.
//   question :: answer            one card
//   - **Term**: meaning           one card
//   ## Heading, then text         one card, unless the text holds cards itself
(function (BT) {
  const BULLET = String.raw`^\s*(?:[-*+]\s+|\d+[.)]\s+)?`;
  // Spaces around :: keep std::vector and similar out.
  const PAIR = new RegExp(String.raw`${BULLET}(\S.*?)\s+::\s+(\S.*)$`);
  const TERM = new RegExp(String.raw`${BULLET}\*\*([^*]+?)(?::\*\*|\*\*\s*(?::|—|–|-)(?=\s))\s*(\S.*)$`);

  function parseNotes(text) {
    const cards = [];
    const keys = new Set();
    let path = []; // headings from the top level down
    let body = [];
    let hasPairs = false;
    let fence = false;

    const add = (topic, front, back) => {
      const key = [topic, front].filter(Boolean).join(' › ').toLowerCase();
      if (keys.has(key)) return;
      keys.add(key);
      cards.push({ key, topic, front, back });
    };
    const topicOf = (headings) => headings.filter(Boolean).map((h) => h.title).join(' › ');
    const flush = () => {
      const back = body.join('\n').trim();
      if (path.length && back && !hasPairs) add(topicOf(path.slice(0, -1)), path.at(-1).title, back);
      body = [];
      hasPairs = false;
    };

    const lines = text.replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---(?:\n|$)/, '').split('\n');
    for (const line of lines) {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      const heading = !fence && line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
      if (heading) {
        flush();
        const level = heading[1].length;
        path = [...path.filter((h) => h.level < level), { level, title: heading[2].replace(/\*\*/g, '') }];
        continue;
      }
      const pair = !fence && (line.match(PAIR) || line.match(TERM));
      if (pair) {
        hasPairs = true;
        add(topicOf(path), pair[1].trim(), pair[2].trim());
      } else {
        body.push(line);
      }
    }
    flush();
    return cards;
  }

  BT.parseNotes = parseNotes;
})(globalThis.BrainTease = globalThis.BrainTease || {});
