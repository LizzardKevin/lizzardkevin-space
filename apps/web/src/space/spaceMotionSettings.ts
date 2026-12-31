export const motionGroups = ["look", "move", "steps", "idle", "jump"] as const;
export type MotionGroup = typeof motionGroups[number];

function parameter(group: MotionGroup, value: number, min: number, max: number, step: number, unit = "") {
  return { group, value, min, max, step, unit };
}

export const motionParameters = {
  fov: parameter("look", 70, 45, 95, 1, "°"),
  sensitivity: parameter("look", 1, 0.25, 2, 0.05, "×"),
  vertical: parameter("look", 90, 20, 150, 5, "%"),
  invert: parameter("look", 0, 0, 1, 1),
  keyTurn: parameter("look", 94, 25, 180, 1, "°/s"),
  delay: parameter("look", 26, 0, 90, 2, "ms"),
  rebound: parameter("look", 80, 0, 100, 1, "%"),
  lean: parameter("look", 1.5, 0, 2, 0.05, "°"),
  leanTime: parameter("look", 100, 20, 150, 5, "ms"),

  walk: parameter("move", 2, 1, 3, 0.05, "m/s"),
  sprint: parameter("move", 4, 3, 5, 0.05, "m/s"),
  tapRun: parameter("move", 0, 0, 1, 1),
  strafe: parameter("move", 100, 40, 100, 5, "%"),
  reverse: parameter("move", 100, 40, 100, 5, "%"),
  acceleration: parameter("move", 11, 7, 22, 1),
  braking: parameter("move", 15, 10, 30, 1),
  sprintFov: parameter("move", 4, 0, 8, 0.5, "°"),

  amount: parameter("steps", 100, 0, 100, 1, "%"),
  stride: parameter("steps", 100, 70, 130, 1, "%"),
  bob: parameter("steps", 45, 0, 60, 1, "mm"),
  sway: parameter("steps", 20, 0, 40, 1, "mm"),
  surge: parameter("steps", 6, 0, 24, 1, "mm"),
  shift: parameter("steps", 15, 0, 32, 1, "mm"),
  runMotion: parameter("steps", 120, 0, 150, 5, "%"),
  stepBlend: parameter("steps", 90, 25, 200, 5, "ms"),

  eye: parameter("idle", 165, 145, 165, 1, "cm"),
  breathing: parameter("idle", 10, 0, 15, 1, "mm"),
  breaths: parameter("idle", 15, 5, 24, 1, "/min"),
  drift: parameter("idle", 6, 0, 12, 1, "mm"),
  restDelay: parameter("idle", 300, 0, 2000, 50, "ms"),
  restBlend: parameter("idle", 300, 50, 1200, 25, "ms"),

  stairs: parameter("jump", 70, 0, 120, 5, "ms"),
  // Keep the original jump envelope and the gallery's collision geometry.
  jumpHeight: parameter("jump", 40, 15, 40, 1, "cm"),
  jumpTime: parameter("jump", 100, 70, 100, 1, "%"),
  airControl: parameter("jump", 100, 0, 100, 5, "%"),
  landing: parameter("jump", 40, 0, 60, 1, "mm"),
  landingTime: parameter("jump", 260, 120, 520, 10, "ms"),
};

export type MotionKey = keyof typeof motionParameters;
export type MotionValues = Record<MotionKey, number>;
export const motionKeys = Object.keys(motionParameters) as MotionKey[];
export const MOTION_PREVIEW_EVENT = "space:preview-turn";
export const MOTION_JUMP_EVENT = "space:preview-jump";
const storageKey = "spaceMotionSettings";

export function normalizeMotionValues(input: unknown): MotionValues {
  const values = {} as MotionValues;
  const saved = input && typeof input === "object" ? input as Partial<MotionValues> : {};
  for (const key of motionKeys) {
    const { min, max, step, value } = motionParameters[key];
    const n = saved[key];
    const clamped = typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : value;
    values[key] = Number((min + Math.round((clamped - min) / step) * step).toFixed(2));
  }
  return values;
}

export const defaultMotion = normalizeMotionValues(null);

function loadMotion() {
  try {
    const saved = typeof window !== "undefined" && window.localStorage.getItem(storageKey);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && motionKeys.some(key => Number.isFinite(parsed[key]))) return normalizeMotionValues(parsed);
    }
  } catch {
    // Browsers can deny storage. The live controls still work.
  }
  return null;
}

type GaitPreview = "walk" | "sprint" | null;
const saved = loadMotion();
let current = { values: saved ?? defaultMotion, saved, locked: saved !== null, preview: null as GaitPreview };
const listeners = new Set<() => void>();
export function readMotion() { return current; }
export function subscribeMotion(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function publish(next: typeof current) {
  current = next;
  for (const listener of listeners) listener();
}

export function setGaitPreview(preview: GaitPreview) {
  if (preview !== current.preview) publish({ ...current, preview });
}

export function editMotion(change: Partial<MotionValues>) {
  if (!current.locked) publish({ ...current, values: normalizeMotionValues({ ...current.values, ...change }) });
}

export function restoreMotion() {
  if (current.saved) publish({ ...current, values: current.saved, locked: true });
}

// Unlock edits a draft. Reload restores the last explicit lock, even mid-experiment.
export function toggleMotionLock() {
  if (current.locked) {
    publish({ ...current, locked: false });
    return true;
  }
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(current.values));
  } catch {
    return false;
  }
  publish({ ...current, saved: current.values, locked: true });
  return true;
}
