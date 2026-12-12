import { Box3, Matrix4, Ray, Vector3, type Object3D } from "three";
import type { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";
import type { Point } from "./lightGeometry";

// Centred on the two floor slabs in the lower hall. The level change and
// both flights beside the raised slab remain clear for walking.
export const ARCHIVE_MODELS = [
  { id: "arch_storyline_studio", base: [-10.66, 13.31, 1.42], radius: 1.36, elevation: 1.87, yaw: 1.97 },
  { id: "arch_sky_village", base: [-3.44, 13.31, 1.42], radius: 1.88, elevation: 1.01, yaw: 0.39 },
  { id: "arch_three_circles_in", base: [-7.05, 14.31, -7.24], radius: 2.48, elevation: 1.02, yaw: 1.78 },
] as const satisfies readonly {
  id: keyof typeof generatedExhibitLabels;
  base: Point;
  radius: number;
  elevation: number;
  yaw: number;
}[];

export type ArchiveModel = (typeof ARCHIVE_MODELS)[number];

// The sprite is drawn entirely on the GPU. Keep a small volume of occupied
// cells for picking, so the player can still aim through gaps between buildings.
export function cloudPicker(data: Int16Array, radius: number): Object3D["raycast"] {
  const size = 24;
  const occupied = new Uint8Array(size ** 3);
  const fit = (v: number) => Math.min(size - 1, Math.max(0, Math.floor((v + 1) * size * 0.5)));
  const cell = (x: number, y: number, z: number) => fit(x) + size * (fit(y) + size * fit(z));
  for (let index = 0; index < data.length; index += 4) {
    occupied[cell(data[index] / 32767, data[index + 1] / 32767, data[index + 2] / 32767)] = 1;
  }
  const bounds = new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1));
  const inverse = new Matrix4(),
    ray = new Ray(),
    p = new Vector3();
  return function (this: Object3D, caster, hits) {
    inverse.copy(this.matrixWorld).invert();
    ray.copy(caster.ray).applyMatrix4(inverse);
    ray.origin.divideScalar(radius);
    if (bounds.containsPoint(ray.origin)) p.copy(ray.origin);
    else if (!ray.intersectBox(bounds, p)) return;
    for (let i = 0; i < 4 * size; i++) {
      if (occupied[cell(p.x, p.y, p.z)]) {
        p.multiplyScalar(radius).applyMatrix4(this.matrixWorld);
        const distance = caster.ray.origin.distanceTo(p);
        if (distance >= caster.near && distance <= caster.far) {
          hits.push({ distance, point: p.clone(), object: this });
        }
        return;
      }
      p.addScaledVector(ray.direction, 1 / size);
      if (!bounds.containsPoint(p)) return;
    }
  };
}
