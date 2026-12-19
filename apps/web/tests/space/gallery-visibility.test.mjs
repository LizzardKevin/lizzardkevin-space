import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { publicPath } from "../helpers/projectPaths.mjs";
import { opaqueFaces, behindWall, mountSightlines } from "../../src/scenes/gallery/gallerySightlines.ts";
import { mountStaticBatches } from "../../src/scenes/gallery/galleryBatches.ts";
import { mountGalleryViewLayers } from "../../src/scenes/gallery/galleryViewLayers.ts";
import { applyDaylightCharts } from "../../src/scenes/gallery/galleryDaylight.ts";
import { prepareGalleryScene } from "../../src/scenes/gallery/prepareGalleryScene.ts";

function bytes(name) {
  const data = readFileSync(publicPath("models", name));
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
}
const { scene } = await new GLTFLoader().parseAsync(bytes("space_main.glb"), "");
applyDaylightCharts(scene, bytes("light-charts.bin"));
scene.updateMatrixWorld(true);

// Check every interval between projected triangle vertices, including narrow
// cuts and the last millimetre inside both ends. A sheet crossing a doorway
// would otherwise suppress the first visible part of an exhibit.
function projectedTriangles(root, [axis, level, side, u0, v0, u1, v1]) {
  const patches = [];
  const u = axis === 0 ? 1 : 0,
    v = axis === 2 ? 1 : 2;
  root.traverseVisible((o) => {
    if (!o.isMesh || !/^(ARCH_(WALL|FLOOR|CEILING)|PLASTER)_/.test(o.name)) return;
    const geometry = o.geometry;
    const pos = geometry.attributes.position;
    const count = geometry.index?.count ?? pos.count;
    function point(j) {
      return new THREE.Vector3()
        .fromBufferAttribute(pos, geometry.index ? geometry.index.getX(j) : j)
        .applyMatrix4(o.matrixWorld)
        .toArray();
    }
    for (let i = 0; i < count; i += 3) {
      const a = point(i);
      if (Math.abs(a[axis] - level) > 0.0007) continue;
      const b = point(i + 1),
        c = point(i + 2);
      if (Math.abs(b[axis] - level) > 0.0007 || Math.abs(c[axis] - level) > 0.0007) continue;
      const normal = ((b[u] - a[u]) * (c[v] - a[v]) - (b[v] - a[v]) * (c[u] - a[u])) * (axis === 1 ? -1 : 1);
      if (
        normal * side <= 0 ||
        Math.max(a[u], b[u], c[u]) < u0 ||
        Math.min(a[u], b[u], c[u]) > u1 ||
        Math.max(a[v], b[v], c[v]) < v0 ||
        Math.min(a[v], b[v], c[v]) > v1
      )
        continue;
      patches.push([a, b, c].map((p) => [p[u], p[v]]));
    }
  });
  return patches;
}

function checkSlice(triangles, x, low, high, wall) {
  const spans = [];
  for (const t of triangles) {
    const y = [];
    for (let i = 0; i < 3; i++) {
      const [a, b] = t[i],
        [c, d] = t[(i + 1) % 3];
      if (a <= x === c <= x) continue;
      y.push(b + ((x - a) * (d - b)) / (c - a));
    }
    if (y.length === 2) spans.push([Math.min(...y), Math.max(...y)]);
  }
  let edge = low;
  for (const [a, b] of spans.sort((a, b) => a[0] - b[0])) {
    if (a > edge + 0.0003) break;
    edge = Math.max(edge, b);
    if (edge >= high - 0.0003) return;
  }
  assert.fail("Trim the opaque face " + wall.join(",") + " around the opening at " + x + ", " + edge);
}

test("all visibility planes are covered by front-facing opaque architecture in the actual GLB", () => {
  for (const wall of opaqueFaces) {
    const [, , , u0, v0, u1, v1] = wall;
    const t = projectedTriangles(scene, wall);
    const xs = [
      ...new Set([
        u0,
        ...t
          .flat()
          .map((p) => p[0])
          .filter((x) => x > u0 && x < u1),
        u1,
      ]),
    ].sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) {
      const width = xs[i] - xs[i - 1];
      if (width < 0.0001) continue;
      for (const s of [0.0001, 0.5, 0.9999]) checkSlice(t, xs[i - 1] + s * width, v0, v1, wall);
    }
  }
});

