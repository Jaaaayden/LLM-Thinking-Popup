(function (BT) {
  // el('button', { class: 'primary', onclick }, 'Next')
  BT.el = function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key in node && key !== 'list') node[key] = value; else node.setAttribute(key === 'class' ? 'class' : key, value);
    }
    node.append(...children.filter((c) => c !== null && c !== undefined));
    return node;
  };

  BT.seconds = (ms) => {
    const s = Math.round(ms / 1000);
    return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
  };
})(globalThis.BrainTease = globalThis.BrainTease || {});
