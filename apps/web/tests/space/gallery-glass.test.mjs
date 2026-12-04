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
