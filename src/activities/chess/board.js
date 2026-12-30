// A chess board for the mouse, touch and keyboard: drag a piece, or pick it and
// then its target. It knows no rules; it asks targets(square) and calls onMove.
(function (BT) {
  const GLYPHS = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
  const NAMES = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };
  const SVG = 'http://www.w3.org/2000/svg';

  function pieceSvg(piece) {
    const white = piece[0] === 'w';
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 45 45');
    const text = document.createElementNS(SVG, 'text');
    // U+FE0E asks for the plain glyph; the pawn would be an emoji otherwise.
    text.textContent = `${GLYPHS[piece[1]]}︎`;
    const attributes = {
      x: 22.5, y: 36, 'text-anchor': 'middle', 'font-size': 38, 'paint-order': 'stroke', 'stroke-linejoin': 'round',
      'font-family': '"Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2", "DejaVu Sans", serif',
      fill: white ? '#fff' : '#26262b', stroke: white ? '#26262b' : '#e9e9ec', 'stroke-width': white ? 2.6 : 1.6
    };
    for (const [key, value] of Object.entries(attributes)) text.setAttribute(key, value);
    svg.append(text);
    return svg;
  }

  class Board {
    constructor(root, { targets, onMove, onIllegal }) {
      Object.assign(this, { targets, onMove, onIllegal });
      this.el = BT.el('div', { class: 'board', role: 'grid', 'aria-label': 'Chess board' });
      root.append(this.el);
      this.shown = new Map(); // square -> { piece, node }
      this.picked = null;
      this.drag = null;
      this.promotion = null;
      this.el.addEventListener('pointerdown', (e) => this.onDown(e));
      this.el.addEventListener('pointermove', (e) => this.onDragMove(e));
      this.el.addEventListener('pointerup', (e) => this.onUp(e));
      this.el.addEventListener('pointercancel', () => this.dropBack());
    }

    // side: 'w' or 'b' at the bottom.
    reset(side) {
      this.side = side;
      this.shown.clear();
      this.picked = this.drag = this.promotion = null;
      this.squares = {};
      this.el.replaceChildren();
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          const name = this.nameAt(col, row);
          const dark = (name.charCodeAt(0) + Number(name[1])) % 2 === 0;
          const square = BT.el('div', {
            class: `square${dark ? ' dark' : ''}`, role: 'gridcell', tabIndex: row === 7 && col === 0 ? 0 : -1, 'data-square': name
          });
          if (col === 0) square.append(BT.el('small', { class: 'rank' }, name[1]));
          if (row === 7) square.append(BT.el('small', { class: 'file' }, name[0]));
          this.squares[name] = square;
          this.el.append(square);
        }
      }
    }

    nameAt(col, row) {
      return this.side === 'w' ? 'abcdefgh'[col] + (8 - row) : 'hgfedcba'[col] + (row + 1);
    }

    spot(name) {
      const file = 'abcdefgh'.indexOf(name[0]);
      const rank = Number(name[1]) - 1;
      return this.side === 'w' ? [file, 7 - rank] : [7 - file, rank];
    }

    // Every piece ends up where the position says, also one that is being held.
    show(position) {
      this.drag = null;
      const old = this.shown;
      const now = new Map();
      const spare = new Map([...old].filter(([sq, { piece }]) => position[sq] !== piece));
      for (const [square, piece] of Object.entries(position)) {
        let node;
        // Not `!spare.has(square)`: a piece that slid away has left the list, and
        // the one it had captured there would get its picture.
        if (old.get(square)?.piece === piece) {
          node = old.get(square).node;
        } else {
          // Slide the same piece over from where it stood, if there is one.
          const from = [...spare].find(([, s]) => s.piece === piece);
          if (from) spare.delete(from[0]);
          node = from ? from[1].node : BT.el('div', { class: 'piece' }, pieceSvg(piece));
          if (!from) this.el.append(node);
        }
        this.put(node, square);
        now.set(square, { piece, node });
      }
      for (const { node } of spare.values()) node.remove();
      this.shown = now;
      for (const [name, square] of Object.entries(this.squares)) {
        const piece = position[name];
        const text = piece ? `, ${piece[0] === 'w' ? 'white' : 'black'} ${NAMES[piece[1]]}` : '';
        square.setAttribute('aria-label', name + text);
      }
      this.pick(null);
    }

    put(node, square) {
      const [col, row] = this.spot(square);
      node.classList.remove('held');
      node.style.left = `${col * 12.5}%`;
      node.style.top = `${row * 12.5}%`;
    }

    mark(kind, squares = []) {
      for (const [name, square] of Object.entries(this.squares)) square.classList.toggle(kind, squares.includes(name));
    }

    // A short tint: 'right' or 'wrong'. A wrong move also shakes the piece.
    flash(square, kind) {
      const at = this.squares[square];
      if (!at) return;
      at.animate([{ boxShadow: `inset 0 0 0 100px ${kind === 'right' ? '#2ea043b0' : '#e5484dc0'}` }, { boxShadow: 'inset 0 0 0 100px #0000' }],
        { duration: kind === 'right' ? 420 : 520, easing: 'ease-out' });
      const node = this.shown.get(square)?.node;
      if (kind === 'right' || !node || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      node.animate([-6, 5, -4, 2, 0].map((x) => ({ translate: `${x}% 0` })), { duration: 280 });
    }

    pick(square) {
      this.picked = square;
      const targets = square ? this.targets(square) : [];
      this.mark('picked', square ? [square] : []);
      this.mark('target', targets);
      this.mark('taken', targets.filter((t) => this.shown.has(t)));
    }

    // A click, or Enter, on a square.
    choose(square) {
      if (this.picked && this.picked !== square && this.targets(this.picked).includes(square)) {
        const from = this.picked;
        this.pick(null);
        this.onMove(from, square);
      } else {
        this.pick(square !== this.picked && this.targets(square).length ? square : null);
      }
    }

    squareAt(e) {
      const box = this.el.getBoundingClientRect();
      const col = Math.floor(((e.clientX - box.left) / box.width) * 8);
      const row = Math.floor(((e.clientY - box.top) / box.height) * 8);
      return col >= 0 && col < 8 && row >= 0 && row < 8 ? this.nameAt(col, row) : null;
    }

    onDown(e) {
      if (this.promotion || e.button !== 0) return;
      const square = this.squareAt(e);
      if (!square) return;
      const wasPicked = this.picked === square;
      if (wasPicked || !this.targets(square).length) {
        this.choose(square);
        if (!wasPicked) return;
      } else {
        this.pick(square);
      }
      // Pressing the picked piece again unpicks it, unless a drag follows.
      this.drag = { square, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      this.el.setPointerCapture(e.pointerId);
    }

    onDragMove(e) {
      const { drag } = this;
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
      if (!drag.moved) {
        drag.moved = true;
        this.pick(drag.square);
      }
      const node = this.shown.get(drag.square)?.node;
      if (!node) { this.drag = null; return; } // the position changed under it
      const box = this.el.getBoundingClientRect();
      node.classList.add('held');
      node.style.left = `${((e.clientX - box.left) / box.width) * 100 - 6.25}%`;
      node.style.top = `${((e.clientY - box.top) / box.height) * 100 - 6.25}%`;
    }

    onUp(e) {
      const { drag } = this;
      if (!drag || e.pointerId !== drag.id) return;
      this.drag = null;
      const node = this.shown.get(drag.square)?.node;
      if (!drag.moved || !node) return;
      const to = this.squareAt(e);
      if (to && to !== drag.square && this.targets(drag.square).includes(to)) {
        this.put(node, to);
        this.pick(null);
        this.onMove(drag.square, to);
        return;
      }
      this.put(node, drag.square);
      if (to && to !== drag.square) this.onIllegal();
    }

    dropBack() {
      const node = this.drag && this.shown.get(this.drag.square)?.node;
      if (node) this.put(node, this.drag.square);
      this.drag = null;
    }

    // Resolves to 'q', 'r', 'b' or 'n', or null when cancelled.
    askPromotion(color) {
      return new Promise((resolve) => {
        const box = BT.el('div', { class: 'promotion', role: 'dialog', 'aria-label': 'Promote to' });
        const done = (piece) => {
          this.promotion = null;
          box.remove();
          resolve(piece);
        };
        for (const letter of ['Q', 'R', 'B', 'N']) {
          box.append(BT.el('button', {
            'aria-label': NAMES[letter], title: `${NAMES[letter]} (${letter})`, onclick: () => done(letter.toLowerCase())
          }, pieceSvg(color + letter), BT.el('kbd', {}, letter)));
        }
        box.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          if (e.target === box) done(null);
        });
        this.promotion = done;
        this.el.append(box);
      });
    }

    onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (this.promotion) {
        // K was the key for a knight in 1.1.
        const piece = { q: 'q', r: 'r', b: 'b', n: 'n', k: 'n', escape: null }[e.key.toLowerCase()];
        if (piece === undefined) return false;
        this.promotion(piece);
        return true;
      }
      if (e.key === 'Escape' && this.picked) {
        this.pick(null);
        return true;
      }
      const at = document.activeElement?.dataset.square;
      if (!at || !this.squares[at]) return false;
      if (e.key === 'Enter' || e.key === ' ') {
        this.choose(at);
        return true;
      }
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!step) return false;
      const [col, row] = this.spot(at);
      const next = this.squares[this.nameAt(Math.max(0, Math.min(7, col + step[0])), Math.max(0, Math.min(7, row + step[1])))];
      this.squares[at].tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
      return true;
    }
  }

  BT.Board = Board;
})(globalThis.BrainTease);
