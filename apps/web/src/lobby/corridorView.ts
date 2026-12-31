import { Matrix4, Vector3, type Camera } from "three";
import { CORRIDOR_DEPTH_COMPRESSION, easePassage } from "./galleryPassageMotion.ts";

// The authored eye is at z = -36.868 and the first tread starts at -21.784.
const ENTRANCE_LENGTH = 15.084;

/**
 * Reproject both the moving vertices and their resting texture coordinates.
 * Inverting the depth compression in homogeneous coordinates keeps each cut
 * attached to the same spot on the real corridor when walking or turning.
 */
export function createCorridorView(camera: Camera) {
  camera.updateWorldMatrix(true, false);
  const initialPosition = camera.position.clone();
  const initialRotation = camera.quaternion.clone();
  const projection = camera.projectionMatrix.elements;
  const unit = ENTRANCE_LENGTH * CORRIDOR_DEPTH_COMPRESSION;
  const toWorld = new Matrix4().set(
    1 / projection[0], 0, 0, 0,
    0, 1 / projection[5], 0, 0,
    0, 0, -1, 0,
    0, 0, (CORRIDOR_DEPTH_COMPRESSION - 1) / unit, 1 / unit,
  ).premultiply(camera.matrixWorld);
  const delta = new Vector3();
  let uncovered = 0;

  return function update(matrix: Matrix4) {
    camera.updateWorldMatrix(true, false);
    const p = camera.projectionMatrix.elements;
    matrix.makeScale(p[0], p[5], -1).multiply(camera.matrixWorldInverse).multiply(toWorld);

    // Reveal newly visible areas as live geometry instead of stretching the edge of the old image.
    delta.subVectors(camera.position, initialPosition);
    const turn = initialRotation.angleTo(camera.quaternion);
    uncovered = Math.max(uncovered, easePassage(.025, .28, turn), easePassage(.04, 1.55, delta.length()));
    return uncovered;
  };
}
