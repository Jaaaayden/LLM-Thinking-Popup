// Runs in the chat page. When the owner presses "Make cards", it reads the
// selected text, or else the last answer, as the blocks that guess.js takes.
(function (BT) {
  // The element around one whole answer, best first. The first of each list was
  // seen on the live site on 2026-12-27, except for Perplexity. Making cards
  // from them has only been tried on mock pages. The `reply` list of the site's
  // adapter comes first. If none matches, the owner can still select the text.
  const ANSWERS = {
    claude: ['[data-testid="assistant-message"]', '[data-is-streaming]'],
    chatgpt: ['[data-chatgpt-assistant-response]', '[data-message-author-role="assistant"]'],
    gemini: ['message-content', 'model-response'],
    grok: ['[data-response-markdown]', '[data-testid="assistant-message"]'],
    perplexity: ['[id^="markdown-content"]'] // unverified
  };
  // Lines that are for screen readers or stand in for an answer.
  const NOT_TEXT = /^(Claude responded:.*|Grok Thinking)$/i;
  const MAX = 300000; // characters
  const BLOCK = 'address,article,aside,blockquote,dd,details,div,dl,dt,figure,footer,h1,h2,h3,h4,h5,h6,header,hr,li,main,nav,ol,p,pre,section,table,tr,ul';
  const SKIP = 'script,style,svg,button,input,textarea,select,noscript,template,iframe,video,audio,[aria-hidden="true"],[hidden],.sr-only,#braintease-card';

  // The text of a node that holds no blocks, with **bold**, `code` and maths.
  function inline(node) {
    if (node.nodeType === 3) return node.data.replace(/\s+/g, ' ');
    if (node.nodeType !== 1 && node.nodeType !== 11) return '';
    if (node.nodeType === 1) {
      const maths = node.matches('.katex, .katex-display, mjx-container, math') &&
        node.querySelector('annotation[encoding="application/x-tex"]')?.textContent.trim();
      if (maths) return node.matches('.katex-display, [display="block"], [display="true"]') ? `\\[${maths}\\]` : `\\(${maths}\\)`;
      if (node.matches(SKIP)) return '';
      if (node.matches('br')) return '\n';
      if (node.matches('img')) return ' [image] ';
      if (node.matches('sup, sub') && !/^\s*[\d+\-n]+\s*$/.test(node.textContent)) return ''; // a citation mark, or nothing to read
    }
    const text = [...node.childNodes].map(inline).join('');
    if (node.nodeType !== 1 || !text.trim()) return text;
    const wrap = (mark) => text.replace(/^(\s*)([\s\S]*?)(\s*)$/, `$1${mark}$2${mark}$3`);
    if (node.matches('b, strong') && !/[*\n]/.test(text)) return wrap('**');
    if (node.matches('code') && !/[`\n]/.test(text)) return wrap('`');
    if (node.matches('sup')) return `^${text.trim()}`;
    if (node.matches('sub')) return `_${text.trim()}`;
    return text;
  }
  const clean = (text) => text.split('\n').map((line) => line.replace(/ +/g, ' ').trim()).filter((line) => !NOT_TEXT.test(line)).join('\n').replace(/\n{2,}/g, '\n').trim();

  function toBlocks(root) {
    const blocks = [];
    let size = 0;
    const push = (block) => {
      size += (block.text || block.rows.flat().join('')).length;
      if (size <= MAX) blocks.push(block);
    };
    const paragraph = (nodes, make) => {
      const text = clean(nodes.map(inline).join(''));
      if (text) push(make(text));
    };
    // Children in order; runs of plain text between blocks become one block.
    function walk(node, depth, make) {
      let run = [];
      let first = true;
      const flush = () => {
        const before = blocks.length;
        paragraph(run, first ? make : (text) => ({ t: 'p', text }));
        if (blocks.length > before) first = false;
        run = [];
      };
      for (const child of node.childNodes) {
        const isBlock = child.nodeType === 1 && !child.matches('.katex, .katex-display, mjx-container, math') && (child.matches(BLOCK) || child.querySelector(BLOCK));
        if (!isBlock) { run.push(child); continue; }
        if (child.matches(SKIP)) continue;
        flush();
        const before = blocks.length;
        const p = (text) => ({ t: 'p', text });
        const tag = child.localName;
        if (/^h[1-6]$/.test(tag)) paragraph([child], (text) => ({ t: 'h', level: Number(tag[1]), text }));
        else if (tag === 'pre') { const text = (child.querySelector('code') || child).textContent.trimEnd(); if (text.trim()) push({ t: 'pre', text }); }
        else if (tag === 'table') table(child);
        else if (tag === 'ul' || tag === 'ol') walk(child, depth + 1, p);
        else if (tag === 'li') walk(child, depth, (text) => ({ t: 'li', depth: Math.max(0, depth), text }));
        else if (tag === 'dt' || tag === 'dd') walk(child, depth, (text) => ({ t: tag, text }));
        else walk(child, depth, first ? make : p); // the first <p> of a list item is its text
        if (blocks.length > before) first = false;
      }
      flush();
    }
    function table(node) {
      const rows = [...node.querySelectorAll('tr')].map((tr) => [...tr.children].map((cell) => clean(inline(cell)).replace(/\n/g, ' ')));
      if (rows.length) push({ t: 'table', head: !!node.querySelector('tr')?.querySelector('th'), rows });
    }
    // A selection inside a table comes as bare rows.
    if (!root.querySelector('table') && root.querySelector('tr')) table(root);
    else walk(root, -1, (text) => ({ t: 'p', text }));
    return blocks;
  }

  function lastAnswer(adapter, doc) {
    for (const entry of [...(adapter.reply || []), ...(ANSWERS[adapter.id] || [])]) {
      let found = [];
      const selector = entry.selector || entry;
      // Sites keep hidden copies of other chats in the page.
      try { found = [...doc.querySelectorAll(selector)].filter((e) => !e.checkVisibility || e.checkVisibility()); } catch { continue; }
      // From the last one up: a new answer starts out empty.
      for (const element of found.reverse()) {
        const blocks = toBlocks(element);
        if (blocks.length) return blocks;
      }
    }
    return [];
  }

  function read(adapter, doc) {
    const selection = doc.getSelection();
    const picked = selection?.rangeCount && !selection.isCollapsed && selection.toString().trim();
    const blocks = picked ? toBlocks(selection.getRangeAt(0).cloneContents()) : [];
    const from = blocks.length ? 'selection' : 'answer';
    return {
      from,
      site: adapter.name,
      name: doc.title.replace(/\s*[-|–\\/]\s*(Claude|ChatGPT|Gemini|Google Gemini|Grok|Perplexity)\s*$/i, '').trim().slice(0, 80),
      writing: from === 'answer' && BT.isBusy(adapter, doc),
      blocks: blocks.length ? blocks : lastAnswer(adapter, doc)
    };
  }

  BT.pageAnswer = { toBlocks, lastAnswer, read };

  const adapter = globalThis.chrome?.runtime?.id && BT.adapterFor(location.hostname);
  if (adapter) {
    chrome.runtime.onMessage.addListener((message, _sender, reply) => {
      if (message.type === 'read-answer') reply(read(adapter, document));
    });
  }
})(globalThis.BrainTease = globalThis.BrainTease || {});
