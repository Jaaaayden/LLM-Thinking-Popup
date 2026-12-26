// Where the card sits. Pure: rects are { left, top, width, height } in pixels.
// A place is stored as distances from the nearest edges, so that a card left in
// the bottom right corner is still there in a window of another size.
(function (BT) {
  const MIN = { width: 280, height: 300 };
  const DEFAULT_PLACE = { edgeX: 'right', x: 16, edgeY: 'bottom', y: 120, width: 360, height: 520 };
  const between = (n, low, high) => Math.max(low, Math.min(n, Math.max(low, high)));

  function clamp(rect, view) {
    const width = between(rect.width, Math.min(MIN.width, view.width), view.width);
    const height = between(rect.height, Math.min(MIN.height, view.height), view.height);
    return {
      width,
      height,
      left: between(rect.left, 0, view.width - width),
      top: between(rect.top, 0, view.height - height)
    };
  }

  // corner is two letters: t or b, then l or r.
  function resize(rect, corner, dx, dy, view) {
    const fromLeft = corner[1] === 'l';
    const fromTop = corner[0] === 't';
    const right = rect.left + rect.width;
    const bottom = rect.top + rect.height;
    const maxWidth = fromLeft ? right : view.width - rect.left;
    const maxHeight = fromTop ? bottom : view.height - rect.top;
    const width = between(rect.width + (fromLeft ? -dx : dx), MIN.width, maxWidth);
    const height = between(rect.height + (fromTop ? -dy : dy), MIN.height, maxHeight);
    return { width, height, left: fromLeft ? right - width : rect.left, top: fromTop ? bottom - height : rect.top };
  }

  function toPlace(rect, view) {
    const right = view.width - rect.left - rect.width;
    const bottom = view.height - rect.top - rect.height;
    return {
      ...(right < rect.left ? { edgeX: 'right', x: right } : { edgeX: 'left', x: rect.left }),
      ...(bottom < rect.top ? { edgeY: 'bottom', y: bottom } : { edgeY: 'top', y: rect.top }),
      width: rect.width,
      height: rect.height
    };
  }

  function fromPlace(place, view) {
    const { edgeX, x, edgeY, y, width, height } = { ...DEFAULT_PLACE, ...place };
    return clamp({
      width,
      height,
      left: edgeX === 'left' ? x : view.width - width - x,
      top: edgeY === 'top' ? y : view.height - height - y
    }, view);
  }

  BT.cardRect = { MIN, DEFAULT_PLACE, clamp, resize, toPlace, fromPlace };
})(globalThis.BrainTease = globalThis.BrainTease || {});
