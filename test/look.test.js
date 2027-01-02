// The colours: the same wherever they are written down, and readable in both themes.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

// -> { light: { '--bg': '#fff', ... }, dark: { ... } }, from the first block for each theme
function colours(css, block) {
  const at = css.indexOf('@media (prefers-color-scheme: dark)');
  const values = (part) => {
    const from = part.indexOf(`${block} {`);
    const body = part.slice(from, part.indexOf('}', from));
    return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{3,8})\b/gi)].map(([, name, value]) => [name, value]));
  };
  const light = values(css.slice(0, at));
  return { light, dark: { ...light, ...values(css.slice(at)) } };
}
const page = colours(read('src/shared/page.css'), ':root');
// These stand on the chat's own page and cannot load page.css.
const copies = Object.fromEntries(['src/content/card.js', 'src/content/pill.js', 'src/shared/consent.js'].map((file) => [file, colours(read(file), ':host')]));

for (const [file, themes] of Object.entries(copies)) {
  test(`${file} has the colours of page.css`, () => {
    for (const theme of ['light', 'dark']) {
      const shared = Object.keys(themes[theme]).filter((name) => page[theme][name]);
      assert.ok(shared.length >= 4, `${theme}: ${shared}`);
      for (const name of shared) assert.strictEqual(themes[theme][name], page[theme][name], `${name}, ${theme}`);
    }
  });
}

const parts = (hex) => {
  const full = hex.length < 7 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1);
  return full.match(/../g).map((n) => parseInt(n, 16));
};
// WCAG 2: 4.5 is the least for text. top may let bottom shine through.
function contrast(top, bottom) {
  const under = parts(bottom);
  const [r, g, b, a = 255] = parts(top);
  const light = (rgb) => {
    const [x, y, z] = rgb.map((n) => n / 255).map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
    return 0.2126 * x + 0.7152 * y + 0.0722 * z;
  };
  const [high, low] = [light([r, g, b].map((n, i) => (n * a + under[i] * (255 - a)) / 255)), light(under)].sort((p, q) => q - p);
  return (high + 0.05) / (low + 0.05);
}

// The colours by themselves. What they make on the real screens: contrast.js in test/e2e.
test('the text colours are far enough from the grounds they are meant for', () => {
  assert.ok(Math.abs(contrast('#000', '#fff') - 21) < 0.01 && Math.abs(contrast('#767676', '#ffffff') - 4.54) < 0.01);
  const grounds = ['--ground', '--bg', '--panel', '--button'];
  const pairs = [
    ...['--text', '--soft', '--good', '--bad'].flatMap((name) => grounds.map((ground) => [name, ground])),
    ['--text', '--hover'], ['--soft', '--hover'], ['--warm', '--bg'], ['--focus', '--bg']
  ];
  const low = [];
  for (const theme of ['light', 'dark']) {
    const at = page[theme];
    const check = (what, top, bottom) => { const n = contrast(top, bottom); if (!(n >= 4.5)) low.push(`${theme} ${what}: ${n.toFixed(2)}`); };
    for (const [top, bottom] of pairs) check(`${top} on ${bottom}`, at[top], at[bottom]);
    check('a button that stands out', '#ffffff', at['--accent']);
    // A picked topic: the green in its tint.
    const share = Number(read('popup/popup.css').match(/aria-pressed=true\] \{ background: color-mix\(in srgb, var\(--accent\) (\d+)%/)[1]) / 100;
    const mixed = parts(at['--accent']).map((n, i) => Math.round(n * share + parts(at['--bg'])[i] * (1 - share)));
    check('a picked topic', at['--good'], `#${mixed.map((n) => n.toString(16).padStart(2, '0')).join('')}`);
    const head = copies['src/content/card.js'][theme];
    for (const stage of ['ready', 'ask']) check(`header, ${stage}`, head[`--${stage}`], head[`--${stage}-bg`]);
    check('header, close', head['--text'], head['--close-bg']);
    check('header, close, its note', head['--soft'], head['--close-bg']);
  }
  assert.deepStrictEqual(low, []);
});
