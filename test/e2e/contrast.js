// The contrast of every text on a page, measured on the elements themselves: the
// colour of the letters against whatever is painted behind them.
// Left out on purpose: what is switched off or used up (faint says just that), cards that
// will not be imported, and the small letters along the chess board.
const FAINT = ':disabled, .used, .out, .square, svg, [inert], option, .then';

function measure(faint) {
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const over = (colours) => { // from the lowest up
    pen.clearRect(0, 0, 1, 1);
    for (const colour of colours) { pen.fillStyle = colour; pen.fillRect(0, 0, 1, 1); }
    return [...pen.getImageData(0, 0, 1, 1).data];
  };
  const light = ([r, g, b]) => [r, g, b].map((n) => n / 255).map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4))
    .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);
  const behind = (element) => {
    const layers = [];
    for (let e = element; e; e = e.parentElement) {
      const colour = getComputedStyle(e).backgroundColor;
      layers.unshift(colour);
      if (over([colour])[3] === 255) break;
    }
    return layers;
  };
  const check = (element, what) => {
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height || element.closest(faint) || getComputedStyle(element).visibility === 'hidden') return [];
    const ground = behind(element);
    const [a, b] = [light(over([...ground, getComputedStyle(element).color])), light(over(ground))].sort((p, q) => q - p);
    const ratio = (a + 0.05) / (b + 0.05);
    return [{ what: what.trim().slice(0, 40), ratio: Math.floor(ratio * 100) / 100 }];
  };
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = [];
  while (texts.nextNode()) {
    const { parentElement: element, data } = texts.currentNode;
    if (data.trim() && !element.matches('script, style, textarea')) seen.push(...check(element, data));
  }
  for (const field of document.querySelectorAll('select, textarea, input[type=text]')) seen.push(...check(field, field.value || field.placeholder || field.ariaLabel || field.id));
  return { count: seen.length, low: seen.filter(({ ratio }) => ratio < 4.5).map(({ what, ratio }) => `${what}: ${ratio}`) };
}

// page: the one to switch between light and dark; frame: where the texts are, if not the same
module.exports = async function contrast(page, frame = page) {
  const out = { count: 0, low: [] };
  await page.emulateMedia({ reducedMotion: 'reduce' }); // or it measures half-way colours
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.waitForTimeout(60);
    const { count, low } = await frame.evaluate(measure, FAINT);
    out.count += count;
    out.low.push(...low.map((text) => `${colorScheme} ${text}`));
  }
  await page.emulateMedia({ colorScheme: null, reducedMotion: null });
  return out;
};
