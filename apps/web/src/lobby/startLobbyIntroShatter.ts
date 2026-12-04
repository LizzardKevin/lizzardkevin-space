export const START_LOBBY_INTRO_WIPE_MS = 710;
export const START_LOBBY_INTRO_SETTLE_HOLD_MS = 240;

const SPACE_LETTER_COUNT = 5;
const SPACE_DELAY_MS = 150;
const LETTER_STAGGER_MS = 55;
const LETTER_TRAVEL_MS = 1320;
const LETTER_FADE_MS = 260;

export const START_LOBBY_INTRO_TOTAL_MS =
  SPACE_DELAY_MS + (SPACE_LETTER_COUNT - 1) * LETTER_STAGGER_MS + LETTER_TRAVEL_MS;

export const START_LOBBY_INTRO_ASSEMBLED_CLOCK_S = START_LOBBY_INTRO_TOTAL_MS / 1000;

export type LobbyShatterClock = { value: number };

function clampUnit(value: number) {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(value: number) {
  const t = clampUnit(value);
  return t * t * (3 - 2 * t);
}

export function sampleLobbySignatureIntro(elapsedMs: number) {
  return {
    alpha: smoothstep(elapsedMs / 450),
    open: 1 - smoothstep(elapsedMs / 910),
    lift: 1 - smoothstep(elapsedMs / START_LOBBY_INTRO_TOTAL_MS),
  };
}

export function sampleLobbyLetterIntro(index: number, elapsedMs: number) {
  const localTime = elapsedMs - SPACE_DELAY_MS - index * LETTER_STAGGER_MS;
  return {
    alpha: smoothstep(localTime / LETTER_FADE_MS),
    open: 1 - smoothstep(localTime / LETTER_TRAVEL_MS),
  };
}

export function resolveLobbyIntroWipe(elapsedMs: number) {
  const progress = clampUnit(elapsedMs / START_LOBBY_INTRO_WIPE_MS);
  return {
    opacity: 1 - smoothstep(progress),
    active: progress < 1,
  };
}
