import * as THREE from "three";
import { architecturalGlass } from "./galleryReflections.ts";
import { bindExhibitIds } from "./bindExhibitIds.ts";
import {
  ENABLE_GALLERY_INK_OUTLINES,
  ENABLE_GALLERY_OVERRIDE_MATERIALS,
  ENABLE_GALLERY_RUNTIME_SHADOWS,
  ENABLE_GALLERY_SELECTIVE_STYLIZATION,
  ENABLE_GALLERY_TOON,
  GALLERY_INK,
  GALLERY_TOON,
  GALLERY_SURFACE_COLOR,
} from "./galleryConfig.ts";
import { createGalleryToonMaterial } from "./galleryToonMaterial.ts";
import {
  addGalleryInkOutline,
  GALLERY_INK_OUTLINE_EXCLUDED_PREFIXES,
  type GalleryInkShellSource,
} from "./galleryInkOutline.ts";
import {
  applyGallerySceneMaterialStyle,
  getGalleryMaterialStyleAction,
  isGalleryLightMesh,
} from "./galleryStyleMaterials.ts";

function isMesh(obj: THREE.Object3D): obj is THREE.Mesh {
  return !!obj && (obj as THREE.Mesh).isMesh === true;
}

export type BulbLightSpec = {
  name: string;
  position: [number, number, number];
};

function disposeMaterial(material: THREE.Material | THREE.Material[]) {
  if (Array.isArray(material)) material.forEach((m) => m.dispose());
  else material.dispose();
}

/** Gallery surface: toon cel bands (Firewatch-style) or flat basic fallback. */
function applyGallerySurfaceMaterial(mesh: THREE.Mesh, color: string) {
  if (mesh.name.startsWith("bulb_")) return;

  if (mesh.material) disposeMaterial(mesh.material);
  mesh.material = ENABLE_GALLERY_TOON
    ? createGalleryToonMaterial(color)
    : new THREE.MeshBasicMaterial({ color });
}

export function prepareGalleryScene(root: THREE.Object3D, daylight?: THREE.Texture, reflections?: THREE.Texture) {
  bindExhibitIds(root);

  const bulbs: BulbLightSpec[] = [];
  const seen = new Map<string, THREE.Mesh>();
  // Existing blocker meshes still close the stair openings and keep their colliders.
  const doorFinish = new THREE.MeshStandardMaterial({
    name: "Frosted construction glass",
    color: 0xc1c7ca,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
    roughness: 0.86,
    metalness: 0.07,
  });
  const frostedDoor = reflections ? architecturalGlass(doorFinish, reflections) : doorFinish;
  frostedDoor.forceSinglePass = true;
  const worldPosition = new THREE.Vector3();
  const inkSources: GalleryInkShellSource[] = [];
  let assignedDoor = false;

  root.traverse((obj) => {
    if (!isMesh(obj)) return;

    if (obj.name.startsWith("COL_")) {
      obj.visible = false;
      return;
    }

    // 同一平面随镜头转动“匀速明暗变化”更像是重叠面在抢深度（z-fighting）。
    // 这里做一次性去重：同一 geometry + 几乎相同 world matrix 的 mesh，隐藏后出现的重复项。
    obj.updateWorldMatrix(true, false);
    const e = obj.matrixWorld.elements;
    const key =
      `${obj.geometry.uuid}|` +
      `${Math.round(e[12] * 1000)},${Math.round(e[13] * 1000)},${Math.round(e[14] * 1000)}|` +
      `${Math.round(e[0] * 1000)},${Math.round(e[5] * 1000)},${Math.round(e[10] * 1000)}`;
    if (seen.has(key)) {
      obj.visible = false;
      return;
    }
    seen.set(key, obj);

    if (/^TEMP_BLOCKER_00[123]$/.test(obj.name)) {
      // These original closing panels belong to the unprogrammed livehouse.
      obj.material = new THREE.MeshStandardMaterial({
        color: GALLERY_TOON.stylizedMaterials.wall,
        roughness: 0.88,
        side: THREE.DoubleSide,
      });
      obj.receiveShadow = true;
      return;
    }

    if (obj.name.startsWith("TEMP_BLOCKER_")) {
      obj.material = frostedDoor;
      assignedDoor = true;
      obj.renderOrder = 2;
      return;
    }
    if (ENABLE_GALLERY_OVERRIDE_MATERIALS) {
      applyGallerySurfaceMaterial(obj, GALLERY_SURFACE_COLOR);
    } else if (ENABLE_GALLERY_SELECTIVE_STYLIZATION) {
      applyGallerySceneMaterialStyle(obj, daylight, reflections);
    }

    if (
      ENABLE_GALLERY_INK_OUTLINES &&
      getGalleryMaterialStyleAction(obj.name) === "stylize" &&
      !GALLERY_INK_OUTLINE_EXCLUDED_PREFIXES.some((prefix) => obj.name.startsWith(prefix)) &&
      !GALLERY_INK.exemptPatterns.some((pattern) => pattern.test(obj.name))
    ) {
      inkSources.push({ geometry: obj.geometry, matrixWorld: obj.matrixWorld });
    }

    // 玻璃与发光灯具不投影（透明排序与"光源自身"观感都会出问题），其余实体统一投影/接收。
    obj.castShadow =
      ENABLE_GALLERY_RUNTIME_SHADOWS && !obj.name.startsWith("GLASS_") && !isGalleryLightMesh(obj.name);
    // 透明玻璃/发光体也不接收阴影：透明面上印影子会像影子飘在玻璃前面。
    obj.receiveShadow =
      ENABLE_GALLERY_RUNTIME_SHADOWS && !obj.name.startsWith("GLASS_") && !isGalleryLightMesh(obj.name);

    if (obj.name.startsWith("bulb_")) {
      obj.getWorldPosition(worldPosition);
      bulbs.push({
        name: obj.name,
        position: [worldPosition.x, worldPosition.y, worldPosition.z],
      });
    }
  });

  if (ENABLE_GALLERY_INK_OUTLINES) {
    addGalleryInkOutline(root, inkSources);
  }

  if (!assignedDoor) frostedDoor.dispose();

  return { bulbs };
}
