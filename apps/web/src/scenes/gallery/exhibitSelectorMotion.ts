import type { ExhibitTarget, WorkExhibitTarget } from "../../exhibits/exhibitTarget.ts";

export const SELECTOR_SLOT_NAMES = ["A", "B", "C", "D"] as const;
export type SelectorSlot = 0 | 1 | 2 | 3;
export type SelectorDirection = -1 | 1;
export type SelectorPhase = "idle" | "lowering" | "rotating" | "raising";

// The Rhino axle is X-aligned. Rhino +Y corresponds to Three.js -Z.
export const SELECTOR_PIVOT = [-26.971393585, 18.462193489, -5.658930302] as const;
export const SELECTOR_OPENING_CENTER = [-26.971393585, 21.976776123, -5.658930063] as const;
export const SELECTOR_OPENING_HALF_WIDTH = 1.311416626;
export const SELECTOR_TRAVEL = 2;
export const SELECTOR_PHASE_SECONDS = 2;
export const SELECTOR_TOTAL_SECONDS = SELECTOR_PHASE_SECONDS * 3;
export const LUNAR_SELECTOR_OFFSET = [-7.208129883, 0, 2.883251429] as const;
export const SELECTOR_EXHIBIT_IDS = [
  "arch_lunar_station", "arch_the_home_alive", "arch_antarctic_station", "arch_sovereignty_of_voices",
] as const;

export function selectorExhibitSlot(id: string): number {
  return SELECTOR_EXHIBIT_IDS.findIndex(exhibitId => exhibitId === id);
}

export function isSelectorExhibitActive(id: string, state: SelectorSnapshot): boolean {
  const slot = selectorExhibitSlot(id);
  return slot < 0 || (!state.busy && state.slot === slot);
}

// A work can be shown both on the turntable and as a framed photograph.
export function targetsTurntable(target: ExhibitTarget | null) {
  return target?.interactionKind === "selector" ||
    (target?.interactionKind === "exhibit" && target.object.userData.onTurntable === true);
}

export function canOpenExhibit(target: WorkExhibitTarget, state: SelectorSnapshot) {
  return !targetsTurntable(target) || isSelectorExhibitActive(target.exhibitId, state);
}

export type SelectorSnapshot = Readonly<{
  slot: SelectorSlot;
  target: SelectorSlot;
  busy: boolean;
  phase: SelectorPhase;
}>;

export type SelectorFrame = Readonly<{
  angle: number;
  extensions: readonly [number, number, number, number];
}>;

function wrapSlot(value: number): SelectorSlot {
  return (((value % 4) + 4) % 4) as SelectorSlot;
}

function ease(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export function sampleSelectorMotion(
  from: SelectorSlot,
  angleIndex: number,
  direction: SelectorDirection,
  elapsed: number,
): SelectorFrame {
  const target = wrapSlot(from + direction);
  const lower = ease(elapsed / SELECTOR_PHASE_SECONDS);
  const rotate = ease((elapsed - SELECTOR_PHASE_SECONDS) / SELECTOR_PHASE_SECONDS);
  const raise = ease((elapsed - 2 * SELECTOR_PHASE_SECONDS) / SELECTOR_PHASE_SECONDS);
  const extensions: [number, number, number, number] = [0, 0, 0, 0];
  extensions[from] = SELECTOR_TRAVEL * (1 - lower);
  extensions[target] = SELECTOR_TRAVEL * raise;
  return { angle: (angleIndex + direction * rotate) * Math.PI / 2, extensions };
}

/** Do not create the temporary solid barrier around a player already inside. */
export function selectorOpeningOccupied(position: readonly [number, number, number] | null): boolean {
  if (!position) return true;
  const radius = 0.25;
  const halfHeight = 0.9;
  return Math.abs(position[0] - SELECTOR_OPENING_CENTER[0]) < SELECTOR_OPENING_HALF_WIDTH + radius &&
    Math.abs(position[2] - SELECTOR_OPENING_CENTER[2]) < SELECTOR_OPENING_HALF_WIDTH + radius &&
    position[1] + halfHeight > SELECTOR_OPENING_CENTER[1] &&
    position[1] - halfHeight < SELECTOR_OPENING_CENTER[1] + 3;
}

/** The store is shared by the canvas and HUD; only stage changes re-render React. */
export function createExhibitSelector() {
  let slot: SelectorSlot = 0;
  let angleIndex = 0;
  let moving: { from: SelectorSlot; direction: SelectorDirection; elapsed: number } | null = null;
  let snapshot: SelectorSnapshot = { slot, target: slot, busy: false, phase: "idle" };
  let frame: SelectorFrame = { angle: 0, extensions: [2, 0, 0, 0] };
  const listeners = new Set<() => void>();
  const publish = (next: SelectorSnapshot) => {
    snapshot = next;
    listeners.forEach(listener => listener());
  };
  return {
    getSnapshot: () => snapshot,
    getFrame: () => frame,
    subscribe(listener: () => void) { listeners.add(listener); return () => listeners.delete(listener); },
    request(direction: SelectorDirection) {
      if (moving) return false;
      moving = { from: slot, direction, elapsed: 0 };
      publish({ slot, target: wrapSlot(slot + direction), busy: true, phase: "lowering" });
      return true;
    },
    advance(deltaSeconds: number): SelectorFrame | null {
      if (!moving) return null;
      // A suspended or stalled renderer resumes safely without skipping a phase.
      const delta = Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(.1, deltaSeconds)) : 0;
      if (delta === 0) return null;
      moving.elapsed = Math.min(SELECTOR_TOTAL_SECONDS, moving.elapsed + delta);
      frame = sampleSelectorMotion(moving.from, angleIndex, moving.direction, moving.elapsed);
      if (moving.elapsed >= SELECTOR_TOTAL_SECONDS) {
        slot = wrapSlot(moving.from + moving.direction);
        angleIndex += moving.direction;
        moving = null;
        publish({ slot, target: slot, busy: false, phase: "idle" });
        return frame;
      }
      const phase: SelectorPhase = moving.elapsed < SELECTOR_PHASE_SECONDS ? "lowering" :
        moving.elapsed < SELECTOR_PHASE_SECONDS * 2 ? "rotating" : "raising";
      if (phase !== snapshot.phase) publish({ ...snapshot, phase });
      return frame;
    },
  };
}

export const exhibitSelector = createExhibitSelector();
