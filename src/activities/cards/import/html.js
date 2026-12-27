// Card HTML to plain text. The result only ever goes into text nodes, so what
// matters here is that it reads well and that hostile input cannot slow it down:
// one pass, no DOM, nothing is loaded. Kept: line breaks, list bullets, **bold**,
// `code`, small ² and ₂, and maths as \( … \) or \[ … \].
(function (BT) {
  const BLOCKS = new Set(('address article aside blockquote center dd details div dl dt figcaption figure footer ' +
    'form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section summary table tbody tfoot thead tr ul').split(' '));
  // Nothing inside these is text for the reader.
  const DROPPED = new Set(['script', 'style', 'template', 'head', 'noscript', 'svg', 'iframe', 'object', 'select', 'textarea', 'canvas']);
  const NAMED = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', shy: '', zwnj: '\u200c', zwj: '\u200d',
    ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', bull: '•', middot: '·',
    deg: '°', plusmn: '±', times: '×', divide: '÷', minus: '−', frac12: '½', frac14: '¼', frac34: '¾', sup1: '¹', sup2: '²', sup3: '³',
    micro: 'µ', para: '¶', sect: '§', copy: '©', reg: '®', trade: '™', euro: '€', pound: '£', yen: '¥', cent: '¢', iexcl: '¡', iquest: '¿',
    larr: '←', rarr: '→', uarr: '↑', darr: '↓', harr: '↔', rArr: '⇒', lArr: '⇐', hArr: '⇔', infin: '∞', asymp: '≈', ne: '≠', le: '≤', ge: '≥',
    equiv: '≡', sum: '∑', prod: '∏', int: '∫', radic: '√', part: '∂', nabla: '∇', isin: '∈', notin: '∉', cap: '∩', cup: '∪', sub: '⊂', sup: '⊃',
    forall: '∀', exist: '∃', empty: '∅', and: '∧', or: '∨', prop: '∝', ang: '∠', perp: '⊥', there4: '∴', prime: '′',
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ',
    nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
    szlig: 'ß', AElig: 'Æ', aelig: 'æ', OElig: 'Œ', oelig: 'œ', Oslash: 'Ø', oslash: 'ø', Aring: 'Å', aring: 'å', eth: 'ð', thorn: 'þ'
  };
  const ACCENTS = { grave: '\u0300', acute: '\u0301', circ: '\u0302', tilde: '\u0303', uml: '\u0308', cedil: '\u0327', caron: '\u030c' };
  const UP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '−': '⁻', n: 'ⁿ' };
  const DOWN = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋', '−': '₋' };

  const MAX = 60000; // more than a card can hold, so a field cannot be a bomb

  // Marks that cannot occur in the input: control characters are removed first.
  const [BOLD, UNBOLD, CODE, UNCODE] = ['\x01', '\x02', '\x03', '\x04'];

  function decode(text) {
    return text.replace(/&(?:#(\d{1,20})|#[xX]([\da-fA-F]{1,6})|([a-zA-Z][a-zA-Z\d]{1,9}));?/g, (whole, dec, hex, name) => {
      if (name) {
        if (Object.hasOwn(NAMED, name)) return NAMED[name];
        const accent = name.match(/^([a-zA-Z])(grave|acute|circ|tilde|uml|cedil|caron)$/);
        return accent ? (accent[1] + ACCENTS[accent[2]]).normalize('NFC') : whole;
      }
      const code = dec ? parseInt(dec, 10) : parseInt(hex, 16);
      if (code === 160) return ' ';
      const usable = code >= 32 && code <= 0x10ffff && !(code >= 0x7f && code < 0xa0) && !(code >= 0xd800 && code < 0xe000);
      return usable ? String.fromCodePoint(code) : code === 9 || code === 10 ? ' ' : '';
    });
  }

  // Where the tag that starts at `from` ends. A > inside quotes does not count.
  function tagEnd(html, from) {
    let quote = '';
    for (let i = from; i < html.length; i++) {
      const c = html[i];
      if (quote) { if (c === quote) quote = ''; } else if (c === '>') return i;
      else if ((c === '"' || c === "'") && html[i - 1] === '=') quote = c;
    }
    return -1;
  }

  // skipped = { images, audio, video }: raised for everything left out.
  function htmlToText(html, skipped = {}) {
    const count = (what) => { skipped[what] = (skipped[what] || 0) + 1; };
    html = String(html).slice(0, MAX).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
      .replace(/\[sound:[^\]\n]{1,500}\]/g, () => { count('audio'); return ''; })
      .replace(/\[anki:tts[^\]\n]{0,300}\]|\[\/anki:tts\]/g, (m) => { if (m[1] !== '/') count('audio'); return ''; });
    const out = [];
    let last = ''; // the last character that will be visible
    let pre = 0;
    let small = null; // inside <sup> or <sub>: { map, text }
    const add = (text) => {
      if (small) { small.text += text; return; }
      if (!pre) {
        text = text.replace(/\s+/g, ' ');
        if (text[0] === ' ' && (!last || last === ' ' || last === '\n')) text = text.slice(1);
      }
      if (text) { out.push(text); last = text.at(-1); }
    };
    const newLine = () => { if (last && last !== '\n') { out.push('\n'); last = '\n'; } };
    const endSmall = () => {
      const { map, text, plain } = small;
      small = null;
      const letters = [...text.trim()];
      add(letters.every((c) => map[c]) ? letters.map((c) => map[c]).join('') : plain + (letters.length > 1 ? `(${text.trim()})` : text.trim()));
    };

    for (let at = 0; at < html.length;) {
      const open = html.indexOf('<', at);
      if (open < 0) { add(decode(html.slice(at))); break; }
      if (open > at) add(decode(html.slice(at, open)));
      if (html.startsWith('<!--', open)) {
        const end = html.indexOf('-->', open + 4);
        at = end < 0 ? html.length : end + 3;
        continue;
      }
      if (/[!?]/.test(html[open + 1] || '')) {
        const end = html.indexOf('>', open);
        at = end < 0 ? html.length : end + 1;
        continue;
      }
      const tag = html.slice(open, open + 40).match(/^<(\/?)([a-zA-Z][a-zA-Z\d:-]*)/);
      if (!tag) { add('<'); at = open + 1; continue; } // such as "a < b"
      const end = tagEnd(html, open);
      if (end < 0) { add(html.slice(open)); break; } // never closed: it is text
      at = end + 1;
      const closing = !!tag[1];
      const name = tag[2].toLowerCase();

      if (DROPPED.has(name) && !closing) {
        if (html[end - 1] === '/') continue;
        const close = new RegExp(`</${name}`, 'gi');
        close.lastIndex = at;
        const found = close.exec(html);
        const stop = found ? html.indexOf('>', found.index) : -1;
        at = stop < 0 ? html.length : stop + 1;
      } else if (name === 'img') {
        count('images');
        add(' [image] ');
      } else if ((name === 'audio' || name === 'video') && !closing) {
        count(name);
      } else if (name === 'br') {
        if (!small) { out.push('\n'); last = '\n'; }
      } else if (name === 'b' || name === 'strong') {
        if (!small) out.push(closing ? UNBOLD : BOLD);
      } else if (name === 'code' && !pre) {
        if (!small) out.push(closing ? UNCODE : CODE);
      } else if (name === 'sup' || name === 'sub') {
        if (small) endSmall();
        if (!closing) small = name === 'sup' ? { map: UP, text: '', plain: '^' } : { map: DOWN, text: '', plain: '_' };
      } else if (name === 'anki-mathjax') {
        const block = /\bblock\s*=\s*["']?true/i.test(html.slice(open, end));
        add(closing ? '\\)' : block ? '\\(\\displaystyle ' : '\\(');
      } else if (name === 'td' || name === 'th') {
        if (!closing && last && last !== '\n') add(' · ');
      } else if (BLOCKS.has(name)) {
        if (small) endSmall();
        newLine();
        if (name === 'pre') pre = closing ? Math.max(0, pre - 1) : pre + 1;
        if (name === 'li' && !closing) add('• ');
      }
    }
    if (small) endSmall();
    return tidy(out.join(''));
  }

  // Changes what stands between two markers. One pass, however few of them close.
  function between(text, open, close, change) {
    let out = '';
    let at = 0;
    for (;;) {
      const from = text.indexOf(open, at);
      const to = from < 0 ? -1 : text.indexOf(close, from + open.length);
      if (to < 0) return out + text.slice(at);
      out += text.slice(at, from) + change(text.slice(from + open.length, to));
      at = to + close.length;
    }
  }

  // Anki's other ways to write maths, then the marks for bold and code.
  function tidy(text) {
    const unmark = (tex) => tex.replace(/[\x01-\x04]/g, '');
    text = between(text, '[$$]', '[/$$]', (tex) => `\\[${tex}\\]`);
    text = between(text, '[$]', '[/$]', (tex) => `\\(${tex}\\)`);
    text = between(text, '[latex]', '[/latex]', (tex) => `\\[${tex.trim().replace(/^\$+|\$+$/g, '')}\\]`);
    text = between(text, '\\(', '\\)', (tex) => `\\(${unmark(tex)}\\)`);
    text = between(text, '\\[', '\\]', (tex) => `\\[${unmark(tex)}\\]`);
    return text
      .replace(/\x01([^\x01\x02]*)\x02/g, (_m, bold) => {
        const word = bold.trim();
        if (!word || /[*\n]/.test(word)) return bold;
        return `${/^\s/.test(bold) ? ' ' : ''}**${word}**${/\s$/.test(bold) ? ' ' : ''}`;
      })
      .replace(/\x03([^\x03\x04`\n]+)\x04/g, '`$1`')
      .replace(/[\x01-\x04]/g, '')
      .split('\n').map((line) => line.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  BT.htmlToText = htmlToText;
  BT.looksLikeHtml = (text) => /<\/?(?:br|div|p|b|i|u|span|img|strong|em|ul|ol|li|sub|sup|font|script|a)\b[^>]{0,300}>|&(?:nbsp|amp|lt|gt|quot|#\d+);/i.test(text);
})(globalThis.BrainTease = globalThis.BrainTease || {});
