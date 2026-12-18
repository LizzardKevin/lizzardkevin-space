import * as THREE from "three";
import { architecturalGlass } from "./galleryReflections.ts";
import { ARCHIVE_SHELL } from "./archiveRoom.ts";
import { isPlinth, markPlinth } from "./plinth.ts";
import { galleryFinish, PLINTH_GRAY } from "./galleryFinishes.ts";
import {
  GALLERY_ALUMINUM_MATERIAL,
  GALLERY_GLASS,
  GALLERY_LIGHT_EMISSIVE,
  GALLERY_TOON,
} from "./galleryConfig.ts";

type GalleryMaterialStyleAction = "preserve" | "stylize";

const STYLIZED_PREFIXES = [
  "ARCH_",
  "PLASTER_",
  "STRUCT_WALL_",
  "STRUCT_CEILING_",
  "STRUCT_FLOOR_",
  "ARCH_FLOOR_",
  "STRUCT_STAIR_",
  "ARCH_STAIR_",
];

const PRESERVED_PREFIXES = [
  "COL_",
  "EXHIBITS_",
  "GLASS_",
  "LIGHT_GENERIC_LIGHT_",
  "METAL_ALUMINUM_",
  "bulb_",
  "spawn_",
];

type MaterialWithColor = THREE.Material & { color: THREE.Color };
type MaterialWithEmissive = THREE.Material & {
  emissive: THREE.Color;
  emissiveIntensity: number;
};
type GalleryRuntimeLightMaterial = THREE.MeshStandardMaterial & {
  [GALLERY_RUNTIME_LIGHT_MATERIAL]: true;
};

const GALLERY_RUNTIME_LIGHT_MATERIAL = Symbol("space.galleryRuntimeLightMaterial");

function startsWithAny(name: string, prefixes: string[]) {
  return prefixes.some((prefix) => name.startsWith(prefix));
}

function hasColor(material: THREE.Material): material is MaterialWithColor {
  return (material as { color?: unknown }).color instanceof THREE.Color;
}

function hasEmissive(material: THREE.Material): material is MaterialWithEmissive {
  return (material as { emissive?: unknown }).emissive instanceof THREE.Color;
}

export function shouldPreserveGalleryMaterial(name: string) {
  return startsWithAny(name, PRESERVED_PREFIXES);
}

export function isGalleryLightMesh(name: string) {
  return name.startsWith("bulb_") || name.startsWith("LIGHT_GENERIC_LIGHT_");
}

export function shouldStylizeGalleryMaterial(name: string) {
  return !shouldPreserveGalleryMaterial(name) && startsWithAny(name, STYLIZED_PREFIXES);
}

export function getGalleryMaterialStyleAction(name: string): GalleryMaterialStyleAction {
  return shouldStylizeGalleryMaterial(name) ? "stylize" : "preserve";
}

function colorForGalleryMesh(name: string) {
  if (name.startsWith("ARCH_FLOOR_") || name.startsWith("STRUCT_FLOOR_")) {
    return GALLERY_TOON.stylizedMaterials.floor;
  }
  if (name.startsWith("ARCH_STAIR_") || name.startsWith("STRUCT_STAIR_")) {
    return GALLERY_TOON.stylizedMaterials.stair;
  }
  if (name.startsWith("STRUCT_CEILING_") || name.startsWith("ARCH_CEILING_")) {
    return GALLERY_TOON.stylizedMaterials.ceiling;
  }
  if (name.startsWith("STRUCT_WALL_") || name.startsWith("PLASTER_") || name.includes("_PLASTER_")) {
    return GALLERY_TOON.stylizedMaterials.wall;
  }
  return GALLERY_TOON.stylizedMaterials.architecture;
}

const stylizedMaterialCache = new Map<string, ReturnType<typeof galleryFinish>>();
const isArchivePanel = (name: string) => /^METAL_ALUMINUM_0(5[5-9]|6\d|7[0-2])$/.test(name);
// One main lattice and forty perimeter trims. The stair steel starts at 051.
const isAtriumGrid = (name: string) => /^METAL_ALUMINUM_0(?:[1-4]\d|50)$/.test(name);

