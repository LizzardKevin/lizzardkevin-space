import { Box3, BufferAttribute, BufferGeometry, Mesh, type Object3D, type Vector3 } from "three";
import type { DistantIndex } from "./distantIndex.ts";

type Detail = { full: BufferGeometry; distant: BufferGeometry; error: number };
export const fixedModels = new WeakSet<BufferGeometry>();
const levels = new WeakMap<BufferGeometry, Detail>();

export function registerDistantIndex(full: BufferGeometry, data: DistantIndex) {
  const distant = new BufferGeometry();
  for (const [name, attribute] of Object.entries(full.attributes)) distant.setAttribute(name, attribute);
  distant.setIndex(new BufferAttribute(data.index, 1));
  distant.boundingBox = full.boundingBox;
  distant.boundingSphere = full.boundingSphere;
  const pair = { full, distant, error: data.error };
  levels.set(full, pair);
  levels.set(distant, pair);
  full.addEventListener("dispose", () => distant.dispose());
}

export function originalForPicking(geometry: BufferGeometry) {
  return levels.get(geometry)?.full ?? geometry;
}

export function mountExhibitDetail(root: Object3D) {
  const pieces: { mesh: Mesh; source: BufferGeometry; bounds: Box3; scale: number }[] = [];
  root.updateWorldMatrix(true, true);
  root.traverseVisible((o) => {
    if (
      !(o instanceof Mesh) ||
      (o.geometry.index?.count ?? 0) < 27000 ||
      o.material.map ||
      o.material.transparent
    )
      return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    fixedModels.add(o.geometry);
    pieces.push({
      mesh: o,
      source: o.geometry,
      bounds: o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld),
      scale: o.matrixWorld.getMaxScaleOnAxis(),
    });
  });
  return {
    update(eye: Vector3, focalPixels: number) {
      for (const { mesh, source, bounds, scale } of pieces) {
        const pair = levels.get(source);
        if (!pair) continue;
        // Switch in a subpixel band and keep all close-ups at source detail.
        const original = mesh.geometry === source;
        const distance = bounds.distanceToPoint(eye);
        const limit = Math.max(
          original ? 6.8 : 6,
          (pair.error * focalPixels * scale) / (original ? 0.55 : 0.75),
        );
        const picked = distance > limit ? pair.distant : source;
        if (mesh.geometry !== picked) mesh.geometry = picked;
      }
    },
    restore() {
      for (const { mesh, source } of pieces) mesh.geometry = source;
    },
  };
}
