import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readSourceFile } from "../helpers/projectPaths.mjs";

// Execute the actual parent policy, without mounting WebGPU/physics in Node.
function policy(overrides = {}) {
  const source = readSourceFile("pages/SpaceDesktopExperience.tsx");
  const start = source.indexOf("  const isHovering =");
  const end = source.indexOf("  const projectorHintVisible =", start);
  return vm.runInNewContext(`${source.slice(start, end)}; ({ controlsEnabled, pointerControlsEnabled, onboardingEnabled });`, {
    entered: true, arrival: null, movingDuringArrival: false, overlay: { isOverlayOpen: false }, routeBlocked: false,
    pointerLockUnavailable: false, dailyResumePose: null, onboardingCompleted: false,
    volume: null, exhibitTarget: null, ...overrides,
  });
}

test("the corridor opens walking and looking early without enabling exhibits or crossing overlays", () => {
  const assembling = { entered: false, arrival: {} };
  assert.equal(policy(assembling).pointerControlsEnabled, false);
  const interactive = { ...assembling, movingDuringArrival: true };
  assert.equal(policy(interactive).pointerControlsEnabled, true);
  assert.equal(policy(interactive).controlsEnabled, false);
  assert.equal(policy(interactive).onboardingEnabled, true);
  for (const block of [{ volume: { id: "arch_sky_village" } }, { routeBlocked: true }, { pointerLockUnavailable: true }, { overlay: { isOverlayOpen: true } }]) {
    const state = policy({ ...interactive, ...block });
    assert.equal(state.pointerControlsEnabled, false);
    assert.equal(state.onboardingEnabled, false);
  }
});

test("incomplete onboarding hides on Profile, DevStories and Work and returns unchanged", () => {
  for (const page of ["profile", "devstories", "work"]) {
    assert.equal(policy({ routeBlocked: true, overlay: { isOverlayOpen: true } }).onboardingEnabled, false, page);
    assert.equal(policy().onboardingEnabled, true, `${page} return`);
  }
  assert.equal(policy({ dailyResumePose: {}, onboardingCompleted: true }).onboardingEnabled, false);
  assert.equal(policy({ dailyResumePose: {}, onboardingCompleted: false }).onboardingEnabled, true,
    "a returning visitor can explicitly practice at their saved position");
  assert.equal(policy({ onboardingCompleted: true }).onboardingEnabled, false);
});
