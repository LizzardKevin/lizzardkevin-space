import type { Camera, Matrix4, Object3D, Vector3 } from "three";

export const START_LOBBY_INTRO_WIPE_MS = 390;
export const START_LOBBY_INTRO_SETTLE_HOLD_MS = 240;

const SPACE_LETTER_COUNT = 5;
const LETTER_PIECE_COUNT = 7;
const FIRST_FLIGHT_MS = 40;
const LETTER_STAGGER_MS = 40;
const PIECE_STAGGER_MS = 44;
const MIN_FLIGHT_MS = 1510;
const FLIGHT_VARIANCE_STEP_MS = 40;
const ENTRY_EDGE = 1.34;
const APPROACH_END = 0.80;
const REBOUND_SCREEN_HEIGHT = 0.012;
const REBOUND_DISTANCE_RATIO = 0.012;
const END_CONTROL_DISTANCE = 0.18;

export const START_LOBBY_INTRO_TOTAL_MS =
  FIRST_FLIGHT_MS + (SPACE_LETTER_COUNT - 1) * LETTER_STAGGER_MS + MIN_FLIGHT_MS +
  (LETTER_PIECE_COUNT - 1) * (PIECE_STAGGER_MS + FLIGHT_VARIANCE_STEP_MS);

export const START_LOBBY_INTRO_ASSEMBLED_CLOCK_S = START_LOBBY_INTRO_TOTAL_MS / 1000;

export type LobbyShatterClock = { value: number; readonly playIntro: boolean };

