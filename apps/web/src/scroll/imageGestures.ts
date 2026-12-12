type Point = { x: number; y: number };
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Keep the chosen drawing detail under the fingers while zooming. */
export function bindImageGestures(image: HTMLImageElement, step: (direction: number) => void) {
  const touches = new Map<number, Point>();
  let start: Point | null = null,
    lastTap: Point | null = null,
    time = 0;
  let scale = 1,
    x = 0,
    y = 0;
  function apply(next: number, anchor: Point, delta: Point = { x: 0, y: 0 }) {
    const frame = image.parentElement!.getBoundingClientRect();
    const zoom = clamp(next, 1, 5);
    const move = (offset: number, focus: number, size: number, shift: number) => {
      const extent = size * (zoom - 1);
      return clamp(focus - ((focus - offset) * zoom) / scale + shift, -extent, 0);
    };
    x = move(x, anchor.x - frame.left, frame.width, delta.x);
    y = move(y, anchor.y - frame.top, frame.height, delta.y);
    scale = zoom;
    image.style.transform = zoom === 1 ? "none" : `translate3d(${x}px,${y}px,0) scale(${scale})`;
    image.dataset.zoom = zoom > 1 ? "in" : "out";
  }
  const point = (event: PointerEvent) => ({ x: event.clientX, y: event.clientY });
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    image.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, point(e));
    start = touches.size === 1 ? point(e) : null;
    if (!start) lastTap = null;
  };
  const move = (e: PointerEvent) => {
    const previous = touches.get(e.pointerId);
    if (!previous) return;
    const current = point(e);
    touches.set(e.pointerId, current);
    const other = [...touches].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const a = midpoint(previous, other),
        b = midpoint(current, other);
      apply((scale * gap(current, other)) / Math.max(1, gap(previous, other)), a, {
        x: b.x - a.x,
        y: b.y - a.y,
      });
    } else if (scale > 1) {
      apply(scale, previous, { x: current.x - previous.x, y: current.y - previous.y });
    }
  };
  const up = (e: PointerEvent) => {
    if (!touches.delete(e.pointerId) || !start || touches.size !== 0) return;
    const end = point(e),
      dx = end.x - start.x,
      dy = end.y - start.y;
    if (scale === 1 && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      step(dx < 0 ? 1 : -1);
      lastTap = null;
    } else if (gap(end, start) < 9) {
      if (lastTap && e.timeStamp - time < 340 && gap(lastTap, end) < 26) {
        apply(scale > 1 ? 1 : 2.6, end);
        lastTap = null;
      } else {
        lastTap = end;
        time = e.timeStamp;
      }
    }
    start = null;
  };
  const cancel = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    start = null;
  };
  const wheel = (e: WheelEvent) => {
    if (e.deltaY) apply(scale * Math.exp(-e.deltaY * 0.0018), { x: e.clientX, y: e.clientY });
  };
  const reset = () => apply(1, { x: 0, y: 0 });
  image.addEventListener("pointerdown", down);
  image.addEventListener("pointermove", move);
  image.addEventListener("pointerup", up);
  image.addEventListener("pointercancel", cancel);
  image.addEventListener("wheel", wheel, { passive: true });
  window.addEventListener("resize", reset);
  return () => {
    image.removeEventListener("pointerdown", down);
    image.removeEventListener("pointermove", move);
    image.removeEventListener("pointerup", up);
    image.removeEventListener("pointercancel", cancel);
    image.removeEventListener("wheel", wheel);
    window.removeEventListener("resize", reset);
  };
}
