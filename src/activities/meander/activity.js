(function (BT) {
  const { svg, meander } = BT;
  const SPRING = 'cubic-bezier(.3, 1.35, .5, 1)';

  class View {
    constructor(space, api) {
      this.api = api;
      const { size, stones, walls } = api.level;
      this.size = size;
      this.stroke = null; // { joined, last: [x, y], bad } while the pointer is down
      this.links = []; // one per step of the path drawn so far

      const cells = Array.from({ length: size * size }, (_, i) => i);
      this.water = cells.map((i) => svg('rect', { ...this.box(i, 4), rx: 14, class: 'water' }));
      this.trail = svg('g');
      this.under = svg('g'); // below the stones
      this.extra = svg('g');
      this.stones = stones.map((cell, i) => {
        const [x, y] = this.middle(cell);
        return svg('g', { class: 'stone', transform: `translate(${x} ${y})` },
          svg('g', {}, svg('rect', { x: -31, y: -29, width: 62, height: 58, rx: 25 }), svg('text', {}, String(i + 1))));
      });
      this.head = svg('g', { class: 'head' }, svg('circle', { r: 27 }), svg('circle', { r: 9, class: 'eye' }));
      this.root = svg('svg', { viewBox: `0 0 ${size * 100} ${size * 100}`, class: 'level-board meander', tabindex: 0, role: 'application' },
        ...cells.map((i) => svg('rect', { ...this.box(i, 4), rx: 14, class: 'tile' })), ...this.water,
        this.trail, this.under, this.head, ...this.stones,
        ...walls.map(([a, b]) => this.wall(Math.min(a, b), Math.max(a, b))), this.extra);
      this.root.onpointerdown = (e) => this.down(e);
      this.root.onpointermove = (e) => this.move(e);
      this.root.onpointerup = this.root.onpointercancel = () => this.cancel();
      space.append(this.root);
    }

    middle(cell) { return [(cell % this.size) * 100 + 50, Math.floor(cell / this.size) * 100 + 50]; }
    box(cell, gap) {
      const [x, y] = this.middle(cell);
      return { x: x - 50 + gap, y: y - 50 + gap, width: 100 - 2 * gap, height: 100 - 2 * gap };
    }
    // A fence between two cells: a thick bar with posts.
    wall(a, b) {
      const [x, y] = this.middle(a);
      const upright = b === a + 1;
      return svg('g', { class: 'wall', transform: `translate(${upright ? x + 50 : x} ${upright ? y : y + 50}) rotate(${upright ? 90 : 0})` },
        svg('rect', { x: -50, y: -7, width: 100, height: 14, rx: 7 }),
        ...[-34, 0, 34].map((at) => svg('circle', { cx: at, r: 3 })));
    }

    // The path is a chain of links. Only the part that changed is touched, so a
    // new link can grow out of the one before while the finger moves on.
    draw(marks) {
      const { level, drawn: path } = this.api;
      let same = 0;
      while (same < this.links.length && this.links[same].cell === path[same + 1]) same++;
      for (const { node } of this.links.splice(same)) node.remove();
      for (let i = same + 1; i < path.length; i++) {
        const [x, y] = this.middle(path[i - 1]);
        const turn = { 1: 0, [this.size]: 90, [-1]: 180, [-this.size]: 270 }[path[i] - path[i - 1]];
        const node = svg('g', { transform: `translate(${x} ${y}) rotate(${turn})` },
          svg('rect', { x: -18, y: -18, width: 136, height: 36, rx: 18, class: 'link' }));
        this.trail.append(node);
        this.links.push({ cell: path[i], node });
      }
      this.water.forEach((node, i) => node.classList.toggle('on', path.includes(i)));
      this.stones.forEach((node, i) => node.classList.toggle('passed', path.includes(level.stones[i])));
      const [x, y] = this.middle(path[path.length - 1]);
      this.head.style.transform = `translate(${x}px, ${y}px)`;
      this.under.replaceChildren();
      this.extra.replaceChildren(...(marks ? this.marks(marks) : []));
      const next = meander.nextNumber(level, path);
      const at = path[path.length - 1];
      this.root.setAttribute('aria-label', `Path at row ${Math.floor(at / this.size) + 1}, column ${(at % this.size) + 1}. ${next ? `Next number ${next}.` : ''} Arrow keys draw.`);
    }

    // Hint: the part that went wrong, crossed out, and a ring on the next cell.
    marks({ removed, next }) {
      const out = [];
      if (removed.length) {
        this.under.append(svg('polyline', { points: removed.map((c) => this.middle(c).join()).join(' '), class: 'mistake' }));
        const [x, y] = this.middle(removed[1]);
        out.push(svg('path', { d: `M${x - 17} ${y - 17}l34 34m0 -34l-34 34`, class: 'cross' }));
      }
      out.push(svg('rect', { ...this.box(next, 9), rx: 18, class: 'ring' }));
      return out;
    }

    point(e) {
      const { left, top, width } = this.root.getBoundingClientRect();
      return [(e.clientX - left) / width * this.size, (e.clientY - top) / width * this.size];
    }
    down(e) {
      if (e.button !== 0 || this.over) return;
      this.root.setPointerCapture(e.pointerId);
      const at = this.point(e);
      this.stroke = { joined: false, last: at, bad: null };
      this.visit(at, true);
    }
    // A fast finger skips cells, so walk the line from the last point to this one.
    move(e) {
      if (!this.stroke) return;
      for (const event of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
        const [x0, y0] = this.stroke.last;
        const [x1, y1] = this.point(event);
        const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 8);
        for (let i = 1; i <= steps && this.stroke; i++) this.visit([x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps]);
        if (!this.stroke) return;
        this.stroke.last = [x1, y1];
      }
    }
    visit([x, y], pressed = false) {
      if (x < 0 || y < 0 || x >= this.size || y >= this.size) return;
      const cell = Math.floor(y) * this.size + Math.floor(x);
      const path = this.api.drawn;
      const on = path.indexOf(cell);
      // Back one cell at once, but further back only through the middle of a
      // cell: brushing an old part of the path must not wipe it out.
      const edge = Math.max(Math.abs(x % 1 - 0.5), Math.abs(y % 1 - 0.5)) > 0.25;
      if (!pressed && on >= 0 && on < path.length - 2 && edge) return;
      this.go(cell);
    }
    go(cell) {
      const { level, drawn } = this.api;
      const { path, why } = meander.reach(level, drawn, cell);
      if (path !== drawn) {
        const joined = !!this.stroke?.joined;
        if (this.stroke) Object.assign(this.stroke, { joined: true, bad: null });
        const before = meander.nextNumber(level, drawn);
        this.tell(path);
        this.api.change(path, joined);
        if (!this.over) this.sound(path, path.length < drawn.length ? 'back' : meander.nextNumber(level, path) !== before ? 'number' : 'cell');
      } else if (why && this.stroke?.bad !== cell) {
        if (this.stroke) this.stroke.bad = cell;
        this.refuse(why, cell);
      }
    }
    // The notes climb as the board fills up: two octaves from the first cell to the last.
    sound(path, what) {
      const step = Math.round(10 * path.length / this.size ** 2);
      this.api.sounds.play(`meander/${what}`, BT.Sounds.scale(step));
    }
    tell(path) {
      const { level, say } = this.api;
      const empty = level.size ** 2 - path.length;
      const next = meander.nextNumber(level, path);
      const cells = empty === 1 ? '1 cell' : `${empty} cells`;
      say(next ? `Next stop ${next} · ${cells} to fill` : `${level.stones.length} has to come last: ${cells} still empty`);
    }
    refuse(why, cell) {
      const { level, drawn, say, sounds } = this.api;
      const next = meander.nextNumber(level, drawn);
      const text = {
        wall: 'A fence is in the way',
        order: `${next} comes before ${level.stones.indexOf(cell) + 1}`,
        end: `${level.stones.length} is the end of the path: go back to fill the rest`,
        far: 'Draw on from the end of the path, one cell at a time',
        used: 'Already filled'
      }[why];
      say(text, 'bad');
      if (why === 'far') return;
      sounds.play('meander/wrong');
      if (BT.calm()) return;
      // A nudge against whatever is in the way.
      const [x0, y0] = this.middle(drawn[drawn.length - 1]);
      const [x1, y1] = this.middle(cell);
      this.head.animate([{}, { transform: `translate(${x0 + (x1 - x0) * 0.14}px, ${y0 + (y1 - y0) * 0.14}px)` }, {}], { duration: 200, easing: 'ease-out' });
    }

    onKey(key) {
      const { drawn } = this.api;
      const head = drawn[drawn.length - 1];
      const to = head + { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -this.size, ArrowDown: this.size }[key];
      if (Number.isNaN(to)) return false;
      if (to < 0 || to >= this.size ** 2 || !meander.beside(this.size, head, to)) return true;
      const on = drawn.indexOf(to);
      if (on >= 0 && on !== drawn.length - 2) this.refuse('used', to); else this.go(to);
      return true;
    }

    // Light runs down the river, and each stone hops as it passes.
    celebrate() {
      this.over = true;
      this.cancel();
      this.root.classList.add('done');
      if (BT.calm()) return;
      const { level, drawn } = this.api;
      const step = 500 / drawn.length;
      this.links.forEach(({ node }, i) => node.firstChild.animate([{}, { opacity: 0.35 }, {}], { duration: 300, delay: i * step }));
      this.stones.forEach((node, i) => node.firstChild.animate([{}, { transform: 'scale(1.25)' }, {}],
        { duration: 340, delay: drawn.indexOf(level.stones[i]) * step, easing: SPRING }));
    }
    cancel() { this.stroke = null; }
    focus() { this.root.focus({ preventScroll: true }); }
    remove() { this.root.remove(); }
  }

  BT.levelGame({
    id: 'meander',
    label: 'Meander',
    help: (level) => `Draw one path from 1 to ${level.stones.length} that fills every cell${level.walls.length ? ' and crosses no fence' : ''}`,
    start: (level) => [level.stones[0]],
    begun: (_level, path) => path.length > 1,
    solved: meander.solved,
    hint(level, path) {
      const { path: kept, removed, next } = meander.hint(level, path);
      return {
        drawn: removed.length ? kept : path,
        marks: { removed, next },
        text: removed.length ? 'It went wrong at the cross. Go to the ring instead' : 'So far so good. Go to the ring next'
      };
    },
    View
  });
})(globalThis.BrainTease);
