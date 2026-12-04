export const START_LOBBY_INTRO_WIPE_MS = 390;
export const START_LOBBY_INTRO_SETTLE_HOLD_MS = 240;

const SPACE_LETTER_COUNT = 5;
const IMPACT_MS = 520;
const LETTER_STAGGER_MS = 30;
const SCATTER_MS = 420;
const GATHER_MS = 970;
const TURN_MS = 70;

export const START_LOBBY_INTRO_TOTAL_MS =
  IMPACT_MS + (SPACE_LETTER_COUNT - 1) * LETTER_STAGGER_MS + SCATTER_MS + TURN_MS + GATHER_MS;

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
  return {
    alpha: smoothstep(elapsedMs / 330),
    open: 1 - smoothstep(elapsedMs / 910),
    lift: 1 - smoothstep(elapsedMs / START_LOBBY_INTRO_TOTAL_MS),
  };
}

export function sampleLobbyLetterIntro(index: number, elapsedMs: number) {
  const localTime = elapsedMs - IMPACT_MS - index * LETTER_STAGGER_MS;
  const opening = clampUnit(localTime / SCATTER_MS);
  const closing = smoothstep((localTime - SCATTER_MS - TURN_MS) / GATHER_MS);
  return { alpha: smoothstep((elapsedMs - 60) / 300), open: (1 - (1 - opening) ** 3) * (1 - closing) };
}

// Offset the impact point into a stroke so that the pieces fan around the letter asymmetrically.
const IMPACT_POINTS = [[0.13, -0.08], [-0.13, 0.18], [0.04, -0.16], [-0.19, 0.06], [-0.22, 0.12]];

export function planLobbyShardFlight(letter: number, shard: number, pivot: { x: number; y: number }) {
  const [cx, cy] = IMPACT_POINTS[letter];
  const x = pivot.x - cx;
  const y = pivot.y - cy;
  const angle = Math.atan2(y, x);
  const phase = (letter + 1) * 1.73 + (shard + 1) * 2.40;
  const twist = Math.sin(phase);
  const radius = 0.21 + 0.09 * Math.cos(phase);
  const nx = Math.cos(angle);
  const ny = Math.sin(angle);
  return {
    x: x * 0.46 + nx * radius - ny * twist * 0.11,
    y: y * 0.44 + ny * radius + nx * twist * 0.12,
    z: 0.11 + 0.47 * Math.cos(phase * 1.53),
    pitch: 0.45 * ny + 0.28 * twist,
    yaw: -0.54 * nx + 0.29 * Math.cos(phase),
    roll: 0.36 * twist - 0.14 * ny,
  };
}

export function resolveLobbyIntroWipe(elapsedMs: number) {
  const progress = clampUnit(elapsedMs / START_LOBBY_INTRO_WIPE_MS);
  return {
    opacity: 1 - smoothstep(progress),
    active: progress < 1,
  };
}
