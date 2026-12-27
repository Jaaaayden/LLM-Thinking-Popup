// Turns a message on the page into plain lines for the question rule: one line
// per paragraph, "- " or "1. " before list items, "> " before quotes and code.
// Stops early: the rule only needs to know that a long reply is long.
// The text stays in this page. It is not stored or sent anywhere.
(function (BT) {
  const SKIP = 'button, svg, style, script, textarea, input, select, nav, footer, [hidden], [aria-hidden="true"], [role="status"], [role="toolbar"], ' +
    '.sr-only, .visually-hidden, .cdk-visually-hidden';
  const BLOCK = /^(?:P|DIV|LI|UL|OL|H[1-6]|TR|TABLE|SECTION|ARTICLE|LABEL|HR|DT|DD|FIELDSET|LEGEND)$/;

  function replyText(root, limit = 1500) {
    const lines = [];
    let line = '';
    let size = 0;
    const end = () => {
      const text = line.replace(/\s+/g, ' ').trim();
      if (text) { lines.push(text); size += text.length; }
      line = '';
    };
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (size + line.length > limit) return;
        if (child.nodeType === 3) { line += child.data; continue; }
        if (child.nodeType !== 1 || child.matches(SKIP)) continue;
        const { tagName } = child;
        if (tagName === 'BR') { end(); continue; }
        if (tagName === 'PRE' || tagName === 'BLOCKQUOTE') {
          end();
          line = `> ${child.textContent.slice(0, limit)}`;
          end();
          continue;
        }
        const block = BLOCK.test(tagName);
        if (block) end();
        if (tagName === 'LI') {
          const list = child.parentElement;
          const mark = list?.tagName === 'OL' ? `${[...list.children].indexOf(child) + 1}. ` : '- ';
          const before = lines.length;
          walk(child);
          end();
          if (lines.length > before) lines[before] = mark + lines[before];
          continue;
        }
        walk(child);
        if (block) end();
      }
    };
    walk(root);
    end();
    return lines.join('\n');
  }

  BT.replyText = replyText;
})(globalThis.BrainTease = globalThis.BrainTease || {});
