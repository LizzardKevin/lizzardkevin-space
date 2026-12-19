import { Box3, Mesh, Vector3, type Object3D } from "three";
import { ARCHIVE_FLOOR_Y } from "./archiveRoom.ts";
import { SHADOW_ONLY_LAYER } from "./galleryViewLayers.ts";

type Axis = 0 | 1 | 2;
type Point = readonly [number, number, number];
type Wall = readonly [
  axis: Axis,
  plane: number,
  sign: 1 | -1,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
];

// Large uninterrupted faces of space_main, inset 24 mm from the edges.
// Axis and front normal, then the bounds on the two other axes in XYZ order.
// The geometry test checks the complete spans, including openings and stair wells.
export const opaqueFaces = [
  // The west jamb continues into the solid sloping wall of the first flight.
  // These overlapping rectangles stop before the landing, leaving the view
  // through the stair opening free in both directions.
  [0, -1.55, 1, 35.51, -21.76, 38.94, -19.22],
  [0, -1.55, 1, 34.45, -19.68, 37.64, -17.25],
  [0, -1.55, 1, 33.15, -17.74, 36.28, -15.29],
  [0, -1.55, 1, 31.85, -15.77, 35.05, -13.45],
  [0, -1.55, 1, 30.56, -13.82, 33.8, -11.58],
  [0, -4.8, 1, 24.501, -4.635, 40.703, 11.692],
  [1, 32.727, 1, -26.467, 4.853, -13.059, 14.891],
  [2, 4.829, 1, -28.289, 32.751, -11.237, 37.403],
  [0, -4.8, 1, 21.501, -16.273, 28.953, 4.955],
  [0, -4.3, -1, 24.479, -1.26, 37.703, 11.192],
  [1, 28.977, 1, -34.453, 1.673, -5.074, 4.705],
  [1, 18.81, -1, -14.526, -8.26, -1.574, 6.692],
  [0, -5.05, -1, 21.501, -15.773, 28.453, 4.705],
  [0, -4.8, 1, 21.501, -16.273, 40.703, -6.683],
  [0, -4.05, 1, 19.084, -1.01, 37.453, 6.942],
  [0, -4.3, -1, 29.251, -4.385, 37.703, 21.472],
  [1, 21.977, 1, -25.636, -16.023, -5.074, 4.705],
  [1, 24.977, 1, -26.467, 2.753, -13.059, 11.692],
  [1, 28.477, -1, -34.453, -16.023, -5.074, -12.991],
  [0, 2.95, -1, 17.334, 1.49, 37.453, 11.192],
  [1, 28.977, 1, -8.106, -16.023, -5.074, 4.705],
  [2, 1.369, 1, -22.803, 22.751, -16.724, 24.703],
  [0, -5.05, -1, 21.501, -15.773, 40.703, -6.683],
  [0, -4.8, 1, 32.001, -16.273, 40.703, 21.722],
  [0, -4.05, 1, 29.001, -4.635, 37.453, 21.472],
  [1, 24.477, -1, -7.276, -16.273, -4.824, 21.722],
  [1, 28.477, 1, -34.453, 1.753, -5.074, 4.705],
  [0, 2.95, -1, 29.001, -4.635, 37.453, 21.472],
  [1, 28.977, 1, -4.276, -9.26, 3.176, -1.245],
  [1, 35.977, 1, -3.526, -52.228, 2.426, -21.808],
  [0, -11.214, -1, 32.751, 4.853, 37.403, 14.891],
  [0, -5.05, -1, 21.501, -4.635, 40.703, 4.455],
  [1, 21.477, -1, -25.636, -6.946, -4.824, 4.705],
  [0, -4.3, -1, 19.084, -1.26, 37.703, 6.942],
  [2, -1.034, 1, -4.026, 19.428, 2.926, 28.453],
  [1, 28.477, 1, -8.026, -16.023, -5.074, 4.705],
  [1, 24.977, 1, -11.19, 5.877, -5.074, 21.472],
  [1, 37.427, -1, -28.289, 4.853, -11.237, 14.891],
  [2, 14.915, -1, -28.289, 32.751, -11.237, 37.403],
  [0, -28.313, 1, 32.751, 4.853, 37.403, 14.891],
  [1, 32.727, 1, -28.289, 12.253, -11.237, 14.891],
] as const satisfies readonly Wall[];

