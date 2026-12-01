import assert from "node:assert/strict";
import test from "node:test";
import { importSourceModule } from "../helpers/projectPaths.mjs";

async function loadTransition() {
  try {
    return await importSourceModule("rendering/exhibitFocusTransition.ts");
  } catch (error) {
    if (error?.code === "ERR_MODULE_NOT_FOUND") assert.fail("the exhibit focus transition must exist");
    throw error;
  }
}

test("a newly aimed exhibit reaches full strength in one second", async () => {
  const { createFocusTransition, setFocusTarget, advanceFocusTransition } = await loadTransition();
  let state = setFocusTarget(createFocusTransition(), "lunar");
  assert.equal(state.strength, 0);
  state = advanceFocusTransition(state, 0.5);
  assert.equal(state.strength, 0.5);
  state = advanceFocusTransition(state, 0.5);
  assert.equal(state.strength, 1);
});

test("losing a target during fade-in fades from its current strength over half a second", async () => {
  const { createFocusTransition, setFocusTarget, advanceFocusTransition } = await loadTransition();
  let state = advanceFocusTransition(setFocusTarget(createFocusTransition(), "lunar"), 0.5);
  state = setFocusTarget(state, null);
  assert.equal(state.strength, 0.5);
  state = advanceFocusTransition(state, 0.25);
  assert.equal(state.strength, 0.25);
  state = advanceFocusTransition(state, 0.25);
  assert.equal(state.strength, 0);
});

test("reacquisition and changes between exhibits do not jump or restart the current transition", async () => {
  const { createFocusTransition, setFocusTarget, advanceFocusTransition } = await loadTransition();
  let state = advanceFocusTransition(setFocusTarget(createFocusTransition(), "lunar"), 0.5);
  state = setFocusTarget(state, "tree");
  assert.equal(state.strength, 0.5);
  state = advanceFocusTransition(state, 0.5);
  assert.equal(state.strength, 1);
  state = advanceFocusTransition(setFocusTarget(state, null), 0.25);
  state = setFocusTarget(state, "lunar");
  assert.equal(state.strength, 0.5);
  state = advanceFocusTransition(state, 1);
  assert.equal(state.strength, 1);
});

test("reduced motion uses a weak static vignette and no depth blur", async () => {
  const { createFocusTransition, setFocusTarget, resolveFocusEffect } = await loadTransition();
  const active = setFocusTarget(createFocusTransition(), "lunar");
  assert.deepEqual(resolveFocusEffect(active, true), { vignette: 0.35, depth: 0 });
  assert.deepEqual(resolveFocusEffect(setFocusTarget(active, null), true), { vignette: 0, depth: 0 });
});

test("exhibit focus is available through the shared gallery quality configuration", async () => {
  const { SPACE_QUALITY_CONFIG } = await importSourceModule("space/spaceVisualSettings.ts");
  assert.equal(SPACE_QUALITY_CONFIG.post.exhibitFocus?.enabled, true);
  assert.ok(SPACE_QUALITY_CONFIG.post.exhibitFocus.maxBlurPixels > 0);
});
