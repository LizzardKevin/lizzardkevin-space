import { FOOTSTEP_INTERVAL_SPRINT, FOOTSTEP_INTERVAL_WALK } from "../../audio/audioConfig.ts";
import { defaultMotion, type MotionValues } from "../../space/spaceMotionSettings.ts";

export function initialFloorMotion() {
  return { floor: null as number | null, offset: 0, velocity: 0 };
}

// Absorb grounded steps only. Falling, jumping and respawning stay attached to the body.
export function smoothFloor(
  state: ReturnType<typeof initialFloorMotion>, y: number, grounded: boolean, dt: number, delay: number,
) {
  const change = state.floor === null ? 0 : state.floor - y;
  state.floor = grounded ? y : null;
  if (!grounded || !delay || Math.abs(change) > 0.37) {
    state.offset = state.velocity = 0;
    return 0;
  }
  const rate = 2000 / delay;
  const offset = Math.max(-0.35, Math.min(0.35, state.offset + change));
  const tangent = state.velocity + rate * offset;
  const decay = Math.exp(-rate * dt);
  state.offset = (offset + tangent * dt) * decay;
  state.velocity = (state.velocity - rate * tangent * dt) * decay;
  return state.offset;
}

export function jumpLaunch(settings: MotionValues, dt: number) {
  const gravity = 9.81 / (0.8 * settings.jumpTime / 100) ** 2;
  // Velocity is stepped before displacement. Offset half a tick to sample
  // the interval midpoint, keeping the apex within a millimetre of the slider.
  return { gravity, velocity: Math.sqrt(2 * gravity * settings.jumpHeight / 100) + gravity * dt / 2 };
}

export function initialViewMotion() {
  return {
    phase: 0, rest: 0, breath: 0, drift: 0, bankShift: 0, sprint: 0,
    impact: 0, impactAge: 0, dip: 0,
  };
}

export function advanceViewMotion(
  view: ReturnType<typeof initialViewMotion>, settings: MotionValues,
  idle: boolean, lateral: number, sprint: number, dt: number,
) {
  view.rest = idle ? view.rest + dt : 0;
  const breathing = idle && view.rest * 1000 >= settings.restDelay;
  if (breathing) {
    const elapsed = Math.min(dt, view.rest - settings.restDelay / 1000);
    view.phase += elapsed * settings.breaths * Math.PI / 30;
  }
  const phase = view.phase;
  const wave = 0.8 * Math.sin(phase) + 0.15 * Math.sin(2 * phase - 0.35) + 0.05 * Math.sin(phase * 0.5);
  const blend = 1 - Math.exp(-dt * 1000 / settings.restBlend);
  view.breath += ((breathing ? settings.breathing * wave / 1000 : 0) - view.breath) * blend;
  view.drift += ((breathing ? settings.drift * Math.sin(phase * 0.5 + 0.7) / 1000 : 0) - view.drift) * blend;
  view.bankShift += (lateral * settings.shift / 1000 - view.bankShift) * (1 - Math.exp(-dt * 12));
  view.sprint += (sprint - view.sprint) * (1 - Math.exp(-dt * 8));

  // A short compression and a longer recovery. Both ends return to zero.
  view.impactAge = Math.min(1, view.impactAge + dt * 1000 / settings.landingTime);
  const t = view.impactAge;
  view.dip = settings.landing / 1000 * view.impact * (256 / 27) * t * (1 - t) ** 3;
}

export function initialStepCycle() {
  return {
    // From rest the first foot travels half a step. Phase zero is heel strike.
    phase: 0.5,
    blend: 0,
    bobTarget: 0,
    side: 1,
    swayTarget: 0,
    surgeTarget: 0,
    running: 0,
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
  settings: MotionValues = defaultMotion,
) {
  // A floor seam can block one physics tick. Smooth only the bob strength,
  // preserving step progress until the player has actually come to rest.
  const moving = distance >= walkDistance * 0.08;
  const strength = moving ? Math.min(1, distance / walkDistance) : 0;
  const blend = 1 - Math.exp(-1000 / (60 * settings.stepBlend));
  cycle.blend += (strength - cycle.blend) * blend;
  cycle.running += (Number(sprinting) - cycle.running) * blend;
  if (!grounded || (!moving && cycle.blend < 0.05)) {
    if (!moving) cycle.blend = 0;
    cycle.phase = grounded ? 0.5 : 0;
    cycle.bobTarget = 0;
    cycle.swayTarget = 0;
    cycle.surgeTarget = 0;
    if (cycle.pending === "step") cycle.pending = null;
    return;
  }

  // Only horizontal travel after collision resolution advances the stride.
  // Stair height changes, wall contact and falling never add distance.
  if (moving) {
    const interval = sprinting ? FOOTSTEP_INTERVAL_SPRINT : FOOTSTEP_INTERVAL_WALK;
    cycle.phase += distance / (interval * settings.stride / 100);
    if (cycle.phase >= 1) {
      cycle.phase -= 1;
      cycle.side *= -1;
      cycle.pending = "step";
    }
  }
  const angle = cycle.phase * Math.PI;
  const weight = cycle.blend * (1 + cycle.running * (settings.runMotion / 100 - 1)) / 1000;
  cycle.surgeTarget = Math.sin(2 * angle - 0.4) * settings.surge * weight;
  cycle.bobTarget = -(0.9 * Math.cos(2 * angle) + 0.1 * Math.cos(4 * angle)) * settings.bob * weight;
  cycle.swayTarget = cycle.side * Math.sin(angle + 0.35) * settings.sway * weight;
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
