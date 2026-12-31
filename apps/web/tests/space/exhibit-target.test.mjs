import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { importSourceModule, publicPath, readSourceFile } from "../helpers/projectPaths.mjs";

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
  const { bindSceneExhibitId } = await importSourceModule("scenes/exhibits/exhibitPlacement.ts");
  const { targetsTurntable } = await importSourceModule("scenes/gallery/exhibitSelectorMotion.ts");
  const model = new THREE.Group();
  const glass = new THREE.Mesh(), deck = new THREE.Mesh(), print = new THREE.Mesh();
  const selector = new THREE.Mesh(), projector = new THREE.Mesh();
  model.add(glass, deck);
  model.userData.onTurntable = true;
  bindSceneExhibitId(model, "arch_lunar_station");
  print.userData.exhibitId = "arch_lunar_station";
  print.userData.disableExhibitHoverHighlight = true;
  selector.userData.interactionKind = "selector";
  projector.userData.interactionKind = "projector";
  const hit = (object, distance = 2) => ({ object, distance });
  const first = resolveAimTarget(hit(glass), null);
  assert.equal(first.object, model);
  assert.equal(resolveAimTarget(hit(deck), first), first);
  assert.equal(resolveAimTarget(hit(deck, 6), first), null);
  assert.equal(resolveAimTarget(hit(print, 6), first), null);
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

test("every gallery work has a cloud, photographs and a unique STUDIO address", async () => {
  const items = JSON.parse(readSourceFile("space/volume/collection.json"));
  const manifest = JSON.parse(readFileSync(publicPath("exhibits/manifest.json"), "utf8"));
  assert.deepEqual(Object.keys(items).sort(), manifest.exhibits.map(e => e.exhibitId).sort());
  const files = new Set();
  const addresses = new Set();
  for (const [id, item] of Object.entries(items)) {
    files.add(id + ".bin");
    for (const image of item.images) {
      if (image.startsWith("/volumes/")) files.add(image.slice("/volumes/".length));
    }
    assert.ok(item.images.length && item.images.every(image => existsSync(publicPath(image))), id + " needs all selected frames");
    assert.ok(item.note?.trim(), id + " needs its author's note");
    assert.ok(item.noteEn?.trim() && !/\p{Script=Han}/u.test(item.noteEn), id + " needs its complete English note");
    const address = item.medium + item.number;
    assert.ok(!addresses.has(address), id + " has a duplicate STUDIO address");
    addresses.add(address);
  }
  assert.deepEqual(new Set(readdirSync(publicPath("volumes"))), files,
    "Keep only mounted clouds and their selected frames under public/volumes");
  assert.deepEqual(addresses, new Set([
    "vinyl01A","vinyl01B","vinyl02A","vinyl02B","vinyl03A","vinyl03B",
    "vinyl04A","vinyl04B","vinyl05A","vinyl05B","vinyl06A","vinyl06B","sd01","usb01","usb02","usb03",
  ]));
  assert.equal(items.arch_sky_village.number, "06A");
  assert.equal(items.game_twin_gallery.number, "06B");
  assert.equal(items.photo_nyc_storybook.medium, "sd");
  assert.deepEqual(["game_shenzhen_waters", "tool_voxnip", "game_detective_study"].map(id => items[id].number), ["01", "02", "03"]);
});

test("the wall and its printing model share samples, not GPU resources or layer counts", async t => {
  const { cloudData, displayWork } = await importSourceModule("space/volume/cloudData.ts");
  const id = "arch_3d_printing_architecture";
  const fetches = t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url, "/volumes/" + id + ".bin");
    return new Response(readFileSync(publicPath(url)));
  });
  const load = animated => cloudData(displayWork(id, animated), new AbortController().signal);
  const first = await load(false);
  first.geometry.dispose();
  const second = await load(true);
  assert.equal(fetches.mock.callCount(), 1);
  assert.notEqual(first.geometry, second.geometry);
  assert.equal(first.geometry.attributes.position.array, second.geometry.attributes.position.array);
  assert.equal(first.geometry.instanceCount, 4);
  assert.equal(second.geometry.instanceCount, 3);
  for (const attr of Object.values(second.geometry.attributes)) assert.equal(attr.count, second.count);
  second.geometry.dispose();
});

test("only far outer margins may dismiss a work, never the central drag area", async () => {
  const { onOuterMargin } = await importSourceModule("space/volume/framing.ts");
  for (const [w, h] of [[2560,1271], [1120,740], [390,844]]) {
    assert.ok(onOuterMargin(w - 18,h - 19,w,h));
    assert.ok(onOuterMargin(12,h / 2,w,h));
    assert.ok(!onOuterMargin(w * .78,h * .71,w,h));
    assert.ok(!onOuterMargin(w + 2,h * .6,w,h));
  }
});

test("rotated volumes leave the title clear, including the 1120×740 diagonal drag", async () => {
  const { fitVolume } = await importSourceModule("space/volume/framing.ts");
  const { Matrix4, Matrix3, Euler } = await import("three");
  const items = JSON.parse(readSourceFile("space/volume/collection.json"));
  for (const id of Object.keys(items)) {
    const bytes = gunzipSync(readFileSync(publicPath("volumes", id + ".bin")));
    const count = bytes.readUInt32LE();
    assert.equal(bytes.length, 12 + count * (bytes.readUInt32LE(8) ? 14 : 11), id);
    const p = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) p[3*i+k] = bytes.readInt16LE(12+2*(i+k*count))/65534;
    }
    for (const [pitch,yaw] of [[.58,-.36], [.58+93*4.4/740, -.36+207*4.4/740], [1.52,.73], [-1.35,2.3]]) {
      const m = new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromEuler(new Euler(pitch,yaw))).elements;
      const { y, scale } = fitVolume(p, count, m, 1120, 740, 600, 740*.72);
      let low = 0, high = 740;
      for (let j = 0; j < p.length; j += 3) {
        const row = y - scale * (p[j]*m[1]+p[j+1]*m[4]+p[j+2]*m[7]);
        low = Math.max(row,low);
        high = Math.min(row,high);
      }
      assert.ok(high >= 40 && low <= 552, id + " needs room for the loose grains above its title");
      if (id === "arch_sky_village" && pitch === .58) assert.equal(scale, 740*.72);
    }
  }
});
