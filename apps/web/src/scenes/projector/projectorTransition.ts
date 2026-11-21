export const PROJECTOR_COLLAPSE_MS = 180;
export const PROJECTOR_BLACK_END_MS = 250;
export const PROJECTOR_TRANSITION_MS = 500;

export type ProjectorFrame = { height: number; opacity: number; black: boolean };

export const PROJECTOR_STEADY_FRAME: ProjectorFrame = { height: 1, opacity: 1, black: false };
const BLACK_FRAME: ProjectorFrame = { height: 0, opacity: 0, black: true };

export function projectorFrameAt(elapsedMs: number): ProjectorFrame {
  if (elapsedMs < PROJECTOR_COLLAPSE_MS) {
    const t = Math.max(0, elapsedMs) / PROJECTOR_COLLAPSE_MS;
    return { height: 0.015 + 0.985 * (1 - t) ** 3, opacity: 1 - 0.25 * t ** 6, black: true };
  }
  if (elapsedMs < PROJECTOR_BLACK_END_MS) return BLACK_FRAME;
  if (elapsedMs >= PROJECTOR_TRANSITION_MS) return PROJECTOR_STEADY_FRAME;
  const t = (elapsedMs - PROJECTOR_BLACK_END_MS) /
    (PROJECTOR_TRANSITION_MS - PROJECTOR_BLACK_END_MS);
  return { height: 0.015 + 0.985 * (1 - (1 - t) ** 3), opacity: t, black: true };
}
