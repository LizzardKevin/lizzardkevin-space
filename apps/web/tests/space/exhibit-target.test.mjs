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
