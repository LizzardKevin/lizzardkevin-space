import assert from "node:assert/strict";
import test from "node:test";
import { globSync } from "node:fs";
import { importSourceModule, readSourceFile, srcRoot } from "../helpers/projectPaths.mjs";

const motion = await importSourceModule("scenes/Player/playerMotion.ts");
const config = await importSourceModule("audio/audioConfig.ts");

test("desktop limits reduced motion to the archive miniature while mobile STUDIO honours it separately", () => {
  const files = globSync("**/*.{ts,tsx,css,js,jsx,mjs}", { cwd: srcRoot });
  assert.ok(files.length > 0);
  const overrides = files.filter(path => /prefers-reduced-motion/i.test(readSourceFile(path)))
    .map(path => path.replaceAll("\\", "/"));
  const desktop = overrides.filter(path => !path.startsWith("mobile/") && path !== "pages/MobileExperience.tsx");
  assert.deepEqual(desktop, ["scenes/gallery/Banyan.tsx"], "桌面端只在小榕树展品内响应减少动态效果。");
  assert(overrides.includes("mobile/MobileCloudArt.tsx") && /if \(!reduced\) request\(\)/.test(readSourceFile("mobile/MobileCloudArt.tsx")),
    "手机进入 STUDIO 和详情页时，系统减少动态效果应停止点云自动播放。");
});

const { defaultMotion, normalizeMotionValues } = await importSourceModule("space/spaceMotionSettings.ts");
const look = await importSourceModule("scenes/controls/lookMotion.ts");
const walking = defaultMotion.walk / 60;
const running = defaultMotion.sprint / 60;

test("fresh sessions and resets use the complete hand-tuned first-person settings", () => {
  assert.deepEqual(defaultMotion, {
    fov: 70, sensitivity: 1, vertical: 90, invert: 0, keyTurn: 94,
    delay: 26, rebound: 80, lean: 1.5, leanTime: 100,
    walk: 2, sprint: 4, tapRun: 0, strafe: 100, reverse: 100,
    acceleration: 11, braking: 15, sprintFov: 4,
    amount: 100, stride: 100, bob: 45, sway: 20, surge: 6,
    shift: 15, runMotion: 120, stepBlend: 90,
    eye: 165, breathing: 10, breaths: 15, drift: 6, restDelay: 300, restBlend: 300,
    stairs: 70, jumpHeight: 40, jumpTime: 100, airControl: 100, landing: 40, landingTime: 260,
  });
});