export function getGalleryStylizedMaterial(meshName: string, daylight?: THREE.Texture, reflections?: THREE.Texture) {
  const panel = isArchivePanel(meshName);
  const grid = isAtriumGrid(meshName);
  const color = panel ? GALLERY_ALUMINUM_MATERIAL.color
    : grid ? GALLERY_TOON.stylizedMaterials.wall
    : isPlinth(meshName) ? PLINTH_GRAY : colorForGalleryMesh(meshName);
  const kind = panel ? "panel"
    : grid ? "ceiling"
    : meshName === ARCHIVE_SHELL ? "archive"
    : meshName.includes("_STAIR_") ? "stair"
    : meshName.includes("_FLOOR_") ? "floor"
    : meshName.includes("_CEILING_") ? "ceiling"
    : isPlinth(meshName) ? "plinth" : "wall";
  const key = kind + color + (daylight?.uuid ?? "") + (reflections?.uuid ?? "");
  const cached = stylizedMaterialCache.get(key);
  if (cached) return cached;

  const material = galleryFinish(color, kind, daylight, undefined, reflections);
  material.name = `space_stylized_${color.slice(1)}`;
  stylizedMaterialCache.set(key, material);
  return material;
}

export function applyGalleryStylizedMaterial(mesh: THREE.Mesh, daylight?: THREE.Texture, reflections?: THREE.Texture) {
  if (getGalleryMaterialStyleAction(mesh.name) !== "stylize") return false;
  if (isPlinth(mesh.name)) markPlinth(mesh.geometry, mesh.name, mesh.matrixWorld);
  mesh.material = getGalleryStylizedMaterial(
    mesh.name,
    mesh.geometry.hasAttribute("daylightUV") ? daylight : undefined,
    reflections,
  );
  return true;
}

