import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { importSourceModule } from "../helpers/projectPaths.mjs";

test("clear and frosted architectural glass have one pale grey tint and distinct translucency", async () => {
  const { GALLERY_GLASS: { clear, frosted } } = await importSourceModule("scenes/gallery/galleryConfig.ts");
  assert.equal(clear.color, "#dcddde");
  assert.equal(frosted.color, clear.color);
  assert.ok(clear.opacity > 0 && clear.opacity < frosted.opacity && frosted.opacity <= 0.35);
  assert.ok(clear.roughness < frosted.roughness);
});

test("gallery glass keeps depth testing and does not obscure the material behind it", async () => {
  const style = await importSourceModule("scenes/gallery/galleryStyleMaterials.ts");
  const { GALLERY_GLASS } = await importSourceModule("scenes/gallery/galleryConfig.ts");

  const clear = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.32 });
  clear.name = "mat_glass_clear_soft";
  const clearMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), clear);
  clearMesh.name = "GLASS_BALUSTRADE_001";

  assert.equal(style.applyGalleryPreservedMaterialStyle(clearMesh), true);
  assert.equal(clear.opacity, GALLERY_GLASS.clear.opacity);
  assert.equal(clear.transparent, true, "glass stays in the transparent pass");

  const frosted = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.42 });
  frosted.name = "mat_glass_frosted_soft";
  const frostedMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), frosted);
  frostedMesh.name = "GLASS_RIBBON_002";

  assert.equal(style.applyGalleryPreservedMaterialStyle(frostedMesh), true);
  assert.equal(frosted.opacity, GALLERY_GLASS.frosted.opacity);

  for (const material of [clear, frosted]) {
    assert.equal(material.color.getHexString(), "dcddde");
    assert.equal(material.depthWrite, false);
    assert.equal(material.depthTest, true);
  }

  const arrayMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.32 })],
  );
  arrayMesh.name = "GLASS_STRIP_003";
  assert.equal(style.applyGalleryPreservedMaterialStyle(arrayMesh), true);
  assert.equal(arrayMesh.material[0].opacity, 1, "opaque slots are never made transparent");
  assert.equal(arrayMesh.material[1].opacity, GALLERY_GLASS.clear.opacity);
});

test("glass reflects the gallery without reflecting decals or perforated panels", async () => {
  const { applyGallerySceneMaterialStyle } = await importSourceModule("scenes/gallery/galleryStyleMaterials.ts");
  const { mountExhibitMaterials } = await importSourceModule("scenes/exhibits/exhibitMaterialOverrides.ts");
  const atlas = new THREE.Texture();
  const names = ["City_glazing", "Antarctic_windows", "Lunar_Glazing", "mat_treehabitat_glass_frosted",
    "UABB_Plan", "Green-moving parts / perforated"];
  const slots = names.map(name => new THREE.MeshStandardMaterial({ name, transparent: true, opacity: .21 }));
  const window = new THREE.Mesh(new THREE.BoxGeometry(), slots);
  const release = mountExhibitMaterials(window, "arch_uabb_exhibit", atlas);
  for (const [index, mat] of window.material.entries()) {
    assert.equal(Boolean(mat.emissiveNode && mat.opacityNode), index < 4, "Check reflection on " + mat.name);
    if (index < 4) assert.equal(mat.depthWrite, false);
  }
  release();
  assert.equal(window.material, slots);
  window.name = "GLASS_CLEAR_002";
  window.material = [slots[0], slots[3], new THREE.MeshStandardMaterial()];
  applyGallerySceneMaterialStyle(window, undefined, atlas);
  assert.ok(window.material[0].opacityNode && window.material[1].emissiveNode);
  assert.equal(window.material[2].transparent, false);
});

test("the atrium floor uses a hall camera even when the visitor starts in the entrance", async () => {
  const { mountFloorReflection } = await importSourceModule("scenes/gallery/floorReflection.ts");
  const { MeshStandardNodeMaterial } = await import("three/webgpu");
  const { vec3 } = await import("three/tsl");
  const camera = new THREE.PerspectiveCamera();
  camera.layers.set(2);
  const concrete = new MeshStandardNodeMaterial();
  concrete.colorNode = vec3(.2);
  const slab = new THREE.Mesh(new THREE.BoxGeometry(), concrete);
  slab.name = "ARCH_FLOOR_PLASTER_WHITE_001";
  const restore = mountFloorReflection(slab, camera);
  let found = false;
  slab.material.emissiveNode.traverse(node => {
    if (!node.reflector?.getVirtualCamera) return;
    found = true;
    assert.equal(node.reflector.getVirtualCamera(camera).layers.mask, 1);
  });
  assert.ok(found, "Use the live atrium reflection on the ground floor");
  restore();
  assert.equal(slab.material, concrete);
  assert.equal(camera.layers.mask, 4);
});

test("the main hall reveal runs continuously through the junction of both walls", async () => {
  const { mainHallReveal } = await importSourceModule("scenes/gallery/galleryGuides.ts");
  const liner = new THREE.Mesh(mainHallReveal(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  for (const z of [-1, 1]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(-4.8, 29.16, -5.659), new THREE.Vector3(0, 0, z));
    const hits = [-5.04, -4.801, -4.799, -4.06].map(x => {
      ray.ray.origin.x = x;
      return ray.intersectObject(liner)[0]?.distance;
    });
    assert.ok(hits.every(d => d > .95 && d < 1), "Keep the entire two-metre opening clear");
    assert.ok(Math.max(...hits) - Math.min(...hits) < .0001, "The threshold should not step at the joint");
  }
  liner.geometry.dispose();
  liner.material.dispose();
});
