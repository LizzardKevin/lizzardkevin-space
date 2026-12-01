export type ExhibitFocusTransition = Readonly<{
  targetId: string | null;
  strength: number;
  start: number;
  elapsed: number;
  duration: number;
}>;

const FOCUS_ENTER_SECONDS = 1;
const FOCUS_EXIT_SECONDS = 0.5;
const REDUCED_MOTION_VIGNETTE = 0.35;

export function createFocusTransition(): ExhibitFocusTransition {
  return { targetId: null, strength: 0, start: 0, elapsed: 0, duration: 0 };
}

export function setFocusTarget(
  state: ExhibitFocusTransition,
  targetId: string | null,
): ExhibitFocusTransition {
  if (state.targetId === targetId) return state;
  // Switching directly between works must not restart the strength animation.
  if (state.targetId !== null && targetId !== null) return { ...state, targetId };
  return {
    targetId,
    strength: state.strength,
    start: state.strength,
    elapsed: 0,
    duration: targetId === null ? FOCUS_EXIT_SECONDS : FOCUS_ENTER_SECONDS,
  };
}

export function advanceFocusTransition(
  state: ExhibitFocusTransition,
  deltaSeconds: number,
): ExhibitFocusTransition {
  if (state.duration <= 0) return state;
  const delta = Number.isFinite(deltaSeconds) ? Math.max(0, deltaSeconds) : 0;
  const elapsed = Math.min(state.duration, state.elapsed + delta);
  const progress = elapsed / state.duration;
  const eased = progress * progress * (3 - 2 * progress);
  const target = state.targetId === null ? 0 : 1;
  return { ...state, elapsed, strength: state.start + (target - state.start) * eased };
}

export function resolveFocusEffect(state: ExhibitFocusTransition, reducedMotion: boolean) {
  if (reducedMotion) {
    return { vignette: state.targetId === null ? 0 : REDUCED_MOTION_VIGNETTE, depth: 0 };
  }
  return { vignette: state.strength, depth: state.strength };
}
