import * as THREE from "three";
import type { ExhibitTarget, WorkExhibitTarget } from "../exhibits/exhibitTarget";

export type ExhibitFocusDepth = Readonly<{
  near: number;
  far: number;
  focus: number;
}>;

export type FocusDepthTransition = Readonly<{
  startFar: number;
  currentFar: number;
  elapsed: number;
}>;

const FOCUS_DEPTH_TRANSITION_SECONDS = 0.3;

export function startFocusDepthTransition(previousFar: number | null, targetFar: number): FocusDepthTransition {
  const startFar = previousFar ?? targetFar;
  return { startFar, currentFar: startFar, elapsed: 0 };
}

export function advanceFocusDepthTransition(
  state: FocusDepthTransition,
  targetFar: number,
  deltaSeconds: number,
): FocusDepthTransition {
  const delta = Number.isFinite(deltaSeconds) ? Math.max(0, deltaSeconds) : 0;
  const elapsed = Math.min(FOCUS_DEPTH_TRANSITION_SECONDS, state.elapsed + delta);
  const progress = elapsed / FOCUS_DEPTH_TRANSITION_SECONDS;
  const eased = progress * progress * (3 - 2 * progress);
  return { ...state, elapsed, currentFar: THREE.MathUtils.lerp(state.startFar, targetFar, eased) };
}

export type ExhibitFocusSample = {
  target: WorkExhibitTarget;
  hitPoint: THREE.Vector3;
};

export function updateExhibitFocusSample(
  ref: { current: ExhibitFocusSample | null },
  target: ExhibitTarget | null,
  point: THREE.Vector3 | null,
) {
  if (!target || target.interactionKind !== "exhibit" || !point) {
    ref.current = null;
    return;
  }
  if (ref.current?.target.object === target.object && ref.current.target.exhibitId === target.exhibitId) {
    ref.current.target = target;
    ref.current.hitPoint.copy(point);
    return;
  }
  ref.current = { target, hitPoint: point.clone() };
}

/** Cache once when an exhibit becomes the target, rather than traversing every frame. */
export function computeVisibleExhibitBounds(object: THREE.Object3D): THREE.Box3 {
  const bounds = new THREE.Box3();
  const meshBounds = new THREE.Box3();
  object.updateWorldMatrix(true, true);
  object.traverseVisible((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || child.name.startsWith("COL_") || !mesh.geometry) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (materials.every((material) => !material.visible)) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox) return;
    meshBounds.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
    bounds.union(meshBounds);
  });
  return bounds;
}

const viewBounds = new THREE.Box3();
const viewHit = new THREE.Vector3();

/** Distances are along the camera's optical axis, in world units. */
export function resolveFocusDepth(
  camera: THREE.Camera,
  worldBounds: THREE.Box3,
  hit: THREE.Vector3,
  padding = 0.15,
): ExhibitFocusDepth {
  camera.updateWorldMatrix(true, false);
  const focus = Math.max(0.01, -viewHit.copy(hit).applyMatrix4(camera.matrixWorldInverse).z);
  if (worldBounds.isEmpty()) {
    return { near: Math.max(0.01, focus - padding), far: focus + padding, focus };
  }
  viewBounds.copy(worldBounds).applyMatrix4(camera.matrixWorldInverse);
  const near = Math.max(0.01, Math.min(-viewBounds.max.z, focus) - padding);
  const far = Math.max(near, -viewBounds.min.z + padding, focus + padding);
  return { near, far, focus };
}
