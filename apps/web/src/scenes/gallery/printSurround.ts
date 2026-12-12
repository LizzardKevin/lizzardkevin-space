import { Path, Shape } from "three";

// The mat and frame have open centres. No backing plane competes with
// the photograph in the depth buffer when viewed down a long corridor.
export function printSurround(width: number, height: number, innerWidth: number, innerHeight: number) {
  const x = width / 2,
    y = height / 2,
    u = innerWidth / 2,
    v = innerHeight / 2;
  const outer = new Shape();
  outer.moveTo(-x, -y).lineTo(-x, y).lineTo(x, y).lineTo(x, -y).closePath();
  const cutout = new Path();
  cutout.moveTo(-u, -v).lineTo(u, -v).lineTo(u, v).lineTo(-u, v).closePath();
  outer.holes.push(cutout);
  return outer;
}