function spans(
  eye: number,
  low: number,
  high: number,
  left: number,
  right: number,
  distance: number,
  near: number,
  far: number,
) {
  // Project both extremes onto the face without dividing by the depth.
  // The near or far corner controls each extreme depending on eye position.
  const a = eye - left,
    b = right - eye;
  return (
    a * (a < 0 ? far : near) + (low - left) * distance > 0 &&
    b * (b < 0 ? far : near) + (right - high) * distance > 0
  );
}

// The archive is sealed on five sides. For any bounds fully outside it,
// a viewing ray must go through one of the two cutouts in its floor.
function crossesOpening(
  eye: number,
  low: number,
  high: number,
  left: number,
  right: number,
  distance: number,
  near: number,
  far: number,
) {
  const a = eye - left,
    b = right - eye;
  return (
    a * (a < 0 ? near : far) + (high - left) * distance >= 0 &&
    b * (b < 0 ? near : far) + (right - low) * distance >= 0
  );
}

function outsideArchiveSight(eye: Point, low: Point, high: Point) {
  const d = eye[1] - ARCHIVE_FLOOR_Y;
  if (d < 0.17 || d > 4.52 || eye[0] < -28.17 || eye[0] > -11.35 || eye[2] < 4.96 || eye[2] > 14.78)
    return false;
  if (
    high[0] > -28.35 &&
    low[0] < -11.18 &&
    high[2] > 4.79 &&
    low[2] < 14.95 &&
    high[1] > ARCHIVE_FLOOR_Y - 0.04 &&
    low[1] < 37.47
  )
    return false;
  const far = ARCHIVE_FLOOR_Y - low[1];
  if (far < 0) return true;
  const near = Math.max(0, ARCHIVE_FLOOR_Y - high[1]);
  if (!crossesOpening(eye[2], low[2], high[2], 4.79, 12.29, d, near, far)) return true;
  return (
    !crossesOpening(eye[0], low[0], high[0], -28.36, -26.43, d, near, far) &&
    !crossesOpening(eye[0], low[0], high[0], -13.09, -11.17, d, near, far)
  );
}

/** Skip a box only when the complete cone from the eye to it is opaque. */
export function behindWall(eye: Point, low: Point, high: Point) {
  if (outsideArchiveSight(eye, low, high)) return true;
  for (let i = 0; i < opaqueFaces.length; i++) {
    const face = opaqueFaces[i];
    const axis = face[0],
      plane = face[1],
      sign = face[2];
    const distance = (eye[axis] - plane) * sign;
    if (distance < 0.15) continue;
    const near = sign > 0 ? plane - high[axis] : low[axis] - plane;
    if (near < 0.035) continue;
    const far = sign > 0 ? plane - low[axis] : high[axis] - plane;
    const u = axis === 0 ? 1 : 0,
      v = axis === 2 ? 1 : 2;
    if (
      spans(eye[u], low[u], high[u], face[3], face[5], distance, near, far) &&
      spans(eye[v], low[v], high[v], face[4], face[6], distance, near, far)
    )
      return true;
  }
  return false;
}

const fixedBuilding =
  /^(?:ARCH_(?:FLOOR|CEILING|WALL|STAIR)_|PLASTER_|GLASS_|METAL_ALUMINUM_|LIGHT_GENERIC_LIGHT_|Fittings )/;

export function mountSightlines(root: Object3D, building = false) {
  const pieces: { mesh: Mesh; mask: number; low: Point; high: Point }[] = [];
  const last = new Vector3(Infinity, Infinity, Infinity);
  const eye: [number, number, number] = [0, 0, 0];
  const bounds = new Box3();
  root.updateWorldMatrix(true, true);
  root.traverseVisible((object) => {
    if (!(object instanceof Mesh) || !object.layers.isEnabled(0)) return;
    if (building && !fixedBuilding.test(object.name)) return;
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    bounds.copy(object.geometry.boundingBox!).applyMatrix4(object.matrixWorld);
    pieces.push({
      mesh: object,
      mask: object.layers.mask,
      low: bounds.min.toArray(),
      high: bounds.max.toArray(),
    });
  });
  return {
    update(position: Vector3) {
      // Looking around in place cannot reveal a surface behind an opaque wall.
      if (last.distanceToSquared(position) < 0.000001) return;
      last.copy(position);
      position.toArray(eye);
      for (const part of pieces) {
        part.mesh.layers.mask = behindWall(eye, part.low, part.high) ? 1 << SHADOW_ONLY_LAYER : part.mask;
      }
    },
    restore() {
      for (const { mesh, mask } of pieces) mesh.layers.mask = mask;
    },
  };
}
