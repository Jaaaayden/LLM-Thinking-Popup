// Shows \( … \) and \[ … \] as maths. Chrome draws MathML itself, so this only
// translates the common part of TeX. Anything it does not know is shown as it
// was typed, never half translated.
(function (BT) {
  const LETTERS = {
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι',
    kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ', chi: 'χ',
    psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ',
    Omega: 'Ω', infty: '∞', partial: '∂', nabla: '∇', hbar: 'ℏ', ell: 'ℓ', emptyset: '∅', varnothing: '∅', Re: 'ℜ', Im: 'ℑ', aleph: 'ℵ', degree: '°'
  };
  const SIGNS = {
    times: '×', cdot: '⋅', div: '÷', pm: '±', mp: '∓', ast: '∗', star: '⋆', circ: '∘', bullet: '∙', oplus: '⊕', otimes: '⊗',
    le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', simeq: '≃', cong: '≅', propto: '∝', ll: '≪', gg: '≫',
    in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇', cup: '∪', cap: '∩', setminus: '∖',
    to: '→', rightarrow: '→', leftarrow: '←', leftrightarrow: '↔', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', implies: '⟹', iff: '⟺',
    mapsto: '↦', longrightarrow: '⟶', rightleftharpoons: '⇌', uparrow: '↑', downarrow: '↓',
    forall: '∀', exists: '∃', neg: '¬', land: '∧', wedge: '∧', lor: '∨', vee: '∨', therefore: '∴', because: '∵', perp: '⊥', parallel: '∥', mid: '∣', angle: '∠',
    ldots: '…', dots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱', prime: '′', langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉',
    lvert: '|', rvert: '|', lVert: '‖', rVert: '‖', vert: '|', Vert: '‖', backslash: '\\', '{': '{', '}': '}', '|': '‖', '%': '%', '$': '$', '&': '&', '#': '#', _: '_'
  };
  const BIG = { sum: '∑', prod: '∏', int: '∫', iint: '∬', iiint: '∭', oint: '∮', bigcup: '⋃', bigcap: '⋂' };
  const WORDS = new Set('sin cos tan cot sec csc sinh cosh tanh arcsin arccos arctan log ln lg exp det dim ker gcd deg arg Pr'.split(' '));
  const LIMITS = new Set('lim max min sup inf limsup liminf argmax argmin'.split(' '));
  const SPACES = { ',': '.17em', ':': '.22em', ';': '.28em', '!': '0', ' ': '.25em', quad: '1em', qquad: '2em' };
  const ACCENTS = { hat: '^', widehat: '^', bar: '¯', overline: '¯', vec: '→', overrightarrow: '→', dot: '˙', ddot: '¨', tilde: '~', widetilde: '~' };
  const FONTS = { mathbf: 'bold', boldsymbol: 'bold', bm: 'bold', mathbb: 'double-struck', mathcal: 'script', mathscr: 'script', mathfrak: 'fraktur' };
  const IGNORED = new Set(['displaystyle', 'textstyle', 'limits', 'nolimits', 'left', 'right', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr', 'middle']);
  const TABLES = { matrix: ['', ''], pmatrix: ['(', ')'], bmatrix: ['[', ']'], vmatrix: ['|', '|'], Bmatrix: ['{', '}'], cases: ['{', ''],
    aligned: ['', ''], align: ['', ''], 'align*': ['', ''], gathered: ['', ''], array: ['', ''] };

  // TeX to a tree of [tag, attributes, ...children or text], or null.
  function parse(tex) {
    const tokens = tex.match(/\\[a-zA-Z]+|\\[\s\S]|\s+|[\s\S]/g) || [];
    let at = 0;
    let depth = 0;
    const space = () => { while (/^\s/.test(tokens[at] || '')) at++; };
    const row = (items) => (items.length === 1 ? items[0] : ['mrow', {}, ...items]);
    // The raw text of a {group}, for \text and names.
    const raw = () => {
      space();
      if (tokens[at] !== '{') throw 0;
      let out = '';
      let open = 0;
      do {
        const token = tokens[at++];
        if (token === undefined) throw 0;
        if (token === '{') open++; else if (token === '}') open--;
        if (open && !(token === '{' && open === 1)) out += token;
      } while (open);
      return out;
    };
    const argument = () => {
      space();
      if (tokens[at] !== '{') return atom();
      at++;
      const items = list(['}']);
      at++;
      return row(items);
    };

    function table(name) {
      const [open, close] = TABLES[name];
      if (name === 'array') raw();
      const rows = [[]];
      for (;;) {
        rows.at(-1).push(['mtd', {}, row(list(['&', '\\\\', '\\end']))]);
        const token = tokens[at++];
        if (token === '\\\\') { space(); if (tokens[at] !== '\\end') rows.push([]); else { at++; break; } } else if (token === '\\end') break;
      }
      if (raw() !== name) throw 0;
      const grid = ['mtable', {}, ...rows.map((cells) => ['mtr', {}, ...cells])];
      return row([open && ['mo', {}, open], grid, close && ['mo', {}, close]].filter(Boolean));
    }

    function atom() {
      space();
      const token = tokens[at++];
      if (token === undefined || token === '}' || token === '&') throw 0;
      if (token === '{') { at--; return argument(); }
      if (/\d/.test(token)) {
        let number = token;
        while (/^[\d.,]$/.test(tokens[at] || '') && (/\d/.test(tokens[at]) || /\d/.test(tokens[at + 1] || ''))) number += tokens[at++];
        return ['mn', {}, number];
      }
      if (token[0] !== '\\') return /[\p{L}]/u.test(token) ? ['mi', {}, token] : ['mo', {}, token === '-' ? '−' : token === '*' ? '∗' : token === "'" ? '′' : token];
      const name = token.slice(1);
      if (Object.hasOwn(LETTERS, name)) return ['mi', {}, LETTERS[name]];
      if (Object.hasOwn(SIGNS, name)) return ['mo', {}, SIGNS[name]];
      if (Object.hasOwn(BIG, name)) return ['mo', { big: !name.endsWith('int') }, BIG[name]];
      if (Object.hasOwn(SPACES, name)) return ['mspace', { width: SPACES[name] }];
      if (WORDS.has(name)) return ['mi', {}, name];
      if (LIMITS.has(name)) return ['mo', { big: true }, name];
      if (/^[dtc]?frac$/.test(name)) return ['mfrac', {}, argument(), argument()];
      if (name === 'binom') return row([['mo', {}, '('], ['mfrac', { linethickness: '0' }, argument(), argument()], ['mo', {}, ')']]);
      if (name === 'sqrt') {
        space();
        if (tokens[at] !== '[') return ['msqrt', {}, argument()];
        at++;
        const degree = row(list([']']));
        at++;
        return ['mroot', {}, argument(), degree];
      }
      if (/^(text|textbf|textit|textrm|mbox)$/.test(name)) return ['mtext', {}, raw()];
      if (name === 'mathrm' || name === 'operatorname') return ['mi', { mathvariant: 'normal' }, raw()];
      if (Object.hasOwn(FONTS, name)) return styled(argument(), FONTS[name]);
      if (Object.hasOwn(ACCENTS, name)) return ['mover', { accent: 'true' }, argument(), ['mo', {}, ACCENTS[name]]];
      if (name === 'underline') return ['munder', {}, argument(), ['mo', {}, '_']];
      if (name === 'begin') { const kind = raw(); if (Object.hasOwn(TABLES, kind)) return table(kind); }
      throw 0;
    }

    // Everything up to one of the closing tokens, or to the end without any.
    function list(until) {
      if (++depth > 40) throw 0;
      const items = [];
      for (;;) {
        space();
        const token = tokens[at];
        if (token === undefined) { if (until) throw 0; break; }
        if (until?.includes(token)) break;
        if (token[0] === '\\' && IGNORED.has(token.slice(1))) {
          at++;
          space();
          if (/^\\(left|right)$/.test(token) && tokens[at] === '.') at++;
          continue;
        }
        if (token === '^' || token === '_' || token === "'") {
          const base = items.pop() || ['mrow', {}];
          let up = null;
          let down = null;
          for (;; space()) {
            if (tokens[at] === '^' && !up) { at++; up = argument(); }
            else if (tokens[at] === '_' && !down) { at++; down = argument(); }
            else if (tokens[at] === "'" && !up) { let n = 0; while (tokens[at] === "'") { at++; n++; } up = ['mo', {}, '′'.repeat(n)]; }
            else break;
          }
          if (tokens[at] === '^' || tokens[at] === '_') throw 0;
          const stacked = base[1].big;
          const tag = up && down ? (stacked ? 'munderover' : 'msubsup') : up ? (stacked ? 'mover' : 'msup') : stacked ? 'munder' : 'msub';
          items.push([tag, {}, base, ...(down ? [down] : []), ...(up ? [up] : [])]);
        } else items.push(atom());
      }
      depth--;
      return items;
    }

    try { return row(list(null)); } catch { return null; }
  }

  // Bold and blackboard letters, as the letters Unicode has for them.
  const BASES = { bold: [0x1d400, 0x1d41a, 0x1d7ce], 'double-struck': [0x1d538, 0x1d552, 0x1d7d8], script: [0x1d49c, 0x1d4b6], fraktur: [0x1d504, 0x1d51e] };
  const HOLES = { 'double-struckC': 'ℂ', 'double-struckH': 'ℍ', 'double-struckN': 'ℕ', 'double-struckP': 'ℙ', 'double-struckQ': 'ℚ', 'double-struckR': 'ℝ', 'double-struckZ': 'ℤ',
    scriptB: 'ℬ', scriptE: 'ℰ', scriptF: 'ℱ', scriptH: 'ℋ', scriptI: 'ℐ', scriptL: 'ℒ', scriptM: 'ℳ', scriptR: 'ℛ', scripte: 'ℯ', scriptg: 'ℊ', scripto: 'ℴ',
    frakturC: 'ℭ', frakturH: 'ℌ', frakturI: 'ℑ', frakturR: 'ℜ', frakturZ: 'ℨ' };
  function styled(node, font) {
    const [tag, attributes, ...rest] = node;
    if (!/^(mi|mn|mtext)$/.test(tag)) return [tag, attributes, ...rest.map((child) => (Array.isArray(child) ? styled(child, font) : child))];
    const letter = (c) => {
      const [upper, lower, digit] = BASES[font];
      if (HOLES[font + c]) return HOLES[font + c];
      const from = /[A-Z]/.test(c) ? upper - 65 : /[a-z]/.test(c) ? lower - 97 : /\d/.test(c) && digit ? digit - 48 : null;
      return from === null ? c : String.fromCodePoint(from + c.charCodeAt(0));
    };
    return [tag, { mathvariant: 'normal' }, [...rest[0]].map(letter).join('')];
  }

  const MATHML = 'http://www.w3.org/1998/Math/MathML';
  function build([tag, attributes, ...children]) {
    const node = document.createElementNS(MATHML, tag);
    for (const [key, value] of Object.entries(attributes)) if (key !== 'big') node.setAttribute(key, value);
    node.append(...children.map((child) => (Array.isArray(child) ? build(child) : child)));
    return node;
  }

  // Splits text into strings and { tex, block }.
  function split(text) {
    const parts = [];
    let at = 0;
    for (const m of text.matchAll(/\\\(([\s\S]{1,2000}?)\\\)|\\\[([\s\S]{1,2000}?)\\\]/g)) {
      if (m.index > at) parts.push(text.slice(at, m.index));
      parts.push({ tex: (m[1] ?? m[2]).trim(), block: m[2] !== undefined });
      at = m.index + m[0].length;
    }
    if (at < text.length) parts.push(text.slice(at));
    return parts;
  }

  function element({ tex, block }) {
    const tree = parse(tex);
    if (!tree) return BT.el('code', { class: 'tex' }, tex);
    const node = build(['math', block ? { display: 'block' } : {}, tree]);
    node.setAttribute('aria-label', tex);
    return node;
  }

  BT.math = { parse, split, element };
})(globalThis.BrainTease = globalThis.BrainTease || {});
