import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import {
  createExhibitSelector, isSelectorExhibitActive, sampleSelectorMotion, selectorOpeningOccupied,
  SELECTOR_OPENING_CENTER, SELECTOR_PIVOT,
} from "../../src/scenes/gallery/exhibitSelectorMotion.ts";
import { applyHomeAliveSelectorFrame, applyLunarSelectorFrame } from "../../src/scenes/gallery/exhibitSelectorTransform.ts";

test("the selector lowers, rotates one quarter turn, then raises the next platform", () => {
  const start = sampleSelectorMotion(0, 0, 1, 0);
  assert.deepEqual(start.extensions, [2, 0, 0, 0]);
  const lowered = sampleSelectorMotion(0, 0, 1, 2);
  assert.deepEqual(lowered.extensions, [0, 0, 0, 0]);
  assert.equal(lowered.angle, 0);
  const rotated = sampleSelectorMotion(0, 0, 1, 4);
  assert.equal(rotated.angle, Math.PI / 2);
  assert.deepEqual(rotated.extensions, [0, 0, 0, 0]);
  const done = sampleSelectorMotion(0, 0, 1, 6);
  assert.deepEqual(done.extensions, [0, 2, 0, 0]);
});

test("Lunar follows platform A when it lowers and the rotor turns", () => {
  const lunar = new THREE.Object3D();
  const authoredCenter = new THREE.Vector3(-19.763264, 22.226776, -8.542181);
  const at = (seconds) => {
    applyLunarSelectorFrame(lunar, sampleSelectorMotion(0, 0, 1, seconds));
    return authoredCenter.clone().applyMatrix4(lunar.matrix);
  };
  const raised = at(0);
  const lowered = at(2);
  const rotated = at(4);
  assert.ok(Math.abs(raised.x - SELECTOR_OPENING_CENTER[0]) < .001);
  assert.ok(Math.abs(raised.z - SELECTOR_OPENING_CENTER[2]) < .001);
  assert.ok(Math.abs(raised.y - lowered.y - 2) < 1e-9);
  assert.ok(Math.abs(rotated.y - (SELECTOR_PIVOT[1] - (lowered.z - SELECTOR_PIVOT[2]))) < 1e-9);
  assert.ok(Math.abs(rotated.z - (SELECTOR_PIVOT[2] + (lowered.y - SELECTOR_PIVOT[1]))) < 1e-9);
  assert.ok(at(6).distanceTo(rotated) < 1e-9);
});

test("busy input is discarded, and next/previous wrap without queuing", () => {
  const selector = createExhibitSelector();
  const advance = () => { for (let i = 0; i < 61; i++) selector.advance(.1); };
  assert.equal(selector.request(-1), true);
  assert.equal(selector.getSnapshot().target, 3);
  assert.equal(selector.request(1), false);
  advance();
  assert.deepEqual(selector.getSnapshot(), { slot: 3, target: 3, busy: false, phase: "idle" });
  assert.equal(selector.request(1), true);
  advance();
  assert.equal(selector.getSnapshot().slot, 0);
  assert.equal(selector.getFrame().angle, 0);
  assert.deepEqual(selector.getFrame().extensions, [2, 0, 0, 0]);
});

test("a long frame cannot skip the safety-critical stages", () => {
  const selector = createExhibitSelector();
  selector.request(1);
  selector.advance(10);
  assert.equal(selector.getSnapshot().phase, "lowering");
  assert.ok(selector.getFrame().extensions[0] > 1.9);
});

test("starting the solid opening barrier is blocked when a player overlaps it", () => {
  const [x, y, z] = SELECTOR_OPENING_CENTER;
  assert.equal(selectorOpeningOccupied(null), true);
  assert.equal(selectorOpeningOccupied([x, y + .9, z]), true);
  assert.equal(selectorOpeningOccupied([x + 1.5, y + .9, z]), true);
  assert.equal(selectorOpeningOccupied([x + 1.7, y + .9, z]), false);
  assert.equal(selectorOpeningOccupied([x, y + 8, z]), false);
});


test("Home Alive rides the B support and is targetable only when B is raised and idle", () => {
  const home = new THREE.Object3D();
  const corner = new THREE.Vector3(5.372101, 0, 5.219700);
  const raised = sampleSelectorMotion(0, 0, 1, 6);
  applyHomeAliveSelectorFrame(home, raised);
  const contact = corner.clone().applyMatrix4(home.matrix);
  assert.ok(Math.abs(contact.y - 22.226776) < 1e-5);
  assert.ok(Math.abs(contact.x - SELECTOR_OPENING_CENTER[0]) < 1.312);
  assert.ok(Math.abs(contact.z - SELECTOR_OPENING_CENTER[2]) < 1.312);
  const roof = corner.clone().add(new THREE.Vector3(0, 10.2108, 0)).applyMatrix4(home.matrix);
  assert.ok(Math.abs(roof.y - contact.y - 1.327404) < 1e-5);
  applyHomeAliveSelectorFrame(home, sampleSelectorMotion(1, 1, 1, 2));
  assert.ok(Math.abs(corner.clone().applyMatrix4(home.matrix).y - (contact.y - 2)) < 1e-5);

  const selector = createExhibitSelector();
  for (const direction of [1, 1, -1, -1]) {
    selector.request(direction);
    assert.equal(isSelectorExhibitActive("arch_the_home_alive", selector.getSnapshot()), false);
    assert.equal(isSelectorExhibitActive("arch_lunar_station", selector.getSnapshot()), false);
    for (let i = 0; i < 61; i++) selector.advance(.1);
    const state = selector.getSnapshot();
    assert.equal(isSelectorExhibitActive("arch_lunar_station", state), state.slot === 0);
    assert.equal(isSelectorExhibitActive("arch_the_home_alive", state), state.slot === 1);
    assert.equal(isSelectorExhibitActive("arch_treehabitat", state), true);
  }
});
