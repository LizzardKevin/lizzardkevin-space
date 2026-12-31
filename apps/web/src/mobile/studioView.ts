export type View = { yaw: number; pitch: number; zoom?: number; panX?: number; panY?: number };
export const centre: View = { yaw: 0, pitch: 0 };
const yawLimit = 64, pitchLimit = 19, minZoom = .7, maxZoom = 4.6;
const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value));

// Tilt cannot push past the stops. A hand can, and the preview and live
// camera must both see that extra travel until the hand settles.
function withTilt(hand: number, tilt: number, limit: number) {
  const base = clamp(hand, limit);
  return clamp(base + tilt, limit) + (hand - base);
}
export function combineView(hand: View, tilt: View): View {
  return { yaw: withTilt(hand.yaw, tilt.yaw, yawLimit), pitch: withTilt(hand.pitch, tilt.pitch, pitchLimit) };
}

// The slope starts at one and approaches zero. Catching a return in flight
// starts at the visible position and leaves the full inward stroke available.
function pull(value: number, start: number, low: number, high: number, reach: number) {
  const sign = value < low ? -1 : 1;
  const edge = sign < 0 ? low : high;
  const held = Math.max(0, (start - edge) * sign);
  const extra = (value - edge) * sign - held;
  if (extra <= 0) return value;
  const room = Math.max(0, reach - held);
  return edge + sign * (held + extra * room / (room + extra));
}

type Size = { width: number; height: number };
type Focus = { x: number; y: number; distance: number };

// Pan in screen fractions. At 1x the travel is a fraction of the short
// edge. For close-ups, follow the projected cabinet, which is narrowest
// when seen end-on (+60°) and shortest when facing the ports (-30°).
function panBounds(zoom: number, yaw: number, { width, height }: Size) {
  const span = Math.min(width, height);
  const base = .42 * Math.min(1, zoom);
  // Near-square tablets crop both axes at once. Reserve the corner margin.
  const extra = Math.max(0, zoom - 1) * Math.min(1, .75 * Math.max(width, height) / span);
  const side = Math.min(1, Math.max(0, yaw / 60));
  const front = Math.min(1, Math.max(0, -yaw / 30));
  return {
    x: (base + extra * (.24 - .17 * side)) * span / width,
    y: (base + extra * (.27 - .10 * front)) * span / height,
  };
}

// An ellipse keeps diagonal pans from exposing an empty corner. Both axes
// slow together, so an outward stroke continues in the fingers' direction.
type Bounds = ReturnType<typeof panBounds>;
const radius = (x: number, y: number, bounds: Bounds) => Math.hypot(x / bounds.x, y / bounds.y);
function fitPan(x: number, y: number, bounds: Bounds, held = 1, elastic = false) {
  const length = radius(x, y, bounds);
  if (length <= Math.max(1, held) + 1e-9) return { panX: x, panY: y };
  const reach = elastic ? .12 / Math.max(bounds.x, bounds.y) : 0;
  const scale = pull(length, held, 0, 1, reach) / length;
  return { panX: x * scale, panY: y * scale };
}

export function draggedView(initial: View, dx: number, dy: number, width: number, height: number): View {
  const span = Math.max(1, Math.min(width, height));
  const { yaw, pitch } = initial;
  const next = {
    ...initial,
    // Keep the outermost angle within half a frame of the 8° preview sheet.
    yaw: pull(yaw - dx * 152 / span, yaw, -yawLimit, yawLimit, 3.95),
    pitch: pull(pitch + dy * 78 / span, pitch, -pitchLimit, pitchLimit, 5),
  };
  if (initial.zoom && initial.zoom > 1 && next.yaw !== yaw && (initial.panX || initial.panY)) {
    const { panX: x = 0, panY: y = 0 } = initial;
    const before = panBounds(initial.zoom, yaw, { width, height });
    const after = panBounds(initial.zoom, next.yaw, { width, height });
    return { ...next, ...fitPan(x, y, after, radius(x, y, before)) };
  }
  return next;
}

export function pinchedView(initial: View, from: Focus, to: Focus, size: Size): View {
  const { zoom: old = 1, panX = 0, panY = 0 } = initial;
  const raw = old * to.distance / from.distance;
  const zoom = pull(raw, old, minZoom, maxZoom, raw < minZoom ? .18 : .9);
  const scale = zoom / old;
  const start = panBounds(old, initial.yaw, size), end = panBounds(zoom, initial.yaw, size);
  const x = to.x - (from.x - panX) * scale, y = to.y - (from.y - panY) * scale;
  return { ...initial, zoom, ...fitPan(x, y, end, radius(panX, panY, start), true) };
}

export function settledView(hand: View, size: Size, focus?: Focus): View {
  const { zoom: old = 1, panX: x = 0, panY: y = 0 } = hand;
  const yaw = clamp(hand.yaw, yawLimit), pitch = clamp(hand.pitch, pitchLimit);
  const zoom = Math.max(minZoom, Math.min(maxZoom, old));
  const limit = panBounds(zoom, yaw, size);
  // Return around the fingers' last midpoint, never around the screen centre.
  const scale = zoom / old - 1;
  const { panX, panY } = fitPan(x + (x - (focus?.x ?? 0)) * scale, y + (y - (focus?.y ?? 0)) * scale, limit);
  if (yaw === hand.yaw && pitch === hand.pitch && zoom === old && panX === x && panY === y) return hand;
  if (zoom === old && panX === x && panY === y) return { ...hand, yaw, pitch };
  return { yaw, pitch, zoom, panX, panY };
}

// Drawer framing is a projection about the screen centre. It never changes
// the user's orbit, pinch or pan, even if the drawer is closed mid-motion.
export type Framing = { scale: number; y: number; bottom: number };
export const fullFrame: Framing = { scale: 1, y: 0, bottom: 0 };

export function framedView(hand: View, { scale, y }: Framing): View {
  if (scale === 1 && !y) return hand;
  return { ...hand, zoom: (hand.zoom ?? 1) * scale, panX: (hand.panX ?? 0) * scale, panY: (hand.panY ?? 0) * scale + y };
}

type Listener = (hand: View, tilt: View, framingOnly: boolean) => void;
export function createView() {
  const listeners = new Set<Listener>();
  let hand = centre, tilt = centre, frame = fullFrame;
  const notify = (framingOnly = false) => { for (const fn of listeners) fn(hand, tilt, framingOnly); };
  return {
    get hand() { return hand; },
    get frame() { return frame; },
    get pose() { return framedView(hand, frame); },
    setFrame(value: Framing) { frame = value; notify(true); },
    get tilt() { return tilt; },
    setHand(value: View) { hand = value; notify(); },
    setTilt(value: View) { tilt = value; notify(); },
    subscribe(fn: Listener) {
      listeners.add(fn);
      fn(hand, tilt, false);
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
