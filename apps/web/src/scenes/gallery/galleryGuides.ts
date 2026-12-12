import { Box3, Vector3, type Object3D } from "three";
import { workInProgressDoors } from "./galleryScreenLayout.ts";
import type { NumberedHall } from "../../space/minimap/galleryWayfinding.ts";

type Direction = "right" | "up-left" | "up-right" | "left" | "none";
type Waymark = readonly [NumberedHall, number, number, number, number, number, Direction];

// The direction is from the perspective of a visitor facing the inscription.
export const hallGuides = [
  ["main", -4.024, 30.72, -2.13, Math.PI / 2, 3.78, "right"],
  ["screening", -0.68, 26.92, 21.469, Math.PI, 5.2, "right"],
  ["archive", -13.136, 31.29, 6.12, -Math.PI / 2, 2.5, "up-right"],
  ["archive", -26.39, 31.29, 6.12, Math.PI / 2, 2.5, "up-left"],
  ["archive", -27.1, 34.32, 14.89, Math.PI, 1.92, "left"],
  ["archive", -12.42, 34.32, 14.89, Math.PI, 1.92, "right"],
  ["archive", -19.76, 34.44, 4.86, 0, 1.94, "none"],
] as const satisfies readonly Waymark[];

export function doorOpenings(root: Object3D) {
  return workInProgressDoors.map((name) => {
    const box = new Box3().setFromObject(root.getObjectByName(name)!);
    const size = box.getSize(new Vector3());
    const centre = box.getCenter(new Vector3());
    return { name, x: centre.x, y: centre.y, z: centre.z, w: size.z, h: size.y };
  });
}