function clampUnit(value: number) {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(value: number) {
  const t = clampUnit(value);
  return t * t * (3 - 2 * t);
}

/** The transparent type layer comes into focus before the signature appears. */
export function sampleLobbyIntroDefocus(elapsedMs: number) {
  return 1 - smoothstep((elapsedMs - 140) / 1110);
}

export function sampleLobbySignatureIntro(elapsedMs: number) {
  const growthStart = 1490;
  const growth = clampUnit((elapsedMs - growthStart) / (START_LOBBY_INTRO_TOTAL_MS - growthStart));
  return {
    alpha: smoothstep((elapsedMs - 1510) / 500),
    scale: 0.23 + 0.77 * (1 - (1 - growth) ** 1.65),
    defocus: 1 - smoothstep((elapsedMs - 1420) / 650),
  };
}

/** Scale around the glyphs' volume center while preserving their original full-size position. */
export function applyLobbySignatureScale(
  word: Pick<Object3D, "position" | "scale">,
  y: number,
  centerDepth: number,
  scale: number,
) {
  word.position.set(0, y, centerDepth * (1 - scale));
  word.scale.setScalar(scale);
}

function cubic(start: number, first: number, second: number, end: number, t: number) {
  const rest = 1 - t;
  return rest ** 3 * start + 3 * rest ** 2 * t * first + 3 * rest * t ** 2 * second + t ** 3 * end;
}

/** Flight entries use camera coordinates, so a wider window cannot expose a waiting shard. */
export function planLobbyShardFlight(letter: number, shard: number, pivot: { x: number; y: number }) {
  const phase = (letter + 1) * 1.73 + (shard + 1) * 2.40;
  const twist = Math.sin(phase);
  const slant = Math.cos(phase);
  const entryLane = (shard + letter * 2) % LETTER_PIECE_COUNT;
  const horizontalSide = [-1, 1, Math.sign(letter - 2)][entryLane] ?? 0;
  const verticalSide = pivot.y + 0.16 * twist >= 0 ? 1 : -1;
  const startMs = FIRST_FLIGHT_MS + letter * LETTER_STAGGER_MS +
    ((shard * 3 + letter * 2) % LETTER_PIECE_COUNT) * PIECE_STAGGER_MS;
  const endMs = startMs + MIN_FLIGHT_MS +
    ((shard * 5 + letter * 3) % LETTER_PIECE_COUNT) * FLIGHT_VARIANCE_STEP_MS;
  return {
    startMs,
    endMs,
    entryX: horizontalSide
      ? horizontalSide * ENTRY_EDGE
      : (letter - 2) * 0.17 + pivot.x * 0.48 + twist * 0.23,
    entryY: horizontalSide ? pivot.y * 0.79 + slant * 0.33 : verticalSide * ENTRY_EDGE,
    bend: (twist >= 0 ? 1 : -1) * (0.28 + 0.25 * Math.abs(slant)),
    depth: 0.24 + 0.87 * Math.cos(phase * 1.53),
    pitch: 0.55 * verticalSide + 0.20 * twist,
    yaw: -0.56 * horizontalSide + 0.46 * slant,
    roll: 0.73 * twist,
  };
}

type LobbyShardFlight = ReturnType<typeof planLobbyShardFlight>;
type ScreenPoint = { x: number; y: number };

export function sampleLobbyShardFlight(flight: LobbyShardFlight, home: ScreenPoint, elapsedMs: number, aspect = 1) {
  if (elapsedMs >= flight.endMs) {
    return { x: home.x, y: home.y, depth: 0, pitch: 0, yaw: 0, roll: 0, alpha: 1, settled: true };
  }
  const progress = clampUnit((elapsedMs - flight.startMs) / (flight.endMs - flight.startMs));
  const dx = home.x - flight.entryX;
  const dy = home.y - flight.entryY;
  const screenDistance = Math.max(0.01, Math.hypot(dx * aspect, dy));
  const amplitude = Math.min(REBOUND_SCREEN_HEIGHT, screenDistance * REBOUND_DISTANCE_RATIO);
  const bend = Math.sign(flight.bend) * Math.min(Math.abs(flight.bend), screenDistance * 0.30);
  const bendX = -dy * bend / (aspect * screenDistance);
  const bendY = dx * aspect * bend / screenDistance;

  const reboundDuration = 1 - APPROACH_END;
  // Match the approach's final tangent velocity to the rebound's velocity at the crossing.
  const crossingSpeed = 4 * amplitude / reboundDuration;
  const remainingSpeed = crossingSpeed * APPROACH_END / (3 * END_CONTROL_DISTANCE * screenDistance);
  const approachLeft = 1 - clampUnit(progress / APPROACH_END);
  const t = 1 - approachLeft * (remainingSpeed + (1 - remainingSpeed) * approachLeft);
  const reboundTime = clampUnit((progress - APPROACH_END) / reboundDuration);
  const reboundDistance = reboundTime < 0.5
    ? amplitude * (1 - (1 - 2 * reboundTime) ** 2)
    : amplitude * (1 - smoothstep(2 * reboundTime - 1));
  const rebound = reboundDistance / screenDistance;
  const rotationLeft = 1 - smoothstep(t);
  const bank = Math.sin(Math.PI * t) * rotationLeft;
  return {
    x: cubic(flight.entryX, flight.entryX + dx * 0.48 + bendX, home.x - dx * END_CONTROL_DISTANCE, home.x, t) + dx * rebound,
    y: cubic(flight.entryY, flight.entryY + dy * 0.48 + bendY, home.y - dy * END_CONTROL_DISTANCE, home.y, t) + dy * rebound,
    depth: flight.depth * rotationLeft + 0.34 * bank,
    pitch: flight.pitch * rotationLeft + bank * 0.40,
    yaw: flight.yaw * rotationLeft + bank * flight.bend,
    roll: flight.roll * rotationLeft,
    alpha: smoothstep((progress - 0.025) / 0.365),
    settled: false,
  };
}

/** Move through the projected path while retaining the shard's separate camera-depth motion. */
export function setLobbyShardLocalPosition(
  target: Vector3,
  sample: ScreenPoint & { depth: number },
  restDepth: number,
  camera: Camera,
  worldToLetter: Matrix4,
) {
  target.set(0, 0, restDepth + sample.depth).applyMatrix4(camera.projectionMatrix);
  return target.set(sample.x, sample.y, target.z).unproject(camera).applyMatrix4(worldToLetter);
}

export function resolveLobbyIntroWipe(elapsedMs: number) {
  const progress = clampUnit(elapsedMs / START_LOBBY_INTRO_WIPE_MS);
  return {
    opacity: 1 - smoothstep(progress),
    active: progress < 1,
  };
}
