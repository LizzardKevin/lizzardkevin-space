import type { Camera, Matrix4, Vector3 } from "three";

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

export function sampleLobbySignatureIntro(elapsedMs: number) {
  // Reveal the signature once the upper shards have crossed its line.
  const turn = smoothstep((elapsedMs - 1390) / 580);
  return {
    alpha: smoothstep((elapsedMs - 1510) / 460),
    open: 1 - turn,
    lift: 1 - smoothstep((elapsedMs - 1340) / 640),
  };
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

export function sampleLobbyShardFlight(flight: LobbyShardFlight, home: ScreenPoint, elapsedMs: number) {
  if (elapsedMs >= flight.endMs) {
    return { x: home.x, y: home.y, depth: 0, pitch: 0, yaw: 0, roll: 0, alpha: 1, settled: true };
  }
  const progress = clampUnit((elapsedMs - flight.startMs) / (flight.endMs - flight.startMs));
  const t = smoothstep(progress);
  const dx = home.x - flight.entryX;
  const dy = home.y - flight.entryY;
  const turn = flight.bend / Math.max(0.01, Math.hypot(dx, dy));
  const bendX = -dy * turn;
  const bendY = dx * turn;
  const bank = Math.sin(Math.PI * t) * (1 - t);
  return {
    x: cubic(flight.entryX, flight.entryX + dx * 0.48 + bendX, home.x - dx * 0.18, home.x, t),
    y: cubic(flight.entryY, flight.entryY + dy * 0.48 + bendY, home.y - dy * 0.18, home.y, t),
    depth: flight.depth * (1 - t) + 0.34 * bank,
    pitch: flight.pitch * (1 - t) + bank * 0.40,
    yaw: flight.yaw * (1 - t) + bank * flight.bend,
    roll: flight.roll * (1 - t),
    alpha: smoothstep((progress - 0.19) / 0.34),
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