function applyGalleryAluminumMaterial(material: THREE.Material) {
  let changed = false;
  if (hasColor(material)) {
    material.color.set(GALLERY_ALUMINUM_MATERIAL.color);
    changed = true;
  }
  if (hasEmissive(material)) {
    material.emissive.set(GALLERY_ALUMINUM_MATERIAL.emissive);
    material.emissiveIntensity = 0;
    changed = true;
  }

  const standard = material as THREE.MeshStandardMaterial;
  if (standard.isMeshStandardMaterial || (standard as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
    standard.metalness = GALLERY_ALUMINUM_MATERIAL.metalness;
    standard.roughness = GALLERY_ALUMINUM_MATERIAL.roughness;
    standard.envMapIntensity = GALLERY_ALUMINUM_MATERIAL.envMapIntensity;
    changed = true;
  }

  if (changed) material.needsUpdate = true;
  return changed;
}

function configureGalleryLightMaterial(material: THREE.MeshStandardMaterial) {
  if (hasColor(material)) material.color.set(GALLERY_LIGHT_EMISSIVE.surfaceColor);
  material.emissive.set(GALLERY_LIGHT_EMISSIVE.color);
  material.emissiveIntensity = GALLERY_LIGHT_EMISSIVE.intensity;
  material.toneMapped = false;
  material.needsUpdate = true;
  (material as GalleryRuntimeLightMaterial)[GALLERY_RUNTIME_LIGHT_MATERIAL] = true;
  return material as GalleryRuntimeLightMaterial;
}

function isGalleryRuntimeLightMaterial(material: THREE.Material): material is GalleryRuntimeLightMaterial {
  return (material as Partial<GalleryRuntimeLightMaterial>)[GALLERY_RUNTIME_LIGHT_MATERIAL] === true;
}

const lampFinishes = new WeakMap<THREE.Material, Map<number, GalleryRuntimeLightMaterial>>();

function toGalleryLightMaterial(source: THREE.Material, gain: number) {
  if (isGalleryRuntimeLightMaterial(source)) {
    configureGalleryLightMaterial(source);
    source.emissiveIntensity *= gain;
    return source;
  }
  let group = lampFinishes.get(source);
  if (!group) {
    group = new Map();
    lampFinishes.set(source, group);
  }
  const cached = group.get(gain);
  if (cached) return cached;
  const finish = makeLightMaterial(source);
  finish.emissiveIntensity *= gain;
  group.set(gain, finish);
  return finish;
}

function makeLightMaterial(source: THREE.Material) {
  if (hasEmissive(source)) return configureGalleryLightMaterial(source.clone() as THREE.MeshStandardMaterial);

  const material = new THREE.MeshStandardMaterial({
    color: GALLERY_LIGHT_EMISSIVE.surfaceColor,
    emissive: GALLERY_LIGHT_EMISSIVE.color,
    emissiveIntensity: GALLERY_LIGHT_EMISSIVE.intensity,
    metalness: 0,
    roughness: 0.35,
    opacity: source.opacity,
    transparent: source.transparent,
    side: source.side,
    depthWrite: source.depthWrite,
  });
  material.name = `${source.name || "gallery_light"}_emissive`;
  return configureGalleryLightMaterial(material);
}

// The lens and both banks of recessed lamps share a source material with
// the broad skylights. Give them a separate HDR range for the bloom pass.
function lampGain(name: string) {
  const id = Number(name.slice("LIGHT_GENERIC_LIGHT_".length));
  if (id >= 1 && id <= 196 && id !== 146) return GALLERY_LIGHT_EMISSIVE.spotGain;
  return id === 199 || !id ? 1 : GALLERY_LIGHT_EMISSIVE.panelGain;
}

function applyGalleryLightMaterial(mesh: THREE.Mesh) {
  const gain = lampGain(mesh.name);
  const convert = (source: THREE.Material) => toGalleryLightMaterial(source, gain);
  mesh.material = Array.isArray(mesh.material) ? mesh.material.map(convert) : convert(mesh.material);
  return true;
}

function applyGalleryGlassMaterial(material: THREE.Material) {
  if (!(material instanceof THREE.MeshStandardMaterial) || material.opacity >= 1) return false;
  const finish = /frosted/i.test(material.name) ? GALLERY_GLASS.frosted : GALLERY_GLASS.clear;
  material.color.set(finish.color);
  material.opacity = finish.opacity;
  material.roughness = finish.roughness;
  material.metalness = 0;
  material.transparent = true;
  material.depthWrite = false;
  return true;
}

export function applyGalleryPreservedMaterialStyle(mesh: THREE.Mesh) {
  if (mesh.name.startsWith("METAL_ALUMINUM_")) {
    if (Array.isArray(mesh.material)) {
      return mesh.material.some((material) => applyGalleryAluminumMaterial(material));
    }
    return applyGalleryAluminumMaterial(mesh.material);
  }

  if (mesh.name.startsWith("GLASS_")) {
    if (Array.isArray(mesh.material)) {
      let changed = false;
      for (const material of mesh.material) changed = applyGalleryGlassMaterial(material) || changed;
      return changed;
    }
    return applyGalleryGlassMaterial(mesh.material);
  }

  return false;
}

const panes = new WeakMap<THREE.Texture, WeakMap<THREE.Material, ReturnType<typeof architecturalGlass>>>();

function reflectPane(original: THREE.Material, map: THREE.Texture) {
  if (!(original instanceof THREE.MeshStandardMaterial) || !original.transparent) return original;
  let atlas = panes.get(map);
  if (!atlas) {
    atlas = new WeakMap();
    panes.set(map, atlas);
  }
  let reflected = atlas.get(original);
  if (!reflected) {
    reflected = architecturalGlass(original, map);
    atlas.set(original, reflected);
  }
  return reflected;
}

export function applyGallerySceneMaterialStyle(mesh: THREE.Mesh, daylight?: THREE.Texture, reflections?: THREE.Texture) {
  if (isGalleryLightMesh(mesh.name)) return applyGalleryLightMaterial(mesh);
  // The suspended archive and atrium roof share the rail material in Rhino.
  // Give each its own finish without mutating the shared source.
  if (isArchivePanel(mesh.name) || isAtriumGrid(mesh.name)) {
    mesh.material = getGalleryStylizedMaterial(mesh.name, undefined, reflections);
    return true;
  }
  if (getGalleryMaterialStyleAction(mesh.name) === "stylize")
    return applyGalleryStylizedMaterial(mesh, daylight, reflections);
  const styled = applyGalleryPreservedMaterialStyle(mesh);
  if (reflections && styled && mesh.name.startsWith("GLASS_")) {
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map((material) => reflectPane(material, reflections))
      : reflectPane(mesh.material, reflections);
  }
  return styled;
}

export function applyGalleryLightEmissiveIntensity(root: THREE.Object3D, intensity: number) {
  const updated = new Set<THREE.Material>();
  root.traverse((object) => {
    if (!(object as THREE.Mesh).isMesh || !isGalleryLightMesh(object.name)) return;
    const mesh = object as THREE.Mesh;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    materials.forEach((material) => {
      if (updated.has(material) || !hasEmissive(material)) return;
      updated.add(material);
      material.emissive.set(GALLERY_LIGHT_EMISSIVE.color);
      material.emissiveIntensity = intensity * lampGain(mesh.name);
      material.toneMapped = false;
      material.needsUpdate = true;
    });
  });
}
