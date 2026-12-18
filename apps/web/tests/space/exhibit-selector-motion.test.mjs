import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { publicPath, projectPath } from "../helpers/projectPaths.mjs";
import {
  canOpenExhibit, targetsTurntable, createExhibitSelector, isSelectorExhibitActive, sampleSelectorMotion, selectorOpeningOccupied,
  SELECTOR_OPENING_CENTER, SELECTOR_OPENING_HALF_WIDTH, SELECTOR_PIVOT, SELECTOR_EXHIBIT_IDS,
} from "../../src/scenes/gallery/exhibitSelectorMotion.ts";
import { applyHomeAliveSelectorFrame, applyLunarSelectorFrame, selectorTransforms } from "../../src/scenes/gallery/exhibitSelectorTransform.ts";

test("a wall print opens independently of the turntable showing the same work", () => {
  const selector = createExhibitSelector();
  const targets = SELECTOR_EXHIBIT_IDS.map(exhibitId => {
    const photo = { exhibitId, interactionKind:"exhibit", object:new THREE.Group() };
    const model = { ...photo, object:new THREE.Group() };
    model.object.userData.onTurntable = true;
    return { photo, model };
  });
  function check() {
    const state = selector.getSnapshot();
    for (const [slot, {photo, model}] of targets.entries()) {
      assert.equal(targetsTurntable(photo), false, "A corridor photo must never offer Q/E or change the platform");
      assert.equal(canOpenExhibit(photo, state), true);
      assert.equal(targetsTurntable(model), true);
      assert.equal(canOpenExhibit(model, state), !state.busy && slot === state.slot);
    }
  }
  check();
  selector.request(1);
  check();
});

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

test("C and D rise upright on the same face as B and present only the finished selection", () => {
  const selector = createExhibitSelector();
  assert.equal(selector.getSnapshot().slot, 0);
  for (const direction of [-1, -1, 1, 1, 1, 1]) {
    const from = selector.getSnapshot().slot;
    assert.ok(selector.request(direction));
    for (let i = 0; i < 59; i++) selector.advance(.1);
    assert.equal(selector.getSnapshot().slot, from);
    for (const id of SELECTOR_EXHIBIT_IDS) assert.equal(isSelectorExhibitActive(id, selector.getSnapshot()), false);
    for (let i = 0; i < 3; i++) selector.advance(.1);
    const slot = (from + direction + 4) % 4;
    assert.equal(selector.getSnapshot().slot, slot);
    SELECTOR_EXHIBIT_IDS.forEach((id, index) => assert.equal(isSelectorExhibitActive(id, selector.getSnapshot()), index === slot));
    if (slot < 2) continue;
    const model = new THREE.Object3D();
    model.scale.setScalar(.01);
    selectorTransforms[slot](model, selector.getFrame());
    const origin = new THREE.Vector3().applyMatrix4(model.matrix);
    const top = new THREE.Vector3(0, 100, 0).applyMatrix4(model.matrix);
    assert.ok(origin.distanceTo(new THREE.Vector3(...SELECTOR_OPENING_CENTER).add(new THREE.Vector3(0, .25, 0))) < 1e-5);
    assert.ok(top.sub(origin).distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-5);
  }
});

test("both new solids fit the opening and share bounds and drawing captions with their work pages", async () => {
  const { exhibits } = JSON.parse(readFileSync(publicPath("exhibits", "manifest.json"), "utf8"));
  const sources = JSON.parse(readFileSync(projectPath("docs/design/selector-projects/asset-sources.json"), "utf8"));
  for (const [slot, id] of SELECTOR_EXHIBIT_IDS.entries()) {
    if (slot < 2) continue;
    const source = sources["ABCD"[slot]];
    assert.equal(source.id, id);
    const { scene: placement, media, type } = exhibits.find(item => item.exhibitId === id);
    assert.equal(type, "model3d");
    const bytes = readFileSync(publicPath(placement.modelUrl.slice(1)));
    const exportedHash = createHash("sha256").update(bytes).digest("hex");
    assert.equal(source.model.sha256, exportedHash);
    assert.equal(source.pointCloud.sampledModelSha256, exportedHash);
    const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
    const bounds = new THREE.Box3().setFromObject(gltf.scene);
    const size = bounds.getSize(new THREE.Vector3());
    assert.ok(Math.abs(bounds.min.y) < .001 && Math.abs(bounds.max.x + bounds.min.x) < .001 && Math.abs(bounds.max.z + bounds.min.z) < .001);
    const span = Math.max(size.x, size.z) * placement.scale;
    assert.ok(span > 2 && span < 2 * SELECTOR_OPENING_HALF_WIDTH, id + " should fill the platform within its face");
    let faces = 0;
    const finishes = new Set();
    gltf.scene.traverse(object => {
      if (!object.isMesh) return;
      faces += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3;
      finishes.add(object.material);
    });
    assert.ok(faces > 0 && faces <= 50_000);
    assert.ok([...finishes].some(material => material.transparent) && finishes.size > 2);
    const cache = readFileSync(publicPath("particles", id + ".particles.bin"));
    assert.equal(createHash("sha256").update(cache).digest("hex"), source.pointCloud.sha256);
    assert.equal(cache.toString("ascii", 0, 4), "PVB1");
    assert.equal(cache.readUInt32LE(8), 50_000);
    assert.equal(cache.length, 36 + 50_000 * 28);
    if (id === "arch_antarctic_station") {
      const terrain = gltf.scene.getObjectByName("Antarctic_Station_terrain");
      assert.ok(terrain?.isMesh, "Include the original snow surface when exporting the station");
      const points = terrain.geometry.getAttribute("position");
      const elevations = new Set();
      for (let i = 0; i < points.count; i++) elevations.add(Math.round(points.getY(i)));
      assert.ok(elevations.size > 25, "Preserve the slope across the site");
      const cuts = new Map();
      for (let i = 0; i < 50_000; i++) {
        const y = cache.readFloatLE(36 + i * 28 + 4);
        if (y >= 5 && y <= 37.5 && y % 2.5 === 0) cuts.set(y, (cuts.get(y) ?? 0) + 1);
      }
      assert.equal([...cuts.values()].filter(n => n > 400).length, 14, "Bake the 2.5 m snow contours into the cloud");
    }
    for (const [i, value] of [...bounds.min.toArray(), ...bounds.max.toArray()].entries()) {
      assert.ok(Math.abs(cache.readFloatLE(12 + 4 * i) - value) < 1, id + " sampled cloud should match the metric source");
    }
    const content = JSON.parse(readFileSync(publicPath("exhibits", id, "content.json"), "utf8"));
    assert.equal(new Set(media.imageUrls).size, media.imageUrls.length);
    assert.ok(media.imageUrls.length >= 4);
    for (const language of ["en", "zh"]) {
      assert.equal(media.imageCaptions[language].length, media.imageUrls.length);
      assert.deepEqual(media.imageCaptions[language], content.imageCaptions[language]);
    }
    for (const url of media.imageUrls) {
      const image = readFileSync(publicPath(url.slice(1)));
      assert.equal(image.toString("ascii", 8, 12), "WEBP");
      assert.ok(image.length < 2 * 1024 * 1024);
    }
  }
});
