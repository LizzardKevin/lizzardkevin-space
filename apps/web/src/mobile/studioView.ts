export type View = { yaw: number; pitch: number };
export const centre: View = { yaw: 0, pitch: 0 };
const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value));
export function combineView(hand: View, tilt: View): View {
  return { yaw: clamp(hand.yaw + tilt.yaw, 64), pitch: clamp(hand.pitch + tilt.pitch, 19) };
}

export function draggedView(initial: View, dx: number, dy: number, width: number, height: number): View {
  const span = Math.min(width, height);
  return combineView(initial, { yaw: -dx * 152 / span, pitch: dy * 78 / span });
}

// A single owner from pointer-down to release. Moving the cabinet must never
// activate the button, record or speaker under the finger on release.
export function beginTurn(canvas: HTMLCanvasElement, start: PointerEvent, initial: View,
  move: (view: View) => void, tap: () => void, finish?: () => void) {
  if (!start.isPrimary || start.button !== 0) return false;
  const { pointerId, clientX, clientY } = start;
  const { width, height } = canvas.getBoundingClientRect();
  let dragged = false;
  const update = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    const dx = event.clientX - clientX, dy = event.clientY - clientY;
    if (!dragged && Math.hypot(dx, dy) < 6) return;
    dragged = true;
    move(draggedView(initial, dx, dy, width, height));
  };
  const release = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    canvas.removeEventListener("pointermove", update);
    canvas.removeEventListener("pointerup", release);
    canvas.removeEventListener("pointercancel", release);
    canvas.removeEventListener("lostpointercapture", release);
    if (event.type === "pointerup") {
      update(event);
      if (!dragged) tap();
    }
    finish?.();
  };
  canvas.setPointerCapture(pointerId);
  canvas.addEventListener("pointermove", update);
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("lostpointercapture", release);
  return true;
}

// The shelf and the sandbox receive only these small camera offsets.
export function createView() {
  const listeners = new Set<(hand: View, tilt: View) => void>();
  let hand = centre, tilt = centre;
  const notify = () => { for (const fn of listeners) fn(hand, tilt); };
  return {
    get hand() { return hand; },
    setHand(value: View) { hand = value; notify(); },
    setTilt(value: View) { tilt = value; notify(); },
    subscribe(fn: (hand: View, tilt: View) => void) {
      listeners.add(fn);
      fn(hand, tilt);
      return () => { listeners.delete(fn); };
    },
  };
}

export type StudioView = ReturnType<typeof createView>;

const radians = Math.PI / 180;
type Vector = [number, number, number];
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// W3C intrinsic Z-X'-Y'' rotations. Project the new screen normal onto the
// initial phone axes so the resting grip, compass wrap and landscape all work.
export function orientationAxes(alpha: number, beta: number, gamma: number) {
  const a = alpha * radians, b = beta * radians, g = gamma * radians;
  const ca = Math.cos(a), cb = Math.cos(b), cg = Math.cos(g);
  const sa = Math.sin(a), sb = Math.sin(b), sg = Math.sin(g);
  return {
    right: [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg] as Vector,
    up: [-sa * cb, ca * cb, sb] as Vector,
    normal: [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg] as Vector,
  };
}

export function relativeTilt(origin: ReturnType<typeof orientationAxes>, current: ReturnType<typeof orientationAxes>, angle: number): View {
  const x = dot(origin.right, current.normal), y = dot(origin.up, current.normal);
  const c = Math.cos(angle * radians), s = Math.sin(angle * radians);
  return {
    yaw: clamp((x * c - y * s) * 79, 22),
    pitch: clamp(-(x * s + y * c) * 59, 13),
  };
}
