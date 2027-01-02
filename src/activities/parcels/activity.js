(function (BT) {
  const { svg, parcels } = BT;
  const FIELDS = 6; // looks in parcels.css
  const SHAPES = { square: [58, 58], tall: [44, 74], wide: [74, 44] };
  const ANY = [[36, 78], [78, 36], [55, 55]]; // the square lies over the other two
  const WORDS = { square: 'a square', tall: 'taller than wide', wide: 'wider than tall', '': 'any shape' };

  // Furrows and dots, so that two fields differ in more than colour.
  const PATTERNS = ['M0 5H20M0 15H20', 'M5 0V20M15 0V20', 'M4 4h1M14 14h1', 'M0 20L20 0', 'M0 0L20 20', 'M0 10H20M10 0V20'];

  class View {
    constructor(space, api) {
      this.api = api;
      const { size, clues } = api.level;
      this.size = size;
      this.drag = null; // { path, base, moved } while the pointer is down: see stroke()
      this.draft = null; // a parcel that does not fit yet: the next drag goes on with it
      this.taken = false; // the draft was a parcel before: one Undo brings that back
      this.corner = null; // the first corner, when drawing by taps or keys
      this.last = null; // the parcel drawn or tapped last: a tap beside it stretches it
      this.picked = false; // it was tapped: a tap anywhere stretches it, one on it takes it away
      this.cursor = clues[0].cell;
      this.keys = false; // the cursor shows once a key is used
      this.fields = this.colours();
      this.nodes = new Map(); // parcel -> its drawing

      this.land = svg('g');
      this.clues = svg('g', {}, ...clues.map((clue) => this.clue(clue)));
      this.extra = svg('g');
      this.spot = svg('rect', { class: 'spot', x: 7, y: 7, width: 86, height: 86, rx: 12 });
      this.root = svg('svg', { viewBox: `0 0 ${size * 100} ${size * 100}`, class: 'level-board parcels', tabindex: 0, role: 'application' },
        svg('defs', {}, ...PATTERNS.map((d, i) => svg('pattern', { id: `field-${i}`, width: 20, height: 20, patternUnits: 'userSpaceOnUse' }, svg('path', { d })))),
        ...Array.from({ length: size * size }, (_, i) => svg('rect', { ...this.box([i % size, Math.floor(i / size), 1, 1], 3), rx: 8, class: 'tile' })),
        this.land, this.clues, this.extra, this.spot);
      this.root.onpointerdown = (e) => this.down(e);
      this.root.onpointermove = (e) => this.move(e);
      this.root.onpointerup = (e) => { if (e.pointerId === this.drag?.id) this.up(); };
      this.root.onpointercancel = (e) => { if (e.pointerId === this.drag?.id) this.letGo(); };
      space.append(this.root);
      Object.assign(this, api.kept);
    }

    box([left, top, w, h], gap) { return { x: left * 100 + gap, y: top * 100 + gap, width: w * 100 - 2 * gap, height: h * 100 - 2 * gap }; }

    // The frame around a clue is the shape it asks for. Any shape is all three,
    // dashed, because it could be each of them.
    clue({ cell, area, shape }) {
      const frame = ([w, h], look = {}) => svg('rect', { x: -w / 2, y: -h / 2, width: w, height: h, rx: 7, ...look });
      const frames = shape ? [frame(SHAPES[shape])] : ANY.flatMap((size) => [frame(size, { class: 'back' }), frame(size, { class: 'any' })]);
      return svg('g', { class: 'clue', transform: `translate(${(cell % this.size) * 100 + 50} ${Math.floor(cell / this.size) * 100 + 50})` },
        ...frames, svg('text', {}, area ? String(area) : '?'));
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

    // What is being drawn: { rect, all, live }. live: it follows the pointer or the keys.
    plans() {
      const { drag, draft, corner, keys, cursor, size } = this;
      if (drag?.moved) return { ...this.stroke(), live: true };
      if (corner !== null) return { rect: this.trim(parcels.between(size, corner, keys ? cursor : corner), corner), live: true };
      return draft && { rect: draft };
    }

    // Without the parts that run over other parcels, where that makes it fit.
    trim(rect, from, was = null) { return parcels.trim(this.api.level, this.api.drawn.filter((other) => other !== was), rect, from); }
    stroke() {
      const { base, path, was } = this.drag;
      const { rect, all } = parcels.stroke(this.api.level, base, path);
      return { rect: this.trim(rect, path[0], was), all };
    }

    // Solid when it fits, dashed when it does not. When the pointer has come back
    // in, a faint line shows how far it has been: going on to the other side
    // takes that along again.
    preview() {
      this.plan?.remove();
      this.plan = null;
      for (const [key, node] of this.nodes) node.classList.toggle('picked', this.picked && key === this.last?.join());
      this.spot.style.opacity = this.keys ? 1 : 0;
      this.spot.style.transform = `translate(${(this.cursor % this.size) * 100}px, ${Math.floor(this.cursor / this.size) * 100}px)`;
      this.root.setAttribute('aria-label', this.describe());
      const now = this.plans();
      if (!now) return;
      const { rect, all, live } = now;
      const fit = parcels.check(this.api.level, rect);
      this.plan = svg('g', {},
        all && !parcels.same(all, rect) ? svg('rect', { ...this.box(all, 6), rx: 14, class: 'been' }) : '',
        svg('rect', { ...this.box(rect, 6), rx: 14, class: `plan ${fit === 'fits' ? 'fits' : ''}` }));
      this.root.insertBefore(this.plan, this.clues);
      if (live) this.api.say(`${rect[2]} × ${rect[3]} = ${rect[2] * rect[3]} ${rect[2] * rect[3] === 1 ? 'cell' : 'cells'} · ${fit === 'fits' ? '✓ fits' : this.why(fit, rect)}`);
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

    // Takes the rectangle if it fits. Otherwise it stays as a draft.
    // was: the parcel it was made from, which it takes the place of
    // taken: it was a draft that had been a parcel
    settle(rect, { was = null, taken = false } = {}) {
      const { level, drawn, change, say, sounds } = this.api;
      this.corner = this.drag = this.draft = null;
      this.taken = false;
      this.forget();
      if (was && parcels.same(was, rect)) {
        say('');
        return this.preview();
      }
      const rest = was ? parcels.remove(drawn, was) : drawn;
      const next = parcels.place(level, rest, rect);
      if (next === rest) {
        this.draft = rect;
        this.taken = taken || !!was;
        if (was) change(rest); else this.api.redraw();
        sounds.play('parcels/loose');
        const why = this.why(parcels.check(level, rect), rect);
        return say(`${why[0].toUpperCase()}${why.slice(1)}. Drag on, or tap it to clear`);
      }
      const cells = level.size ** 2 - next.reduce((sum, [, , w, h]) => sum + w * h, 0);
      say(`${cells} ${cells === 1 ? 'cell' : 'cells'} left`);
      this.last = rect;
      change(next, taken);
      if (!this.over) sounds.play('parcels/place');
    }
    // Does a stroke or a tap here go on with the draft? Not from another parcel.
    ofDraft(cell) {
      const { level, drawn } = this.api;
      const { draft, size } = this;
      return !!draft && (parcels.holds(draft, size, cell) || (!parcels.at(level, drawn, cell) && parcels.joins(level, draft, cell)));
    }
    forget() {
      this.last = null;
      this.picked = false;
    }
    // What a tap here makes of the last parcel, or null. It works like a drag from that parcel to here. With the
    // keys only for one that was picked: there the next parcel often begins right beside the last.
    stretched(cell) {
      const { level, drawn } = this.api;
      const was = this.last && drawn.find((rect) => parcels.same(rect, this.last)); // it may be undone since
      if (!was || (!this.picked && (this.keys || !parcels.beside(this.size, was, cell)))) return null;
      const rect = this.trim(parcels.stroke(level, was, [cell]).rect, was[1] * this.size + was[0], was);
      return parcels.check(level, rect) === 'fits' && !parcels.same(rect, was) ? { rect, was } : null;
    }
    // Clears a draft, picks a parcel to stretch or takes it away, or marks a corner and finishes at the
    // other one. Right beside a draft it adds to it.
    tap(cell) {
      const { level, drawn, change, say } = this.api;
      const { size, corner, draft, taken } = this;
      if (corner !== null) {
        const one = parcels.between(size, cell, cell);
        if (cell !== corner || parcels.check(level, one) === 'fits') return this.settle(this.trim(parcels.between(size, corner, cell), corner));
        this.corner = null;
        say('');
        return this.preview();
      }
      if (draft) {
        const mine = this.ofDraft(cell);
        this.draft = null;
        this.taken = false;
        if (parcels.holds(draft, size, cell)) {
          say('Cleared');
          return this.api.redraw();
        }
        if (mine) return this.settle(this.trim(parcels.stroke(level, draft, [cell]).rect, cell), { taken });
      }
      const there = parcels.at(level, drawn, cell);
      if (there && !(this.picked && parcels.same(there, this.last))) {
        this.last = there;
        this.picked = true;
        this.extra.replaceChildren();
        this.api.redraw();
        this.api.sounds.play('parcels/grow');
        return say(this.keys ? 'Enter on a cell stretches it to there, on it again takes it away' : 'Tap a cell to stretch it to there, or tap it again to take it away');
      }
      if (there) {
        this.forget();
        say('Parcel taken away');
        this.api.sounds.play('parcels/away');
        return change(parcels.remove(drawn, there));
      }
      const grown = this.stretched(cell);
      if (grown) return this.settle(grown.rect, { was: grown.was });
      this.forget();
      this.corner = cell;
      this.extra.replaceChildren();
      this.api.redraw();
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
      if (e.button !== 0 || this.over || this.drag) return; // one finger at a time
      this.root.setPointerCapture(e.pointerId);
      if (this.keys) this.corner = null;
      this.keys = false;
      const cell = this.cell(e);
      this.drag = { id: e.pointerId, path: [cell], base: null, moved: false };
      this.preview();
    }
    // Goes on with what is under the pointer: the draft, or a parcel drawn before.
    grab(cell) {
      const { level, drawn } = this.api;
      if (this.ofDraft(cell)) return { base: this.draft, taken: this.taken };
      const was = parcels.at(level, drawn, cell);
      return was ? { base: was, was } : { base: null };
    }
    move(e) {
      const { drag } = this;
      if (!drag || e.pointerId !== drag.id) return;
      const to = this.cell(e);
      if (to === drag.path.at(-1)) return;
      if (!drag.moved) {
        this.extra.replaceChildren();
        const from = this.corner === null ? this.grab(drag.path[0]) : { base: null };
        Object.assign(drag, { moved: true, ...from, before: { draft: this.draft, taken: this.taken } });
        this.corner = this.draft = null;
        this.taken = false;
        this.forget();
      }
      drag.path.push(to);
      const area = this.area;
      this.preview();
      if (this.area !== area) this.api.sounds.play('parcels/grow', Math.min(12, this.area - 1));
    }
    // Of what is being drawn, in cells.
    get area() {
      const { rect } = this.plans() || {};
      return rect ? rect[2] * rect[3] : 0;
    }
    up() {
      const { drag } = this;
      if (!drag) return;
      this.cursor = drag.path.at(-1);
      if (drag.moved) return this.settle(this.stroke().rect, drag);
      this.drag = null;
      this.tap(this.cursor);
    }

    onKey(key) {
      if (key === 'Backspace' && this.taken) return false; // Undo: it brings the parcel back
      if ((key === 'Backspace' || key === 'Escape') && (this.corner !== null || this.draft || (this.picked && key === 'Escape'))) {
        this.cancel();
        this.api.redraw();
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
    // The stroke was cut short: everything is as it was before it.
    letGo() {
      if (!this.drag) return;
      const { before } = this.drag;
      this.drag = null;
      Object.assign(this, before);
      if (before) this.api.say('');
      this.preview();
    }
    // A draft is kept with the board, for the next time it is shown.
    get kept() { return this.draft && { draft: this.draft, taken: this.taken }; }
    // Drops what is not finished. True if that was all there is to take back.
    get unfinished() { return this.corner !== null || !!this.draft; }
    cancel() {
      const only = this.unfinished && !this.taken;
      this.taken = false;
      this.drag = this.corner = this.draft = null;
      this.forget();
      this.preview();
      return only;
    }
    focus() { this.root.focus({ preventScroll: true }); }
    remove() { this.root.remove(); }
  }

  BT.levelGame({
    id: 'parcels',
    label: 'Parcels',
    help: () => 'One parcel per clue: 6 is six cells, ? any size. The frame is its shape, dashed means any',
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
