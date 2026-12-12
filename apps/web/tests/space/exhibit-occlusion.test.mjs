import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { importSourceModule } from "../helpers/projectPaths.mjs";

const { createExhibitOcclusion } = await importSourceModule("scenes/exhibits/accelerateExhibitRaycasts.ts");

function makeWall(name, z, visible = false) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 0.1), new THREE.MeshBasicMaterial());
  wall.name = name;
  wall.position.set(0, 0, z);
  wall.visible = visible;
  wall.updateMatrixWorld(true);
  return wall;
}

function makeTarget(z) {
  const target = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  target.name = "PROJECTOR_WALL_IMAGE";
  target.position.set(0, 0, z);
  target.updateMatrixWorld(true);
  return target;
}

function raycastFromCamera(camera) {
  const raycaster = new THREE.Raycaster();
  raycaster.near = 0;
  raycaster.far = 30;
  raycaster.firstHitOnly = true;
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  return raycaster;
}

function setup() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  return { scene, camera };
}

test("raycaster hits invisible COL_ meshes (occlusion carriers stay raycastable)", () => {
  const { scene, camera } = setup();
  const wall = makeWall("COL_WALL", 5, false);
  scene.add(wall);
  const hits = raycastFromCamera(camera).intersectObject(wall);
  assert.equal(hits.length > 0, true, "invisible COL_ mesh must still block interaction rays");
});

test("a COL_ wall closer than the projector blocks the direct line of sight", () => {
  const { scene, camera } = setup();
  const wall = makeWall("COL_WALL", 5, false);
  const target = makeTarget(2);
  scene.add(wall, target);

  const caster = raycastFromCamera(camera);
  const occlusion = createExhibitOcclusion(scene);
  const [hit] = caster.intersectObject(target);
  assert.equal(occlusion.isBlocked(caster, hit.distance), true);
  assert.equal(caster.far, 30, "do not clip the next frame's exhibit query");
  occlusion.dispose();
});

test("a COL_ wall farther than the projector does not occlude it", () => {
  const { scene, camera } = setup();
  const wall = makeWall("COL_WALL", 1, false);
  const target = makeTarget(5);
  scene.add(wall, target);

  const caster = raycastFromCamera(camera);
  const occlusion = createExhibitOcclusion(scene);
  const [hit] = caster.intersectObject(target);
  assert.equal(occlusion.isBlocked(caster, hit.distance), false);
  occlusion.dispose();
});

test("the active selector, glass and image never block their own controls", () => {
  const { scene, camera } = setup();
  scene.add(makeWall("COL_SELECTOR_MOVING_001", 3), makeWall("PROJECTOR_WALL_IMAGE", 4), makeWall("GLASS_01", 5));
  const occlusion = createExhibitOcclusion(scene);
  assert.equal(occlusion.isBlocked(raycastFromCamera(camera), 9), false);
  occlusion.dispose();
});

test("static walls below the exhibit threshold use exact accelerated hits and release on unmount", () => {
  const { scene, camera } = setup();
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(12, 12, 30, 30), new THREE.MeshBasicMaterial());
  wall.name = "COL_WALL_010";
  wall.visible = false;
  scene.add(wall);
  const caster = raycastFromCamera(camera);
  const original = wall.raycast;
  const occlusion = createExhibitOcclusion(scene);
  assert.notEqual(wall.raycast, original, "the 1800 triangle wall must not scan every face");
  for (const z of [4, 1, 0.05, 0.04, 0.06, -2]) {
    wall.position.z = z;
    wall.updateMatrixWorld();
    assert.equal(occlusion.isBlocked(caster, 10), z > 0.05, "respect the five-centimetre clearance");
    assert.equal(caster.far, 30);
  }
  caster.ray.direction.set(1, 0, 0);
  assert.equal(occlusion.isBlocked(caster, 25), false);
  occlusion.dispose();
  assert.equal(wall.raycast, original);
  assert.equal(wall.geometry.boundsTree, undefined);
  wall.geometry.dispose();
  wall.material.dispose();
});

test("walls beyond the first hit skip triangle scans and the caster keeps its own range", () => {
  const { scene, camera } = setup();
  const wall = makeWall("COL_WALL_A", -12);
  let tests = 0;
  wall._computeIntersections = () => { tests += 1; };
  scene.add(wall);
  const caster = raycastFromCamera(camera);
  const occlusion = createExhibitOcclusion(scene);
  assert.equal(occlusion.isBlocked(caster, 2), false);
  assert.equal(tests, 0);
  assert.equal(occlusion.isBlocked(caster, 28), false);
  assert.equal(tests, 1);
  assert.equal(caster.far, 30);
  occlusion.dispose();
});
