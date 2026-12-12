import { FOOTSTEP_INTERVAL_SPRINT, FOOTSTEP_INTERVAL_WALK } from "../../audio/audioConfig.ts";

export const WALK_HEAD_BOB_AMPLITUDE_M = 0.026;

export function initialStepCycle() {
  return {
    // From rest the first foot travels half a step. Phase zero is heel strike.
    phase: 0.5,
    blend: 0,
    bobTarget: 0,
    lastSoundMs: -Infinity,
    pending: null as "step" | "takeoff" | "land" | null,
  };
}

export function advanceStepCycle(
  cycle: ReturnType<typeof initialStepCycle>,
  grounded: boolean,
  distance: number,
  walkDistance: number,
  sprinting: boolean,
) {
  // A floor seam can block one physics tick. Smooth only the bob strength,
  // preserving step progress until the player has actually come to rest.
  const moving = distance >= walkDistance * 0.08;
  const strength = moving ? Math.min(1, distance / walkDistance) : 0;
  cycle.blend += (strength - cycle.blend) * 0.2;
  if (!grounded || (!moving && cycle.blend < 0.05)) {
    if (!moving) cycle.blend = 0;
    cycle.phase = grounded ? 0.5 : 0;
    cycle.bobTarget = 0;
    if (cycle.pending === "step") cycle.pending = null;
    return;
  }

  // Only horizontal travel after collision resolution advances the stride.
  // Stair height changes, wall contact and falling never add distance.
  if (moving) {
    const interval = sprinting ? FOOTSTEP_INTERVAL_SPRINT : FOOTSTEP_INTERVAL_WALK;
    cycle.phase += distance / interval;
    if (cycle.phase >= 1) {
      cycle.phase -= 1;
      cycle.pending = "step";
    }
  }
  cycle.bobTarget = -Math.cos(cycle.phase * 2 * Math.PI) * WALK_HEAD_BOB_AMPLITUDE_M * cycle.blend;
}

// The footfall and its synthesized sole both last 160 ms. A jump starting
// during this sound uses the planted foot instead of striking it twice.
const FOOT_CONTACT_MS = 160;

export function consumeStepSound(cycle: ReturnType<typeof initialStepCycle>, nowMs: number) {
  const sound = cycle.pending;
  cycle.pending = null;
  // After a frame stall, skip a missed impact once the head has risen past neutral.
  if (!sound || (sound === "step" && cycle.phase > 0.25)) return null;
  if (nowMs - cycle.lastSoundMs < FOOT_CONTACT_MS) return null;
  cycle.lastSoundMs = nowMs;
  return sound;
}

export type LandingStepInput = {
  wasGrounded: boolean;
  grounded: boolean;
  landingStepArmed: boolean;
};

export function nextLandingStepState({
  wasGrounded,
  grounded,
  landingStepArmed,
}: LandingStepInput) {
  let nextLandingStepArmed = landingStepArmed || (wasGrounded && !grounded);
  const shouldPlayLandingStep = !wasGrounded && grounded && nextLandingStepArmed;

  if (grounded) nextLandingStepArmed = false;

  return {
    landingStepArmed: nextLandingStepArmed,
    shouldPlayLandingStep,
  };
}

export function initialPlayerSpawnMotionState() {
  return {
    grounded: true,
    verticalVelocity: 0,
    landingStepArmed: false,
  };
}
