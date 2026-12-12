import assert from "node:assert/strict";
import test from "node:test";
import { importSourceModule } from "../helpers/projectPaths.mjs";

test("exhibit targets retain their raycast identity without a label anchor", async () => {
  const THREE = await import("three");
  const target = await importSourceModule("exhibits/exhibitTarget.ts");

  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 0.1));
  const exhibitTarget = target.buildExhibitTarget(mesh, "arch_treehabitat");

  assert.equal(exhibitTarget.exhibitId, "arch_treehabitat");
  assert.equal(exhibitTarget.object, mesh);
  assert.equal("labelAnchor" in exhibitTarget, false);
});

test("detailed exhibits can use a bounded, gentler hover glow", async () => {
  const THREE = await import("three");
  const { resolveExhibitHoverIntensity } = await importSourceModule("exhibits/exhibitTarget.ts");
  const parent = new THREE.Group();
  const child = new THREE.Group();
  parent.add(child);
  assert.equal(resolveExhibitHoverIntensity(child), 0.35);
  parent.userData.exhibitHoverIntensity = 0.08;
  assert.equal(resolveExhibitHoverIntensity(child), 0.08);
  child.userData.exhibitHoverIntensity = 3;
  assert.equal(resolveExhibitHoverIntensity(child), 0.35);
  child.userData.exhibitHoverIntensity = -1;
  assert.equal(resolveExhibitHoverIntensity(child), 0);
});

test("a tall model is reachable at its entrance even when its centre is out of reach", async () => {
  const THREE = await import("three");
  const { isExhibitWithinRange } = await importSourceModule("exhibits/exhibitTarget.ts");
  const building = new THREE.Mesh(new THREE.BoxGeometry(2, 9, 2));
  building.position.y = 4.5;
  building.updateMatrixWorld();
  const eye = new THREE.Vector3(0, 1.6, 4.25);
  const ray = new THREE.Raycaster(eye, new THREE.Vector3(0, 0, -1));
  const [hit] = ray.intersectObject(building);
  assert.ok(eye.distanceTo(building.position) > 5);
  assert.equal(isExhibitWithinRange(hit.distance, hit.object), true);
  assert.equal(isExhibitWithinRange(5.01, hit.object), false);
});
