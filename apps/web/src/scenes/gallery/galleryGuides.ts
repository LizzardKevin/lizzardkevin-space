import { Box3, ExtrudeGeometry, Shape, Float32BufferAttribute, Vector3, type Object3D } from "three";
import { workInProgressDoors } from "./galleryScreenLayout.ts";
import type { NumberedHall } from "../../space/minimap/galleryWayfinding.ts";

type Direction = "right" | "up-left" | "up-right" | "left" | "none";
type Waymark = readonly [NumberedHall, number, number, number, number, number, Direction, number?];

const landingY = 28.976776;
const mainDoorZ = -5.65893;

// The direction is from the perspective of a visitor facing the inscription.
export const hallGuides = [
  // Read from the last flight; the arrow runs through the centre of the doorway.
  ["main", -.51, landingY + .004, mainDoorZ, Math.PI, 3.15, "right", 2.1],
  ["screening", -0.68, 26.92, 21.469, Math.PI, 5.2, "right"],
  ["archive", -10.5, 29.80, 4.672, Math.PI, 1.04, "up-right"],
  ["archive", -29.02, 29.80, 4.672, Math.PI, 1.04, "up-left"],
  ["archive", -27.1, 34.32, 14.89, Math.PI, 1.92, "left"],
  ["archive", -12.42, 34.32, 14.89, Math.PI, 1.92, "right"],
  ["archive", -19.76, 34.44, 4.86, 0, 1.94, "none"],
] as const satisfies readonly Waymark[];

// The jambs and head span both wall leaves. Leave the two adjoining slabs exposed.
export function mainHallReveal() {
  const outline = new Shape();
  outline.moveTo(-1.022, -.018).lineTo(-1.022, 3.022)
    .lineTo(1.022, 3.022).lineTo(1.022, -.018)
    .lineTo(.98, -.018).lineTo(.98, 2.98)
    .lineTo(-.98, 2.98).lineTo(-.98, -.018).closePath();
  const liner = new ExtrudeGeometry(outline, {
    depth: 1.004, bevelThickness: .005, bevelSize: .005, bevelSegments: 1,
  });
  const p = liner.attributes.position;
  const colors: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const recess = y > 2.96 ? .77 : 1;
    colors.push(recess, recess, recess);
  }
  liner.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return liner.rotateY(Math.PI / 2).translate(-5.05205, landingY, mainDoorZ);
}

export function doorOpenings(root: Object3D) {
  return workInProgressDoors.map((name) => {
    const box = new Box3().setFromObject(root.getObjectByName(name)!);
    const size = box.getSize(new Vector3());
    const centre = box.getCenter(new Vector3());
    return { name, x: centre.x, y: centre.y, z: centre.z, w: size.z, h: size.y };
  });
}
