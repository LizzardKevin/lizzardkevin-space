import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { importSourceModule, publicPath } from "../helpers/projectPaths.mjs";

const { accelerateExhibitRaycasts, createExhibitOcclusion } = await importSourceModule("scenes/exhibits/accelerateExhibitRaycasts.ts");
const { bindSceneExhibitId, EXHIBIT_INTERACTION_RAYCAST_FAR } = await importSourceModule("scenes/exhibits/exhibitPlacement.ts");
const { resolveAimTarget } = await importSourceModule("exhibits/exhibitTarget.ts");

test("the gallery stair landing and upper balconies can target the visible tower but not through the parapet", async (t) => {
  const loader = new GLTFLoader().register(() => ({
    name: "geometry-only",
    loadTexture: async () => new THREE.Texture(),
  }));
  async function model(file) {
    const bytes = readFileSync(publicPath(file));
    const { scene } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
    scene.updateMatrixWorld(true);
    return scene;
  }
  const gallery = await model("models/space_main.glb");
  const tower = await model("exhibits/arch_treehabitat/space_arch_treehabitat.glb");
  bindSceneExhibitId(tower, "arch_treehabitat");
  t.after(accelerateExhibitRaycasts(tower));
  const occlusion = createExhibitOcclusion(gallery);
  t.after(occlusion.dispose);
  const ray = new THREE.Raycaster();
  ray.far = EXHIBIT_INTERACTION_RAYCAST_FAR;
  ray.firstHitOnly = true;
  const targets = [tower];
  function aim(x, z, height) {
    ray.ray.origin.set(x, 30.637, z);
    ray.ray.direction.set(-12.59, height, -5.63).sub(ray.ray.origin).normalize();
    const [hit] = ray.intersectObjects(targets, true);
    assert.ok(hit && hit.distance > 5, "the ray must reach a real surface beyond the normal interaction range");
    return occlusion.isBlocked(ray, hit.distance) ? null : resolveAimTarget(hit, null);
  }
  for (const [x, z, height] of [[-.6, -5.7, 30.5], [-5.8, -5.7, 29.8], [-13.5, 2.8, 29.6]]) {
    const target = aim(x, z, height);
    assert.equal(target?.exhibitId, "arch_treehabitat");
    assert.equal(target.object, tower);
    assert.equal(aim(x, z, 26), null, "keep the wall and floor in front of the tower solid");
  }
  const nearer = makeTarget(-5.7);
  nearer.position.set(-7, 30.5, -5.7);
  nearer.updateMatrixWorld();
  bindSceneExhibitId(nearer, "another_work");
  targets.push(nearer);
  assert.equal(aim(-.6, -5.7, 30.5)?.object, nearer);
  nearer.userData.exhibitMaxDistance = 5;
  assert.equal(aim(-.6, -5.7, 30.5), null, "do not reach through an out-of-range model");
});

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