test("walking and sprinting each sound once at the low point of the same stride", () => {
  const cycle = motion.initialStepCycle();
  let travel = 0;
  let count = 0;
  for (let tick = 0; tick < 600; tick++) {
    const sprinting = tick >= 157 && tick < 433;
    const distance = sprinting ? running : walking;
    const stride = sprinting ? config.FOOTSTEP_INTERVAL_SPRINT : config.FOOTSTEP_INTERVAL_WALK;
    motion.advanceStepCycle(cycle, true, distance, walking, sprinting);
    travel += distance / stride;
    const amplitude = defaultMotion.bob / 1000 * (1 + cycle.running * (defaultMotion.runMotion / 100 - 1));
    assert.ok(Math.abs(cycle.bobTarget) <= amplitude + 1e-12);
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
  for (let tick = 0; tick < Math.ceil(0.5 * config.FOOTSTEP_INTERVAL_WALK / walking) - 1; tick++) advance(walking);
  advance(0);
  assert.equal(cycle.pending, null);
  advance(walking);
  assert.equal(motion.consumeStepSound(cycle, 350), "step", "a blocked tick must not restart the walk");
  for (let tick = 0; tick < 600; tick++) advance(0.01 / 60);
  assert.equal(cycle.pending, null, "wall jitter is not a step");
  assert.equal(cycle.bobTarget, 0);
  for (let tick = 0; tick < Math.ceil(0.5 * config.FOOTSTEP_INTERVAL_WALK / walking) - 1; tick++) advance(walking);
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

test("a flick lags, overshoots once and settles at the requested angle across frame rates", () => {
  function trace(fps, settings = defaultMotion) {
    const state = look.initialLookMotion(0);
    look.pushLook(state, 0.28, 0, 0, -1.5, 1.5, settings);
    let yaw = 0;
    const samples = [];
    for (let frame = 1; frame <= fps * 2; frame++) {
      look.advanceLook(state, frame * 1000 / fps, settings);
      yaw += look.takeRotation(state.yaw);
      if (frame % (fps / 30) === 0) samples.push([yaw, state.bank]);
    }
    return samples;
  }
  const reference = trace(30);
  assert.ok(reference[0][0] > 0 && reference[0][0] < 0.28);
  assert.ok(reference[2][0] > 0.28 && reference[2][0] < 0.30);
  assert.ok(Math.abs(reference.at(-1)[0] - 0.28) < 1e-8);
  const bankPeak = Math.max(...reference.map(([, bank]) => bank));
  assert.ok(reference[0][1] > 0 && reference.at(-1)[1] < 1e-6);
  assert.equal(reference[2][1], bankPeak, "the head should lean furthest at 100 ms");
  for (const fps of [60, 120, 240]) {
    trace(fps).forEach(([yaw, bank], index) => {
      assert.ok(Math.abs(yaw - reference[index][0]) < 1e-7);
      assert.ok(Math.abs(bank - reference[index][1]) < 1e-7);
    });
  }
  assert.equal(trace(60, { ...defaultMotion, delay: 0 })[0][0], 0.28);
  assert.ok(trace(60, { ...defaultMotion, rebound: 0 }).every(([angle]) => angle <= 0.28000001));
});

test("rapid reversals conserve yaw, pitch contacts stop cleanly and unlocking discards pending movement", () => {
  const state = look.initialLookMotion(0);
  look.pushLook(state, 4, 2, 0, -1.5, 1.5, defaultMotion);
  look.advanceLook(state, 8, defaultMotion);
  const first = look.takeRotation(state.yaw);
  assert.ok(first >= 3.68 && first < 4);
  look.pushLook(state, -5, 0, 0, -1.5, 1.5, defaultMotion);
  look.advanceLook(state, 100, defaultMotion);
  assert.equal(look.takePitch(state, 0, -1.5, 1.5), 1.5);
  look.advanceLook(state, 1200, defaultMotion);
  assert.equal(look.takePitch(state, 1.5, -1.5, 1.5), 1.5);
  assert.ok(Math.abs(first + look.takeRotation(state.yaw) + 1) < 1e-8);
  const fresh = look.initialLookMotion(1200);
  assert.equal(look.takeRotation(fresh.yaw), 0);
  assert.equal(fresh.bank, 0);
});

test("floor smoothing absorbs both directions without filtering a jump, a fall or a teleport", () => {
  for (const step of [-0.2, 0.2]) {
    const state = motion.initialFloorMotion();
    const advance = (y, grounded = true) => motion.smoothFloor(state, y, grounded, 1 / 60, defaultMotion.stairs);
    assert.equal(advance(0), 0);
    const first = advance(step);
    assert.ok(first * step < 0 && Math.abs(first) < Math.abs(step));
    for (let frame = 0; frame < 30; frame++) advance(step);
    assert.ok(Math.abs(state.offset) < 1e-5);
    advance(0);
    assert.equal(advance(step, false), 0);
    assert.equal(advance(0), 0);
    assert.equal(advance(4), 0);
  }
});

test("stride tuning shifts both feet and audio together, and invalid settings cannot poison physics", () => {
  const values = normalizeMotionValues({ walk: NaN, bob: 800, stride: 80, delay: -20, sway: 12 });
  assert.equal(values.walk, defaultMotion.walk);
  assert.equal(values.bob, 60);
  assert.equal(values.delay, 0);
  const cycle = motion.initialStepCycle();
  const contacts = [];
  for (let tick = 0; tick < 100; tick++) {
    motion.advanceStepCycle(cycle, true, walking, walking, false, values);
    if (motion.consumeStepSound(cycle, tick * 1000 / 60)) contacts.push(Math.sign(cycle.swayTarget));
  }
  assert.deepEqual(contacts, [-1, 1, -1]);
});

test("rest motion has a timed onset and consistent breathing rate, and fades during movement", () => {
  for (const fps of [30, 60, 144]) {
    const view = motion.initialViewMotion();
    const settings = { ...defaultMotion, restDelay: 500, breaths: 15 };
    const frame = idle => motion.advanceViewMotion(view, settings, idle, 0, 0, 1 / fps);
    for (let i = 0; i < fps / 2 - 1; ++i) frame(true);
    assert.equal(view.breath, 0);
    assert.equal(view.drift, 0);
    frame(true);
    for (let i = 0; i < fps; ++i) frame(true);
    assert.ok(Math.abs(view.phase - Math.PI / 2) < 1e-9);
    assert.ok(view.breath > 0.003 && view.breath < settings.breathing / 1000);
    assert.ok(view.drift > 0);
    for (let i = 0; i < fps * 3; ++i) frame(false);
    assert.ok(Math.abs(view.breath) < 1e-6 && Math.abs(view.drift) < 1e-6);
  }
});

test("jump height follows the slider at the fixed physics rate and never exceeds the authored maximum", () => {
  const dt = 1 / 60;
  for (const jumpHeight of [15, 25, 32, 40]) {
    for (const jumpTime of [70, 85, 100]) {
      const launch = motion.jumpLaunch({ ...defaultMotion, jumpHeight, jumpTime }, dt);
      let y = 0, apex = 0, speed = launch.velocity;
      for (let i = 0; i < 60; i++) {
        speed -= launch.gravity * dt;
        y += speed * dt;
        apex = Math.max(y, apex);
      }
      assert.ok(Math.abs(apex - jumpHeight / 100) < 0.0012);
      assert.ok(apex <= 0.4);
    }
  }
});

test("a hard landing compresses once and fully recovers, with adjustable landing strength", () => {
  const view = motion.initialViewMotion();
  view.impact = 1;
  const settings = { ...defaultMotion, landing: 45, landingTime: 400 };
  motion.advanceViewMotion(view, settings, false, 0, 0, 0.1);
  assert.ok(Math.abs(view.dip - 0.045) < 1e-10);
  motion.advanceViewMotion(view, settings, false, 0, 0, 0.3);
  assert.equal(view.dip, 0);
  view.impactAge = 0;
  motion.advanceViewMotion(view, { ...settings, landing: 0 }, false, 0, 0, 0.1);
  assert.equal(view.dip, 0);
});

test("sprint amplitude changes independently of stride sounds, and zero overall motion removes rebound", () => {
  const cycle = motion.initialStepCycle();
  const settings = { ...defaultMotion, runMotion: 0, amount: 0 };
  for (let i = 0; i < 150; ++i) motion.advanceStepCycle(cycle, true, running, walking, true, settings);
  assert.equal(cycle.pending, "step");
  assert.ok(Math.abs(cycle.surgeTarget) + Math.abs(cycle.swayTarget) + Math.abs(cycle.bobTarget) < 1e-6);
  const state = look.initialLookMotion(0);
  look.pushLook(state, 0.3, 0, 0, -1.5, 1.5, settings);
  look.advanceLook(state, 100, settings);
  assert.ok(look.takeRotation(state.yaw) <= 0.3);
});

test("old locks gain defaults and unsaved changes can be reverted without writing preview state", async () => {
  const data = new Map([["spaceMotionSettings", JSON.stringify({ walk: 2.4, bob: 20 })]]);
  const localStorage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  globalThis.window = { localStorage };
  try {
    const store = await import("../../src/space/spaceMotionSettings.ts?test=saved");
    assert.equal(store.readMotion().locked, true);
    assert.equal(store.readMotion().values.walk, 2.4);
    assert.equal(store.readMotion().values.breaths, defaultMotion.breaths);
    store.editMotion({ walk: 3 });
    assert.equal(store.readMotion().values.walk, 2.4);
    store.toggleMotionLock();
    store.editMotion({ walk: 2.77 });
    assert.equal(store.readMotion().values.walk, 2.75);
    store.restoreMotion();
    assert.equal(store.readMotion().values.walk, 2.4);
    assert.equal(store.readMotion().locked, true);
    store.toggleMotionLock();
    store.setGaitPreview("sprint");
    store.editMotion({ breaths: 18 });
    assert.equal(store.toggleMotionLock(), true);
    assert.deepEqual(JSON.parse(data.get("spaceMotionSettings")), { ...defaultMotion, walk: 2.4, bob: 20, breaths: 18 });
    store.toggleMotionLock();
    localStorage.setItem = () => { throw new Error("blocked"); };
    assert.equal(store.toggleMotionLock(), false);
    assert.equal(store.readMotion().locked, false);
  } finally {
    delete globalThis.window;
  }
});
