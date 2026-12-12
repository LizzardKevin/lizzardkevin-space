import assert from "node:assert/strict";
import test from "node:test";
import { importSourceModule } from "../helpers/projectPaths.mjs";

const motion = await importSourceModule("scenes/Player/playerMotion.ts");
const config = await importSourceModule("audio/audioConfig.ts");
const walking = 2.45 / 60;
const running = 3.85 / 60;

test("walking and sprinting each sound once at the low point of the same stride", () => {
  assert.equal(motion.WALK_HEAD_BOB_AMPLITUDE_M, 0.026);
  const cycle = motion.initialStepCycle();
  let travel = 0;
  let count = 0;
  for (let tick = 0; tick < 600; tick++) {
    const sprinting = tick >= 157 && tick < 433;
    const distance = sprinting ? running : walking;
    const stride = sprinting ? config.FOOTSTEP_INTERVAL_SPRINT : config.FOOTSTEP_INTERVAL_WALK;
    motion.advanceStepCycle(cycle, true, distance, walking, sprinting);
    travel += distance / stride;
    assert.ok(Math.abs(cycle.bobTarget) <= motion.WALK_HEAD_BOB_AMPLITUDE_M);
    const contact = motion.consumeStepSound(cycle, tick * 1000 / 60);
    if (contact) {
      assert.equal(contact, "step");
      assert.ok(cycle.bobTarget < -0.024, "play the footfall at the bottom of the bob");
      count++;
    }
    assert.ok(Math.abs(travel - count) <= 0.5 + 1e-10, "start at half a stride, then one sound per stride");
  }
});

test("a brief floor seam preserves progress, while a wall or a stop settles and resets the stride", () => {
  const cycle = motion.initialStepCycle();
  const advance = distance => motion.advanceStepCycle(cycle, true, distance, walking, false);
  for (let tick = 0; tick < 19; tick++) advance(walking);
  advance(0);
  assert.equal(cycle.pending, null);
  advance(walking);
  assert.equal(motion.consumeStepSound(cycle, 350), "step", "a blocked tick must not restart the walk");
  for (let tick = 0; tick < 600; tick++) advance(0.01 / 60);
  assert.equal(cycle.pending, null, "wall jitter is not a step");
  assert.equal(cycle.bobTarget, 0);
  for (let tick = 0; tick < 19; tick++) advance(walking);
  assert.equal(cycle.pending, null);
  advance(walking);
  assert.equal(cycle.pending, "step");
});

test("air travel never counts as a stride and landing replaces the walking impact", () => {
  const cycle = motion.initialStepCycle();
  const advance = grounded => motion.advanceStepCycle(cycle, grounded, running, walking, true);
  for (let tick = 0; tick < 12; tick++) advance(true);
  cycle.pending = "takeoff";
  advance(false);
  assert.equal(motion.consumeStepSound(cycle, 200), "takeoff");
  for (let tick = 0; tick < 27; tick++) advance(false);
  assert.equal(cycle.bobTarget, 0);
  assert.equal(cycle.pending, null);
  cycle.pending = "land";
  advance(true);
  assert.equal(motion.consumeStepSound(cycle, 660), "land");
  for (let tick = 0; tick < 23; tick++) advance(true);
  assert.equal(cycle.pending, null, "no second impact immediately after landing");
  advance(true);
  assert.equal(cycle.pending, "step");
});

test("a late frame never replays a missed contact or doubles a footfall at takeoff", () => {
  const cycle = motion.initialStepCycle();
  const run = () => motion.advanceStepCycle(cycle, true, running, walking, true);
  for (let tick = 0; tick < 22; tick++) run();
  assert.equal(motion.consumeStepSound(cycle, 367), null, "the head has already risen past neutral");
  for (let tick = 0; tick < 16; tick++) run();
  assert.equal(motion.consumeStepSound(cycle, 634), "step");
  assert.equal(motion.consumeStepSound(cycle, 640), null, "one sound per contact even on a fast display");
  cycle.pending = "takeoff";
  assert.equal(motion.consumeStepSound(cycle, 650), null, "the previous foot is still planted");
  cycle.pending = "land";
  assert.equal(motion.consumeStepSound(cycle, 1067), "land");
});

test("landing step plays after non-jump airborne transition returns to grounded", async () => {
  const airborne = motion.nextLandingStepState({
    wasGrounded: true,
    grounded: false,
    landingStepArmed: false,
  });
  assert.deepEqual(airborne, { landingStepArmed: true, shouldPlayLandingStep: false });

  const landed = motion.nextLandingStepState({
    wasGrounded: false,
    grounded: true,
    landingStepArmed: airborne.landingStepArmed,
  });
  assert.deepEqual(landed, { landingStepArmed: false, shouldPlayLandingStep: true });
});

test("initial grounded contact does not play a landing step", async () => {
  assert.deepEqual(
    motion.nextLandingStepState({
      wasGrounded: false,
      grounded: true,
      landingStepArmed: false,
    }),
    { landingStepArmed: false, shouldPlayLandingStep: false },
  );
});

test("player spawn reset starts grounded without an artificial landing step", async () => {
  assert.deepEqual(motion.initialPlayerSpawnMotionState(), {
    grounded: true,
    verticalVelocity: 0,
    landingStepArmed: false,
  });
});

test("reduced motion keeps player input while disabling ambient motion", async () => {
  const policy = await importSourceModule("space/spaceMotionPolicy.ts");

  assert.deepEqual(policy.resolveSpaceMotionPolicy(false), {
    allowIdleCameraDrift: true,
    allowOnboardingFloat: true,
    allowHudAnimation: true,
  });
  assert.deepEqual(policy.resolveSpaceMotionPolicy(true), {
    allowIdleCameraDrift: false,
    allowOnboardingFloat: false,
    allowHudAnimation: false,
  });
});