test("keep a sightline through the main doors and restore every visible layer on a return visit", () => {
  const model = [[-19.1, 22, -4.2], [-17.8, 23.8, -2.6]];
  assert.ok(behindWall([-.51, 37.59, -22], ...model), "The first flight wall covers the lower exhibits");
  assert.ok(!behindWall([-.51, 37.59, -22], [-1, 29, -7], [.25, 31, -4]),
    "Leave the central landing visible from the first tread");
  assert.ok(!behindWall([-17, 22.89, -5], ...model), "Show the same model from the aisle");
  assert.equal(behindWall([-0.51, 30.57, -5.55], [-10.5, 30.12, -6.1], [-9.8, 30.88, -5.21]), false);
  assert.equal(behindWall([-19.76, 34.34, 10.2], [-20.9, 26.4, 9.1], [-19.7, 27.3, 10.6]), true);
  for (const x of [-27.4, -12.12]) {
    assert.equal(
      behindWall([x, 34.3, 12.3], [x - 0.4, 30.3, 6.6], [x + 0.4, 31.1, 7.2]),
      false,
      "Preserve the sightline down both flights from the upper landing",
    );
  }
  assert.equal(behindWall([-21.8, 34.34, 12.9], [-32, 40, -15], [-8, 40.6, 2]), true);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 1.5));
  mesh.position.set(-20.3, 26.85, 9.85);
  mesh.layers.enable(3);
  const saved = mesh.layers.mask;
  const binding = mountSightlines(mesh);
  const eye = new THREE.Vector3(-19.76, 34.34, 10.2);
  binding.update(eye);
  assert.ok(
    !mesh.layers.isEnabled(0) && mesh.layers.isEnabled(1),
    "Preserve shadow casters behind opaque floors",
  );
  binding.update(new THREE.Vector3(-19.76, 26.4, 12.6));
  assert.equal(mesh.layers.mask, saved);
  binding.update(eye);
  binding.restore();
  assert.equal(mesh.layers.mask, saved);
});

test("entering the empty corridor defers heavy models but never delays a resumed gallery view", async () => {
  const { approachDistance } = await import("../../src/scenes/exhibits/exhibitPlacement.ts");
  const { GALLERY_SPAWN } = await import("../../src/scenes/gallery/galleryConfig.ts");
  const eye = new THREE.Vector3(...GALLERY_SPAWN);
  const { exhibits } = JSON.parse(readFileSync(publicPath("exhibits/manifest.json"), "utf8"));
  const starts = exhibits
    .filter((e) => e.scene)
    .map((e) => {
      const centre = new THREE.Vector3(...e.scene.distanceCenter);
      assert.equal(
        eye.distanceTo(centre) <= approachDistance(eye, e.exhibitId),
        e.exhibitId === "arch_treehabitat",
      );
      assert.equal(approachDistance(centre, e.exhibitId), Infinity);
      for (let i = 0; i <= 7; i++) {
        const at = eye.clone();
        at.z += i;
        if (at.distanceTo(centre) <= approachDistance(at, e.exhibitId)) return i;
      }
      assert.fail("Prepare " + e.exhibitId + " before the entrance stairs");
    });
  assert.ok(new Set(starts).size > 1, "Avoid a single burst of requests");
});

test("both added architectural cases face an open bay on the real perimeter walk", async () => {
  const { ARCHIVE_MODELS } = await import("../../src/scenes/gallery/archiveInstallation.ts");
  const columns = scene.getObjectByName("ARCH_WALL_PLASTER_WHITE_010");
  assert.ok(columns, "Check against the atrium colonnade");
  for (const {
    id,
    base: [x, y, z],
  } of ARCHIVE_MODELS) {
    const path = z < -5 ? -14.55 : 3.14;
    for (const offset of [-0.8, 0, 0.8]) {
      const from = new THREE.Vector3(x + offset, y + 1.58, path);
      const towards = new THREE.Vector3(x, y + 1.01, z).sub(from);
      const distance = towards.length();
      const ray = new THREE.Raycaster(from, towards.normalize(), 0, distance);
      assert.equal(
        ray.intersectObject(columns, false).length,
        0,
        id + " should be visible between columns from the outer walk",
      );
    }
  }
});

