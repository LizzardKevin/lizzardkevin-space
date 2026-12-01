import assert from "node:assert/strict";
import test from "node:test";
import { importSourceModule } from "../helpers/projectPaths.mjs";

async function loadFocusDepth() {
  try {
    return await importSourceModule("rendering/exhibitFocusDepth.ts");
  } catch (error) {
    if (error?.code === "ERR_MODULE_NOT_FOUND") assert.fail("the exhibit focus depth calculation must exist");
    throw error;
  }
}

test("the sharp depth range covers the exhibit thickness and follows camera movement", async () => {
  const THREE = await import("three");
  const { resolveFocusDepth } = await loadFocusDepth();
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.01, 200);
  camera.updateMatrixWorld(true);
  const bounds = new THREE.Box3(new THREE.Vector3(-1, -1, -6), new THREE.Vector3(1, 1, -4));
  const hit = new THREE.Vector3(0, 0, -4);
  const initial = resolveFocusDepth(camera, bounds, hit, 0);
  assert.deepEqual(initial, { near: 4, far: 6, focus: 4 });

  camera.position.z = 1;
  camera.updateMatrixWorld(true);
  const moved = resolveFocusDepth(camera, bounds, hit, 0);
  assert.deepEqual(moved, { near: 5, far: 7, focus: 5 });
});

test("focus bounds ignore invisible and collision meshes", async () => {
  const THREE = await import("three");
  const { computeVisibleExhibitBounds } = await loadFocusDepth();
  const root = new THREE.Group();
  const visible = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2));
  visible.position.z = -5;
  const collision = new THREE.Mesh(new THREE.BoxGeometry(100, 100, 100));
  collision.name = "COL_TEST";
  const hidden = new THREE.Mesh(new THREE.BoxGeometry(200, 200, 200));
  hidden.visible = false;
  root.add(visible, collision, hidden);
  const bounds = computeVisibleExhibitBounds(root);
  assert.deepEqual(bounds.min.toArray(), [-1, -1, -6]);
  assert.deepEqual(bounds.max.toArray(), [1, 1, -4]);
});

test("missing bounds still focus around the actual ray hit", async () => {
  const THREE = await import("three");
  const { resolveFocusDepth } = await loadFocusDepth();
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.01, 200);
  camera.updateMatrixWorld(true);
  assert.deepEqual(resolveFocusDepth(camera, new THREE.Box3(), new THREE.Vector3(0, 0, -3), 0.25), {
    near: 2.75, far: 3.25, focus: 3,
  });
});

test("only a currently hit exhibit feeds focus, without replacing the point every frame", async () => {
  const THREE = await import("three");
  const { updateExhibitFocusSample } = await loadFocusDepth();
  const ref = { current: null };
  const exhibit = { interactionKind: "exhibit", exhibitId: "lunar", object: new THREE.Group() };
  updateExhibitFocusSample(ref, exhibit, new THREE.Vector3(0, 0, -3));
  const point = ref.current.hitPoint;
  updateExhibitFocusSample(ref, exhibit, new THREE.Vector3(1, 0, -3));
  assert.equal(ref.current.hitPoint, point);
  assert.deepEqual(point.toArray(), [1, 0, -3]);
  updateExhibitFocusSample(ref, { interactionKind: "projector", object: new THREE.Group() }, point);
  assert.equal(ref.current, null);
  updateExhibitFocusSample(ref, exhibit, null);
  assert.equal(ref.current, null);
});

test("switching exhibits moves the far focus boundary smoothly over 0.3 seconds", async () => {
  const { startFocusDepthTransition, advanceFocusDepthTransition } = await loadFocusDepth();
  let depth = startFocusDepthTransition(null, 4);
  assert.equal(depth.currentFar, 4);
  depth = startFocusDepthTransition(depth.currentFar, 10);
  assert.equal(depth.currentFar, 4);
  depth = advanceFocusDepthTransition(depth, 10, 0.15);
  assert.equal(depth.currentFar, 7);
  depth = advanceFocusDepthTransition(depth, 10, 0.15);
  assert.equal(depth.currentFar, 10);
});
