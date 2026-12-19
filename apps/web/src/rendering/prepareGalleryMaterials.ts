import type { WebGPURenderer } from "three/webgpu";
import { Mesh, type Camera, type Material, type Object3D, type RenderTarget, type Scene } from "three";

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

// Late exhibits miss the covered first frame. Use the active scene pass's
// target so their pipelines match the real draw, including multisampling.
const pending = new WeakMap<Scene, Set<Object3D>>();

export function queueGalleryMaterials(scene: Scene, root: Object3D) {
  const queue = pending.get(scene) ?? new Set<Object3D>();
  pending.set(scene, queue);
  queue.add(root);
  return () => { queue.delete(root); };
}

export function compileNextGalleryObject(gl: WebGPURenderer, scene: Scene, camera: Camera, target: RenderTarget) {
  const queue = pending.get(scene);
  if (!queue?.size) return;
  const root = queue.values().next().value!;
  queue.delete(root);
  const previous = gl.getRenderTarget();
  // Parked arms are hidden in the scene. Compile the root in isolation
  // without exposing its hidden children or drawing it into the gallery.
  const visible = root.visible;
  root.visible = true;
  const restore = prepareGalleryMaterials(root, camera.layers.mask);
  try {
    gl.setRenderTarget(target);
    void gl.compileAsync(root, camera, scene).catch(console.warn);
  } finally {
    root.visible = visible;
    gl.setRenderTarget(previous);
    restore();
  }
}