test("preparing the first frame preserves camera layers and never reveals the shadow-only roof", async () => {
  const { prepareGalleryMaterials } = await import("../../src/rendering/prepareGalleryMaterials.ts");
  const group = new THREE.Scene();
  const material = new THREE.MeshStandardMaterial();
  const indexed = new THREE.Mesh(new THREE.BoxGeometry(), material);
  const same = new THREE.Mesh(indexed.geometry, material);
  const expanded = new THREE.Mesh(indexed.geometry.toNonIndexed(), material);
  const roof = new THREE.Mesh(indexed.geometry, new THREE.MeshBasicMaterial());
  roof.name = "atrium_roof_shadow";
  roof.layers.set(1);
  group.add(indexed, same, expanded, roof);
  const undo = prepareGalleryMaterials(group, 4);
  assert.ok(indexed.layers.isEnabled(2) && expanded.layers.isEnabled(2));
  assert.equal(same.layers.mask, 1);
  assert.equal(roof.layers.mask, 2);
  assert.ok(!expanded.frustumCulled && same.frustumCulled);
  undo();
  for (const mesh of [indexed, same, expanded]) {
    assert.ok(mesh.frustumCulled);
    assert.equal(mesh.layers.mask, 1);
  }
});

test("the entrance stair meets the landing without doubled end faces or breaks in the wall", () => {
  const front = scene.getObjectByName("ARCH_WALL_PLASTER_WHITE_031");
  for (const [id, side] of [["033", -1], ["034", 1]]) {
    const cheek = scene.getObjectByName("ARCH_WALL_PLASTER_WHITE_" + id);
    const across = new THREE.Raycaster(new THREE.Vector3(-.55, 29.27, -9), new THREE.Vector3(side, 0, 0));
    for (const z of [-9.28, -9.29]) {
      across.ray.origin.z = z;
      const wall = across.intersectObjects([front, cheek])[0];
      assert.ok(Math.abs(wall.distance - 1) < .001, "Keep both faces flush at the stair opening");
    }
    const through = new THREE.Raycaster(
      new THREE.Vector3(-.55 + side * 1.12, 29.27, -9), new THREE.Vector3(0, 0, -1), 0, .32,
    );
    assert.equal(through.intersectObject(cheek).length, 0, "Remove the hidden cap against the landing wall");
  }
});

test("white skylight grid, dark archive panels and lamp gain stay isolated from rails and passage light", async () => {
  const { GALLERY_TOON, GALLERY_LIGHT_EMISSIVE, GALLERY_ALUMINUM_MATERIAL } = await import("../../src/scenes/gallery/galleryConfig.ts");
  const { applyGallerySceneMaterialStyle, applyGalleryLightEmissiveIntensity } =
    await import("../../src/scenes/gallery/galleryStyleMaterials.ts");
  const { PROJECTOR_LENS } = await import("../../src/scenes/projector/projectorLayout.ts");
  const source = new THREE.MeshStandardMaterial();
  const group = new THREE.Group();
  const painted = (name) => {
    const mesh = scene.getObjectByName(name).clone();
    mesh.material = source;
    group.add(mesh);
    applyGallerySceneMaterialStyle(mesh);
    return mesh;
  };
  for (let i = 10; i <= 50; i++) {
    const grid = painted("METAL_ALUMINUM_0" + i);
    assert.equal("#" + grid.material.color.getHexString(), GALLERY_TOON.stylizedMaterials.wall);
  }
  for (let i = 51; i <= 54; i++) assert.equal(painted("METAL_ALUMINUM_0" + i).material, source);
  for (let i = 55; i <= 72; i++) {
    const panel = painted("METAL_ALUMINUM_0" + i);
    assert.equal("#" + panel.material.color.getHexString(), GALLERY_ALUMINUM_MATERIAL.color);
    assert.ok(panel.material.metalness > 0 && panel.material.metalness < .25);
  }
  const track = painted("METAL_ALUMINUM_075");
  assert.equal(track.material, source);
  const passage = painted("LIGHT_GENERIC_LIGHT_199");
  const roof = painted("LIGHT_GENERIC_LIGHT_198");
  const spot = painted("LIGHT_GENERIC_LIGHT_147");
  const lens = painted(PROJECTOR_LENS);
  const emitter = new THREE.Box3().setFromObject(lens).getCenter(new THREE.Vector3());
  assert.ok(emitter.distanceTo(new THREE.Vector3(-19.763, 32.402, 13.185)) < .01);
  applyGalleryLightEmissiveIntensity(group, GALLERY_LIGHT_EMISSIVE.intensity);
  assert.equal(passage.material.emissiveIntensity, GALLERY_LIGHT_EMISSIVE.intensity);
  assert.ok(roof.material.emissiveIntensity > passage.material.emissiveIntensity);
  assert.ok(spot.material.emissiveIntensity > roof.material.emissiveIntensity);
  assert.equal(lens.material, spot.material);
});

