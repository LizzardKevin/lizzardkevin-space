import { HullMotion, OceanCells, side } from "./moyuOcean.ts";

// Same diagonal triangulation, positions, foam and light channels as the
// game. Crop the near field to a rectangle and expose the four cut faces.
export const rows = 79, first = (side - rows) / 2 * side;
export const seaFloor = -1.2;
const rough = .64;

export function createHarbour() {
  const sea = new OceanCells(), hull = new HullMotion();
  const ship = { origin: [0, 0, 0], yaw: 0, speed: 0 };
  const level = sea.level.bind(sea);
  let last = 0;
  sea.update(ship, 0, true, rough);
  const halfWidth = -sea.position[first * 3];
  const halfDepth = -sea.position[first * 3 + 2];
  function advance(t: number) {
    if (t < last) hull.reset();
    const dt = Math.max(0, t - last);
    last = t;
    const changed = sea.update(ship, t, true, rough);
    hull.step(ship, level, t, rough, dt, true);
    return changed;
  }
  return { sea, hull, level, advance, halfWidth, halfDepth };
}

export function seaSection() {
  const indices: number[] = [], rim: number[] = [];
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < side - 1; i++) {
      const n = j * side + i;
      indices.push(n, n + side, n + side + 1, n, n + side + 1, n + 1);
    }
  }
  for (let i = 0; i < side - 1; i++) rim.push(i);
  for (let j = 0; j < rows - 1; j++) rim.push(j * side + side - 1);
  for (let i = side - 1; i > 0; i--) rim.push((rows - 1) * side + i);
  for (let j = rows - 1; j > 0; j--) rim.push(j * side);
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length, a = side * rows + i, b = side * rows + j;
    indices.push(rim[i], rim[j], b, rim[i], b, a);
  }
  const bottom = rows * side, end = bottom + side - 1;
  indices.push(bottom, end, end + rows - 1, bottom, end + rows - 1, end + rows + side - 2);
  return { indices, rim };
}
