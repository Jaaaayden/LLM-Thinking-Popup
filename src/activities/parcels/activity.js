(function (BT) {
  const { svg, parcels } = BT;
  const FIELDS = 6; // looks in parcels.css
  const SHAPES = { square: [58, 58], tall: [44, 74], wide: [74, 44] };
  const WORDS = { square: 'a square', tall: 'taller than wide', wide: 'wider than tall', '': 'any shape' };

  // Furrows and dots, so that two fields differ in more than colour.
  const PATTERNS = ['M0 5H20M0 15H20', 'M5 0V20M15 0V20', 'M4 4h1M14 14h1', 'M0 20L20 0', 'M0 0L20 20', 'M0 10H20M10 0V20'];

  class View {
    constructor(space, api) {
      this.api = api;
      const { size, clues } = api.level;
      this.size = size;
      this.drag = null; // { from, to, moved } while the pointer is down
      this.corner = null; // the first corner, when drawing by taps or keys
      this.cursor = clues[0].cell;
      this.keys = false; // the cursor shows once a key is used
      this.fields = this.colours();
      this.nodes = new Map(); // parcel -> its drawing

      this.land = svg('g');
      this.extra = svg('g');
      this.spot = svg('rect', { class: 'spot', x: 7, y: 7, width: 86, height: 86, rx: 12 });
      this.root = svg('svg', { viewBox: `0 0 ${size * 100} ${size * 100}`, class: 'level-board parcels', tabindex: 0, role: 'application' },
        svg('defs', {}, ...PATTERNS.map((d, i) => svg('pattern', { id: `field-${i}`, width: 20, height: 20, patternUnits: 'userSpaceOnUse' }, svg('path', { d })))),
        ...Array.from({ length: size * size }, (_, i) => svg('rect', { ...this.box([i % size, Math.floor(i / size), 1, 1], 3), rx: 8, class: 'tile' })),
        this.land, ...clues.map((clue) => this.clue(clue)), this.extra, this.spot);
      this.root.onpointerdown = (e) => this.down(e);
      this.root.onpointermove = (e) => this.move(e);
      this.root.onpointerup = () => this.up();
      this.root.onpointercancel = () => this.cancel();
      space.append(this.root);
    }

    box([left, top, w, h], gap) { return { x: left * 100 + gap, y: top * 100 + gap, width: w * 100 - 2 * gap, height: h * 100 - 2 * gap }; }

    // The frame around a clue is the shape it asks for, and round means any.
    clue({ cell, area, shape }) {
      const [w, h] = SHAPES[shape] || [];
      const frame = shape ? svg('rect', { x: -w / 2, y: -h / 2, width: w, height: h, rx: 7 }) : svg('circle', { r: 34 });
      return svg('g', { class: 'clue', transform: `translate(${(cell % this.size) * 100 + 50} ${Math.floor(cell / this.size) * 100 + 50})` },
        frame, svg('text', {}, area ? String(area) : '?'));
    }

    // One of six looks per clue; neighbours in the finished map differ.
    colours() {
      const { level } = this.api;
      const beside = (p, q) => parcels.overlap([p[0] - 1, p[1], p[2] + 2, p[3]], q) || parcels.overlap([p[0], p[1] - 1, p[2], p[3] + 2], q);
      const out = [];
      level.parcels.forEach((rect, i) => {
        const near = level.parcels.slice(0, i).flatMap((other, j) => (beside(rect, other) ? [out[j]] : []));
        out.push([...Array(FIELDS).keys()].map((n) => (n + i) % FIELDS).find((n) => !near.includes(n)) ?? i % FIELDS);
      });
      return out;
    }

    draw(marks) {
      const { level, drawn } = this.api;
      const key = (rect) => rect.join();
      const now = new Set(drawn.map(key));
      for (const [k, node] of this.nodes) if (!now.has(k)) { node.remove(); this.nodes.delete(k); }
      for (const rect of drawn) {
        if (this.nodes.has(key(rect))) continue;
        const box = { ...this.box(rect, 3), rx: 14 };
        const look = this.fields[parcels.clueOf(level, rect)];
        const node = svg('g', { class: `parcel look-${look}`, style: `transform-origin: ${(rect[0] + rect[2] / 2) * 100}px ${(rect[1] + rect[3] / 2) * 100}px` },
          svg('rect', box), svg('rect', { ...box, fill: `url(#field-${look})`, class: 'furrows' }));
        this.land.append(node);
        this.nodes.set(key(rect), node);
      }
      this.extra.replaceChildren(...(marks ? this.marks(marks) : []));
      this.preview();
    }

    // Hint: wrong parcels crossed out, and a ring on the clue to do next.
    marks({ removed, ring }) {
      const wrong = removed.flatMap((rect) => {
        const x = (rect[0] + rect[2] / 2) * 100;
        const y = (rect[1] + rect[3] / 2) * 100;
        return [svg('rect', { ...this.box(rect, 8), rx: 12, class: 'mistake' }), svg('path', { d: `M${x - 22} ${y - 22}l44 44m0 -44l-44 44`, class: 'cross' })];
      });
      return [...wrong, svg('rect', { ...this.box(ring, 6), rx: 14, class: 'ring' })];
    }

    // The rectangle being drawn: solid when it fits, dashed when it does not.
    preview() {
      const from = this.drag?.moved ? this.drag.from : this.corner;
      this.plan?.remove();
      this.plan = null;
      this.spot.style.opacity = this.keys ? 1 : 0;
      this.spot.style.transform = `translate(${(this.cursor % this.size) * 100}px, ${Math.floor(this.cursor / this.size) * 100}px)`;
      this.root.setAttribute('aria-label', this.describe());
      if (from === null || from === undefined) return;
      const rect = parcels.between(this.size, from, this.drag?.moved ? this.drag.to : this.keys ? this.cursor : from);
      const fit = parcels.check(this.api.level, rect);
      this.plan = svg('rect', { ...this.box(rect, 6), rx: 14, class: `plan ${fit === 'fits' ? 'fits' : ''}` });
      this.root.insertBefore(this.plan, this.spot);
      this.api.say(`${rect[2]} × ${rect[3]} = ${rect[2] * rect[3]} ${rect[2] * rect[3] === 1 ? 'cell' : 'cells'} · ${fit === 'fits' ? '✓ fits' : this.why(fit, rect)}`);
    }

    clueText({ area, shape }) { return `${area ? `${area} cells` : 'any size'}, ${WORDS[shape]}`; }
    describe() {
      const { level, drawn } = this.api;
      const clue = level.clues.find((c) => c.cell === this.cursor);
      return `Row ${Math.floor(this.cursor / this.size) + 1}, column ${(this.cursor % this.size) + 1}: ${clue ? `clue, ${this.clueText(clue)}` : 'no clue'}${parcels.at(level, drawn, this.cursor) ? ', in a parcel' : ''}. Arrow keys move, Enter marks a corner.`;
    }
    why(fit, rect) {
      const clue = this.api.level.clues[parcels.clueOf(this.api.level, rect)];
      return {
        none: 'no clue in it',
        many: 'more than one clue in it',
        size: `the clue says ${clue?.area}`,
        shape: `it has to be ${WORDS[clue?.shape]}`
      }[fit];
    }

    // Takes the rectangle if it fits.
    settle(from, to) {
      const { level, drawn, change, say, sounds } = this.api;
      this.corner = this.drag = null;
      const rect = parcels.between(this.size, from, to);
      const next = parcels.place(level, drawn, rect);
      if (next === drawn) {
        this.preview();
        const why = this.why(parcels.check(level, rect), rect);
        say(`${why[0].toUpperCase()}${why.slice(1)}`, 'bad');
        sounds.play('illegal');
        return;
      }
      const cells = level.size ** 2 - next.reduce((sum, [, , w, h]) => sum + w * h, 0);
      say(`${cells} ${cells === 1 ? 'cell' : 'cells'} left`);
      sounds.play('moveSelf');
      change(next);
    }
    // Marks a corner, finishes at the other one, or takes a parcel away.
    tap(cell) {
      const { level, drawn, change, say } = this.api;
      if (this.corner !== null) {
        if (cell !== this.corner || parcels.check(level, parcels.between(this.size, cell, cell)) === 'fits') return this.settle(this.corner, cell);
        this.corner = null;
        say('');
        return this.preview();
      }
      const there = parcels.at(level, drawn, cell);
      if (there) {
        say('Parcel taken away');
        return change(parcels.remove(drawn, there));
      }
      this.corner = cell;
      this.extra.replaceChildren();
      this.preview();
      const clue = level.clues.find((c) => c.cell === cell);
      const how = this.keys ? 'Stretch with the arrows, then Enter' : 'Now tap the opposite corner, or drag';
      say(clue ? `Wants ${this.clueText(clue)}. ${how}` : how);
    }

    cell(e) {
      const { left, top, width } = this.root.getBoundingClientRect();
      const along = (n) => Math.max(0, Math.min(this.size - 1, Math.floor(n / width * this.size)));
      return along(e.clientY - top) * this.size + along(e.clientX - left);
    }
    down(e) {
      if (e.button !== 0 || this.over) return;
      this.root.setPointerCapture(e.pointerId);
      if (this.keys) this.corner = null;
      this.keys = false;
      const cell = this.cell(e);
      this.drag = { from: cell, to: cell, moved: false };
      this.preview();
    }
    move(e) {
      if (!this.drag) return;
      const to = this.cell(e);
      if (to === this.drag.to) return;
      if (!this.drag.moved) this.extra.replaceChildren();
      Object.assign(this.drag, { to, moved: true });
      this.corner = null;
      this.preview();
    }
    up() {
      const { drag } = this;
      if (!drag) return;
      this.drag = null;
      this.cursor = drag.to;
      if (drag.moved) this.settle(drag.from, drag.to); else this.tap(drag.to);
    }

    onKey(key) {
      if ((key === 'Backspace' || key === 'Escape') && this.corner !== null) {
        this.cancel();
        this.api.say('');
        return true;
      }
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
      if (!step && key !== 'Enter' && key !== ' ') return false;
      if (!this.keys) {
        this.keys = true;
        if (this.corner !== null) this.cursor = this.corner;
        if (!step) { this.preview(); }
      }
      if (step) {
        const x = (this.cursor % this.size) + step[0];
        const y = Math.floor(this.cursor / this.size) + step[1];
        if (x >= 0 && y >= 0 && x < this.size && y < this.size) this.cursor = y * this.size + x;
        this.preview();
      } else {
        this.tap(this.cursor);
      }
      return true;
    }

    // The fields settle into place one after another.
    celebrate() {
      this.over = true;
      this.spot.style.opacity = 0;
      if (BT.calm()) return;
      const order = [...this.api.drawn].sort((p, q) => p[0] + p[1] - q[0] - q[1]);
      order.forEach((rect, i) => this.nodes.get(rect.join()).animate([{}, { transform: 'scale(.9)' }, {}],
        { duration: 340, delay: 60 + i * 35, easing: 'cubic-bezier(.3, 1.35, .5, 1)' }));
    }
    cancel() {
      this.drag = this.corner = null;
      this.preview();
    }
    focus() { this.root.focus({ preventScroll: true }); }
    remove() { this.root.remove(); }
  }

  BT.levelGame({
    id: 'parcels',
    label: 'Parcels',
    help: () => 'One parcel per clue: 6 is six cells, ? any size. The frame is its shape, a circle means any',
    start: () => [],
    begun: (_level, drawn) => drawn.length > 0,
    solved: parcels.solved,
    hint(level, drawn) {
      const { drawn: kept, removed, next, sure } = parcels.hint(level, drawn);
      const [w, h] = level.parcels[next].slice(2);
      return {
        drawn: removed.length ? kept : drawn,
        marks: { removed, ring: level.parcels[next] },
        text: `${removed.length ? 'The crossed one was wrong. ' : ''}${sure ? `Only ${w} × ${h} fits the ringed clue` : `The ringed parcel is ${w} × ${h}`}`
      };
    },
    View
  });
})(globalThis.BrainTease);
