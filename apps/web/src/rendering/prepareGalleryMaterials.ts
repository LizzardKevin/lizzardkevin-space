import { Mesh, type Material, type Object3D } from "three";

// The corridor normally hides the rest of the building. On the first
// covered frame, let one surface per material and index format reach the render pass.
// The GPU still clips to the player's view. No second camera, offscreen
// target or long-lived render proxy is needed.
export function prepareGalleryMaterials(scene: Object3D, cameraMask: number) {
  const materials = new Map<Material, number>();
  const restore: [Mesh, number, boolean][] = [];
  scene.traverseVisible((mesh) => {
    if (!(mesh instanceof Mesh) || Array.isArray(mesh.material)) return;
    if (mesh.name.startsWith("COL_") || mesh.name === "atrium_roof_shadow") return;
    const material = mesh.material as Material;
    // Indexed and non-indexed GLB charts use distinct GPU pipelines.
    const layout = !mesh.geometry.index ? 1 : mesh.geometry.index.array.BYTES_PER_ELEMENT;
    const previous = materials.get(material) ?? 0;
    if (previous & layout) return;
    materials.set(material, previous | layout);
    restore.push([mesh, mesh.layers.mask, mesh.frustumCulled]);
    mesh.frustumCulled = false;
    mesh.layers.mask |= cameraMask;
  });
  return () => {
    for (const [mesh, mask, cull] of restore) {
      mesh.frustumCulled = cull;
      mesh.layers.mask = mask;
    }
  };
}
