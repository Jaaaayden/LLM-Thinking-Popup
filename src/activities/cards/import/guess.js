// Finds flashcards in a chat answer, by its layout alone. No model is asked.
// An answer is a list of blocks, from the page (page-answer.js) or from pasted
// Markdown (markdownBlocks):
//   { t: 'h', level, text }   { t: 'p', text }   { t: 'li', depth, text }
//   { t: 'dt' | 'dd', text }  { t: 'pre', text }  { t: 'table', head, rows: [[text]] }
// A draft that is only a guess has ok: false and says why.
(function (BT) {
  const TERM = /^\*\*([^*]{1,120}?)(?::\*\*|\*\*\s*(?::|—|–|-|=)(?=\s|$))\s*([\s\S]*)$/;
  const PLAIN = /^([^:*?.!]{2,60}?)(?::\s+|\s+[—–]\s+)(\S[\s\S]*)$/;
  const BOLD_ONLY = /^\*\*([^*]{2,160})\*\*[:.]?$/;
  const BOLD_START = /^\*\*([^*]{2,80})\*\*\s+(\S[\s\S]*)$/;
  const PAIR = /^(\S.*?)\s+::\s+(\S.*)$/;
  const QUESTION = /^(?:\*\*)?\s*(?:Q|Question)\s*\d{0,3}\s*[:.)](?:\*\*)?\s*(\S[\s\S]*)$/i;
  const ANSWER = /^(?:\*\*)?\s*(?:A|Answer)\s*\d{0,3}\s*[:.)](?:\*\*)?\s*(\S[\s\S]*)$/i;
  // Words before a colon that introduce something instead of naming it.
  const NOT_TERMS = /^(note|notes|tip|tips|example|examples|for example|e\.g|warning|important|remember|summary|in short|in summary|key takeaways?|here (is|are)|here's|source|sources|step \d+|this|these|then|also|so|answer|output|input|result|update)\b/i;
  const NOT_TOPICS = /^(introduction|intro|overview|summary|conclusion|examples?|notes?|tips?|next steps|references|sources|key takeaways?|final thoughts|tl;?dr|step \d+.*|in short|the short version|quick answer|short answer)\W*$/i;
  const SHORT = 420;

  const unbold = (text) => text.replace(/\*\*/g, '').trim();
  const unnumber = (text) => unbold(text).replace(/^\s*(\d{1,3}[.)]|[a-z][.)])\s+/i, '').trim();

  function fromBlocks(blocks) {
    const drafts = [];
    let headings = [];
    let used = -1; // blocks up to here are already part of a card
    const topic = (upTo = headings.length) => headings.slice(0, upTo).map((h) => h.text).join(' › ');
    const add = (front, back, ok = true, why = '', at = topic()) => {
      front = unnumber(front);
      back = back.trim();
      if (front && back) drafts.push({ front, back, topic: at === front ? '' : at, ok, why });
    };

    // One line per bullet, as it would be read out.
    const textOf = (block, base) => (block.t === 'li' ? `${'  '.repeat((block.depth || 0) - base)}• ${block.text}`
      : block.t === 'table' ? block.rows.map((r) => r.join(' · ')).join('\n') : block.text);
    // The blocks after i until something that starts a new thought.
    function body(i, stop) {
      let j = i + 1;
      while (j < blocks.length && blocks[j].t !== 'h' && !stop(blocks[j])) j++;
      const inside = blocks.slice(i + 1, j);
      const base = Math.min(...inside.filter((b) => b.t === 'li').map((b) => b.depth || 0));
      return { text: inside.map((b) => textOf(b, base)).join('\n').trim(), last: j - 1 };
    }
    const starts = (block) => ['p', 'li'].includes(block.t) && (BOLD_ONLY.test(block.text) || TERM.test(block.text) || QUESTION.test(block.text));
    const deeper = (depth) => (block) => !(block.t === 'li' && (block.depth || 0) > depth);

    // "term: explanation" is trusted when its neighbours look the same.
    const plain = (text) => {
      const m = text.match(PLAIN);
      return m && !NOT_TERMS.test(m[1].trim()) && !/^\/\//.test(m[2]) && m[1].trim().split(/\s+/).length <= 7 ? m : null;
    };
    const listLike = blocks.map((b, i) => (b.t === 'li' && plain(b.text)
      ? [blocks[i - 1], blocks[i + 1]].some((n) => n?.t === 'li' && plain(n.text)) : false));

    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      if (i <= used) continue;

      if (block.t === 'h') {
        headings = headings.filter((h) => h.level < block.level);
        const text = unnumber(block.text);
        const { text: rest, last } = body(i, () => false);
        const before = topic();
        headings.push({ level: block.level, text });
        const cardsInside = blocks.slice(i + 1, last + 1).some((b, n) => starts(b) || b.t === 'table' || b.t === 'dt' ||
          listLike[i + 1 + n] || /^\S.* :: \S/m.test(b.text || ''));
        if (cardsInside || !rest) continue;
        const generic = NOT_TOPICS.test(text);
        const long = rest.length > SHORT;
        add(text, rest, !generic && !long, generic ? 'general heading' : long ? 'long answer' : '', before);
        used = last;
        continue;
      }

      if (block.t === 'table') {
        const head = block.rows[0] || [];
        const rows = block.head ? block.rows.slice(1) : block.rows; // head: the first row is titles
        for (const row of rows) {
          const cells = row.map((c) => c.trim());
          if (head.length === 2) add(cells[0] || '', cells[1] || '');
          else if (head.length > 2) {
            add(cells[0] || '', cells.slice(1).map((c, n) => c && (block.head ? `${unbold(head[n + 1] || '')}: ${c}` : c)).filter(Boolean).join('\n'), false, `${head.length} columns`);
          }
        }
        continue;
      }

      if (block.t === 'dt') {
        const { text, last } = body(i, (b) => b.t !== 'dd');
        add(block.text, text);
        used = last;
        continue;
      }

      // Lines of "question :: answer", also inside a code block.
      const pairs = (block.text || '').split('\n').map((line) => line.replace(/^\s*(?:[-*+•]|\d{1,3}[.)])\s+/, '').match(PAIR));
      if (pairs.some(Boolean)) {
        for (const pair of pairs) if (pair) add(pair[1], pair[2]);
        continue;
      }
      if (block.t !== 'p' && block.t !== 'li') continue;
      const depth = block.depth || 0;

      const asked = block.text.match(QUESTION);
      if (asked) {
        // The answer is on the next line, or in the next block.
        const lines = asked[1].split('\n');
        const inside = lines.findIndex((line, n) => n && ANSWER.test(line));
        if (inside > 0) {
          add(lines.slice(0, inside).join('\n'), lines.slice(inside).join('\n').replace(ANSWER, '$1'));
          continue;
        }
        if (blocks[i + 1] && ANSWER.test(blocks[i + 1].text || '')) {
          const { text, last } = body(i + 1, starts);
          add(asked[1], [blocks[i + 1].text.replace(ANSWER, '$1'), text].filter(Boolean).join('\n'));
          used = last;
          continue;
        }
      }

      const term = block.text.match(TERM);
      if (term) {
        const { text, last } = body(i, block.t === 'li' ? deeper(depth) : term[2] ? () => true : starts);
        const back = [term[2], text].filter(Boolean).join('\n');
        const vague = NOT_TERMS.test(term[1].trim());
        add(term[1], back, !vague && back.length <= SHORT * 2, vague ? 'may not be a term' : back.length > SHORT * 2 ? 'long answer' : '');
        used = last;
        continue;
      }

      const only = block.text.match(BOLD_ONLY);
      if (only) {
        const { text, last } = body(i, block.t === 'li' ? deeper(depth) : starts);
        const isQuestion = /\?$/.test(only[1]);
        const ok = text.length <= SHORT && !NOT_TOPICS.test(only[1]);
        add(only[1], text, ok || isQuestion, ok || isQuestion ? '' : 'long answer');
        if (text) used = last;
        continue;
      }

      // Several "term: explanation" lines in one paragraph.
      const lines = block.text.split('\n');
      if (lines.length > 1 && lines.filter((l) => TERM.test(l) || plain(l)).length >= Math.max(2, lines.length * 0.6)) {
        for (const line of lines) { const m = line.match(TERM) || plain(line); if (m) add(m[1], m[2]); }
        continue;
      }

      if (/\?$/.test(unbold(block.text)) && block.text.length <= 200 && block.t === 'p') {
        const { text, last } = body(i, (b) => starts(b) || (b.t === 'p' && /\?$/.test(unbold(b.text))));
        if (text && text.length <= SHORT) { add(block.text, text, false, 'may not be a question'); used = last; continue; }
      }

      const said = plain(block.text);
      if (said) {
        const { text, last } = body(i, block.t === 'li' ? deeper(depth) : () => true);
        add(said[1], [said[2], text].filter(Boolean).join('\n'), listLike[i], listLike[i] ? '' : 'one line with a colon');
        used = Math.max(used, last);
        continue;
      }

      const bold = block.text.match(BOLD_START);
      if (bold) add(bold[1], unbold(block.text), false, 'bold word, no clear definition');
    }
    return drafts;
  }

  function markdownBlocks(text) {
    const blocks = [];
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    const cells = (line) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replaceAll('\\|', '|'));
    let open = null; // the paragraph or list item that the next line continues
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const fence = line.match(/^\s*(```|~~~)/);
      if (fence) {
        const inside = [];
        while (++i < lines.length && !lines[i].trim().startsWith(fence[1])) inside.push(lines[i]);
        blocks.push({ t: 'pre', text: inside.join('\n') });
        open = null;
        continue;
      }
      if (!line.trim() || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { open = null; continue; }
      const heading = line.match(/^\s{0,3}(#{1,6})\s+(\S.*)$/);
      if (heading) { blocks.push({ t: 'h', level: heading[1].length, text: heading[2].replace(/\s+#+\s*$/, '') }); open = null; continue; }
      if (line.includes('|') && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1] || '')) {
        const rows = [cells(line)];
        for (i += 2; i < lines.length && lines[i].includes('|'); i++) rows.push(cells(lines[i]));
        i--;
        blocks.push({ t: 'table', head: true, rows });
        open = null;
        continue;
      }
      const item = line.match(/^(\s*)(?:[-*+•]|\d{1,3}[.)])\s+(\S.*)$/);
      if (item) {
        open = { t: 'li', depth: Math.min(8, Math.floor(item[1].replace(/\t/g, '    ').length / 2)), text: item[2] };
        blocks.push(open);
      } else if (open) open.text += `\n${line.trim()}`;
      else { open = { t: 'p', text: line.trim() }; blocks.push(open); }
    }
    return blocks;
  }

  BT.cardGuess = { fromBlocks, markdownBlocks };
})(globalThis.BrainTease = globalThis.BrainTease || {});