test("the projector stops scattering in the unlit frame, out of sight and after disposal", async () => {
  const { uniform } = await import("three/tsl");
  const { PROJECTOR_LENS } = await import("../../src/scenes/projector/projectorLayout.ts");
  const { createProjectorScattering } = await import("../../src/rendering/projectorScattering.ts");
  const room = new THREE.Scene();
  const slide = new THREE.Group();
  slide.position.set(-19.76, 30.03, 21.34);
  slide.scale.set(7.68, 5.76, 1);
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
  picture.name = "PROJECTOR_WALL_IMAGE";
  slide.add(picture);
  room.add(slide, scene.getObjectByName(PROJECTOR_LENS).clone());
  const camera = new THREE.PerspectiveCamera(65, 1.6, .1, 50);
  camera.position.set(-19.76, 29, 10);
  const volume = createProjectorScattering(room, uniform(camera.position), uniform(0));
  const update = () => {
    camera.updateMatrixWorld();
    const matrix = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
    return volume.update(new THREE.Frustum().setFromProjectionMatrix(matrix), camera.position);
  };
  assert.equal(update(), false);
  camera.lookAt(slide.position);
  assert.equal(update(), true);
  picture.material.opacity = 0;
  assert.equal(update(), false);
  picture.material.opacity = 1;
  slide.visible = false;
  assert.equal(update(), false);
  volume.dispose();
  assert.equal(room.getObjectByName("Projector dust"), undefined);
  picture.geometry.dispose();
  picture.material.dispose();
});

test("batch the authored static fittings without changing geometry, apertures or collision meshes", () => {
  prepareGalleryScene(scene);
  const wrapper = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  wrapper.add(scene);
  const restore = mountGalleryViewLayers(wrapper, scene, camera);
  function tally() {
    let count = 0;
    const trianglesByLayer = {};
    scene.traverseVisible((o) => {
      if (!o.isMesh) return;
      count++;
      const key = [o.layers.mask, o.castShadow, o.receiveShadow, o.material.uuid].join("/");
      trianglesByLayer[key] =
        (trianglesByLayer[key] ?? 0) + (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
    });
    return { count, trianglesByLayer };
  }
  const before = tally();
  const colliders = scene.children.filter((o) => o.name.startsWith("COL_"));
  assert.ok(colliders.length > 100);
  for (let i = 0; i < 2; i++) {
    const undo = mountStaticBatches(scene);
    const after = tally();
    assert.ok(after.count < before.count - 250, "Keep repeated fittings in batches");
    assert.deepEqual(after.trianglesByLayer, before.trianglesByLayer);
    assert.ok(colliders.every((o) => !o.visible));
    for (const n of [146, 198, 199]) assert.ok(scene.getObjectByName("LIGHT_GENERIC_LIGHT_" + n).visible);
    undo();
    assert.deepEqual(tally(), before);
  }
  restore();
});
