import { Box3, type Camera, type Layers, type Light, type Mesh, type Object3D, type Vector3 } from "three";

// The standard camera and pickers use layer 0. Layer 1 keeps occluded geometry
// in the static shadow pass. Two more view layers let the long entry
// corridor and lower room omit entire floors behind opaque Rhino slabs.
export const SHADOW_ONLY_LAYER = 1;
export const ENTRY_VIEW = 2;
export const LOWER_VIEW = 3;
export const ENTRY_MASK = 1 | (1 << ENTRY_VIEW);
export const LOWER_MASK = 1 | (1 << LOWER_VIEW);
export const ALL_HALLS_MASK = ENTRY_MASK | LOWER_MASK;

export function galleryViewLayer({ x, y, z }: Pick<Vector3, "x" | "y" | "z">) {
  // End the corridor mask just before the first tread (Z = -21.784).
  // The stair has a direct sightline to the central landing in both directions.
  if (z < -22.1 && z > -52.4 && x > -3.6 && x < 2.5 && y > 29 && y < 41.2) return ENTRY_VIEW;
  if (y < 17.55 && y > 12.9 && x > -15.1 && x < 0.65 && z > -10.9 && z < 9.6) return LOWER_VIEW;
  return 0;
}

export function mountGalleryViewLayers(scene: Object3D, root: Object3D, camera: Camera) {
  const initial = camera.layers.mask;
  const modified: [Layers, number][] = [];
  const box = new Box3();
  root.updateWorldMatrix(true, true);
  root.traverseVisible((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !mesh.layers.isEnabled(0) || mesh.name.startsWith("COL_")) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    box.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld);
    const entry = box.max.x >= -4.5 && box.min.x <= 3.35 && box.max.y >= 26 && box.min.z < 1.78;
    // The lower switchback has a direct sightline up to the mezzanine.
    // Include the soffits and the stairs above the opening even from below.
    const overStair =
      box.max.x >= -7.5 && box.min.x <= 3.35 && box.min.z < 9.6 && box.max.z > 1.8 && box.min.y < 29;
    const lower = overStair || (box.min.y <= 21.2 && box.max.x >= -16.25 && box.min.x <= 3.35);
    if (!entry && !lower) return;
    modified.push([mesh.layers, mesh.layers.mask]);
    if (entry) mesh.layers.enable(ENTRY_VIEW);
    if (lower) mesh.layers.enable(LOWER_VIEW);
  });
  scene.traverse((object) => {
    if (!(object as Light).isLight || !object.layers.isEnabled(0)) return;
    modified.push([object.layers, object.layers.mask]);
    object.layers.enable(ENTRY_VIEW);
    object.layers.enable(LOWER_VIEW);
  });
  return () => {
    camera.layers.mask = initial;
    for (const [layers, mask] of modified) layers.mask = mask;
  };
}
