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

test("aim tracks the current physical target and reuses it across child meshes", async () => {
  const THREE = await import("three");
  const { resolveAimTarget } = await importSourceModule("exhibits/exhibitTarget.ts");
  const { targetsTurntable } = await importSourceModule("scenes/gallery/exhibitSelectorMotion.ts");
  const model = new THREE.Group();
  const glass = new THREE.Mesh(), deck = new THREE.Mesh(), print = new THREE.Mesh();
  const selector = new THREE.Mesh(), projector = new THREE.Mesh();
  model.add(glass, deck);
  for (const obj of [model, glass, deck, print]) obj.userData.exhibitId = "arch_lunar_station";
  model.userData.onTurntable = true;
  print.userData.disableExhibitHoverHighlight = true;
  selector.userData.interactionKind = "selector";
  projector.userData.interactionKind = "projector";
  const hit = (object, distance = 2) => ({ object, distance });
  const first = resolveAimTarget(hit(glass), null);
  assert.equal(first.object, model);
  assert.equal(resolveAimTarget(hit(deck), first), first);
  assert.equal(resolveAimTarget(hit(deck, 6), first), null);
  const wall = resolveAimTarget(hit(print), first);
  assert.notEqual(wall, first);
  assert.equal(wall.suppressHoverHighlight, true);
  assert.equal(targetsTurntable(wall), false);
  const moving = resolveAimTarget(hit(selector), wall);
  assert.equal(targetsTurntable(moving), true);
  assert.equal(resolveAimTarget(hit(selector), moving), moving);
  assert.equal(resolveAimTarget(undefined, moving), null);
  const screen = resolveAimTarget(hit(projector), moving);
  assert.equal(screen.interactionKind, "projector");
  assert.equal(targetsTurntable(screen), false);
  assert.equal(resolveAimTarget(hit(print), moving).object, print);
});
