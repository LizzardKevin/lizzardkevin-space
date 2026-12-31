export type GalleryArrival = {
  onFirstFrame(): (() => void) | undefined;
  onMovementReady(): void;
  onLiveFrame(): void;
  onError(error: unknown): void;
};

export const PASSAGE_MS = 2110;
export const CORRIDOR_MOVEMENT = .52;
export const CORRIDOR_LOCK = 0.865;
export const CORRIDOR_DEPTH_COMPRESSION = .36;

export function easePassage(start: number, end: number, value: number) {
  const p = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return p * p * (3 - 2 * p);
}

/** The wall at the far end finds its place first. The last course seats with a single impact. */
export function planCorridorFlight(x: number, y: number, depth: number, index: number, aspect: number) {
  const seed = (n: number) => {
    const sample = Math.sin((index + 1) * 91.847 + n * 28.131) * 17374.326;
    return sample - Math.floor(sample);
  };
  const angle = Math.atan2(y, x) + (seed(0) - .5) * 2.35 + (index % 5 === 0 ? Math.PI : 0);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const edge = 1 / Math.max(Math.abs(dx) / aspect, Math.abs(dy));
  const distance = edge + 0.55 + seed(1) * 0.6;
  const front = 1 - depth;
  return {
    start: 0.16 * seed(2) + 0.16 * front,
    end: Math.min(CORRIDOR_LOCK, 0.51 + front * 0.48 + 0.11 * seed(3)),
    dx: dx * distance - x,
    dy: dy * distance - y,
    bend: (seed(4) - .5) * 1.08,
    approach: .12 + .42 * seed(5),
    pitch: (seed(6) - .5) * 4.6,
    yaw: (seed(7) - .5) * 4.6,
    roll: (seed(8) - .5) * 3.3,
  };
}

export function sampleCorridorFlight(plan: ReturnType<typeof planCorridorFlight>, time: number) {
  const t = Math.max(0, Math.min(1, (time - plan.start) / (plan.end - plan.start)));
  // Preserve the incoming speed but arrive with zero velocity, including the last few near panels.
  const tail = Math.min(1, (1 - t) / .19);
  const left = (1 - t) * tail * (2 - tail);
  const drift = left * (.09 + left * (.38 + .53 * left));
  const bank = plan.bend * Math.sin(t * Math.PI) * left * left;
  const turn = left * (1.6 - .6 * left);
  return {
    x: plan.dx * drift - plan.dy * bank,
    y: plan.dy * drift + plan.dx * bank,
    depth: 1 - plan.approach * left,
    pitch: plan.pitch * turn,
    yaw: plan.yaw * turn,
    roll: plan.roll * drift,
    focus: (1 - easePassage(.12, .92, t)) * (.72 + plan.approach * .55),
    visibility: easePassage(0, .23, t),
    turn,
  };
}
