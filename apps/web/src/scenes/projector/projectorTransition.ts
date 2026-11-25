export const PROJECTOR_COLLAPSE_MS = 180;
export const PROJECTOR_UNLIT_END_MS = 250;
export const PROJECTOR_TRANSITION_MS = 500;

export type ProjectorFrame = { height: number; opacity: number };

export const PROJECTOR_STEADY_FRAME: ProjectorFrame = { height: 1, opacity: 1 };
const UNLIT_FRAME: ProjectorFrame = { height: 0, opacity: 0 };

export function projectorFrameAt(elapsedMs: number): ProjectorFrame {
  if (elapsedMs < PROJECTOR_COLLAPSE_MS) {
    const t = Math.max(0, elapsedMs) / PROJECTOR_COLLAPSE_MS;
    return { height: 0.015 + 0.985 * (1 - t) ** 3, opacity: 1 - 0.25 * t ** 6 };
  }
  if (elapsedMs < PROJECTOR_UNLIT_END_MS) return UNLIT_FRAME;
  if (elapsedMs >= PROJECTOR_TRANSITION_MS) return PROJECTOR_STEADY_FRAME;
  const t = (elapsedMs - PROJECTOR_UNLIT_END_MS) /
    (PROJECTOR_TRANSITION_MS - PROJECTOR_UNLIT_END_MS);
  return { height: 0.015 + 0.985 * (1 - (1 - t) ** 3), opacity: t };
}
