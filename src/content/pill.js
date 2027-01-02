// A small button that floats next to the chat's own buttons at the top right,
// such as "Closed · Reopen". It fades away by itself after a few seconds, and
// waits while the pointer is on it. With `stay` it is there until hide(). One at
// a time.
(function (BT) {
  const STAY_MS = 6000;
  const GAP = 10;
  const HEIGHT = 32;
  const NEAR = 320; // from the last button to the first one of the same group
  const TOP = 72; // buttons that start above this line are the chat's header

  const CSS = `
    :host {
      all: initial; position: fixed; z-index: 2147483647; font: 13px/1 system-ui, sans-serif;
      --bg: #fff; --text: #1f2328; --soft: #5c646d; --focus: #1f6bd0; --edge: #0000001f; --over: #f0f1f4;
    }
    button {
      display: flex; align-items: center; gap: 8px; height: ${HEIGHT}px; padding: 0 13px; border: 1px solid var(--edge); border-radius: 99px;
      background: var(--bg); color: var(--text); box-shadow: 0 4px 16px #00000026; font: inherit; cursor: pointer; white-space: nowrap;
      transition: transform .18s cubic-bezier(.3, 1.35, .5, 1);
    }
    button:hover { background: var(--over); } button:active { transform: scale(.96); }
    button:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
    span { color: var(--soft); } b { font-weight: 650; }
    @media (prefers-color-scheme: dark) {
      :host { --bg: #202225; --text: #e8e8ea; --soft: #aeb2b9; --focus: #8ab4ff; --edge: #ffffff2b; --over: #303338; }
    }
    @media (prefers-reduced-motion: reduce) { button { transition: none; } }`;

  // Where the pill goes: left of the header's own buttons on the right, or under
  // them when there is no room. Pure, for the tests.
  //   buttons: rects of what is there; pill: { width, height }
  function spot(buttons, pill, view) {
    const header = buttons.filter((b) => b.width && b.height && b.top >= 0 && b.top < TOP && b.height < TOP && b.right <= view.width);
    // The chat may end before the window does, e.g. next to a panel on the right.
    const end = Math.max(0, ...header.map((b) => b.right));
    if (end < view.width / 3) return { top: 12, right: 16 }; // only a sidebar's
    const mine = header.filter((b) => b.left > Math.max(end - NEAR, view.width / 4));
    if (!mine.length) return { top: 12, right: 16 };
    const left = Math.min(...mine.map((b) => b.left));
    const top = Math.min(...mine.map((b) => b.top));
    const bottom = Math.max(...mine.map((b) => b.bottom));
    if (left - GAP - pill.width > view.width / 3) {
      return { top: Math.max(4, Math.round((top + bottom - pill.height) / 2)), right: Math.round(view.width - left + GAP) };
    }
    return { top: Math.round(bottom + GAP), right: Math.max(16, Math.round(view.width - end)) };
  }

  let shown = null;
  function hide() {
    if (!shown) return;
    const { host, timer, follow } = shown;
    shown = null;
    clearTimeout(timer);
    clearInterval(follow);
    host.style.pointerEvents = 'none';
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return host.remove();
    host.animate([{}, { opacity: 0, transform: 'translateY(-4px)' }], { duration: 320, easing: 'ease-in', fill: 'forwards' });
    setTimeout(() => host.remove(), 320);
  }

  // text: what happened; action: what the button does
  function show({ text, action, onAction, stay = false }) {
    hide();
    const host = document.createElement('div');
    host.id = 'braintease-pill';
    host.attachShadow({ mode: 'open' }).innerHTML = `<style>${CSS}</style><button type="button"><span></span><b></b></button>`;
    const button = host.shadowRoot.querySelector('button');
    button.querySelector('span').textContent = text;
    button.querySelector('b').textContent = action;
    button.onclick = (e) => { e.stopPropagation(); hide(); onAction(); };
    document.documentElement.append(host);
    const { offsetWidth: width } = button;
    const place = () => {
      const buttons = [...document.querySelectorAll('button, a, [role="button"]')].map((b) => b.getBoundingClientRect());
      const { top, right } = spot(buttons, { width, height: HEIGHT }, { width: innerWidth, height: innerHeight });
      Object.assign(host.style, { top: `${top}px`, right: `${right}px` });
    };
    place();
    const now = shown = { host, timer: null, stay };
    // A page that is still loading gets its own buttons later.
    if (stay) now.follow = setInterval(place, 1000);
    const wait = () => {
      clearTimeout(now.timer);
      if (!stay) now.timer = setTimeout(() => { if (shown === now) hide(); }, STAY_MS);
    };
    host.onpointerenter = () => clearTimeout(now.timer);
    host.onpointerleave = wait;
    wait();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      host.animate([{ opacity: 0, transform: 'translateY(-8px) scale(.92)' }, {}], { duration: 360, easing: 'cubic-bezier(.2, 1.3, .4, 1)' });
    }
  }

  BT.pill = { show, hide, spot, STAY_MS, get stays() { return !!shown?.stay; } };
})(globalThis.BrainTease = globalThis.BrainTease || {});
