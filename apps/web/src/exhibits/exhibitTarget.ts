import * as THREE from "three";
import { EXHIBIT_TARGET } from "../scenes/gallery/galleryConfig.ts";

export type WorkExhibitTarget = {
  exhibitId: string;
  interactionKind: "exhibit";
  object: THREE.Object3D;
  suppressHoverHighlight?: boolean;
};

export type ExhibitTarget = WorkExhibitTarget | {
  interactionKind: "projector" | "selector";
  object: THREE.Object3D;
};

/** Use the surface under the crosshair. A tall building's centre can be
 * several floors away even when its entrance is immediately in front of us. */
export function isExhibitWithinRange(hitDistance: number, object: THREE.Object3D): boolean {
  return hitDistance <= resolveExhibitTargetMaxDistance(object);
}

/** A detailed model can request a gentler glow to keep small surfaces readable. */
export function resolveExhibitHoverIntensity(object: THREE.Object3D): number {
  let current: THREE.Object3D | null = object;
  while (current) {
    const intensity = current.userData?.exhibitHoverIntensity;
    if (typeof intensity === "number" && Number.isFinite(intensity)) {
      return THREE.MathUtils.clamp(intensity, 0, EXHIBIT_TARGET.emissiveIntensity);
    }
    current = current.parent;
  }
  return EXHIBIT_TARGET.emissiveIntensity;
}

function resolveExhibitTargetMaxDistance(object: THREE.Object3D): number {
  let current: THREE.Object3D | null = object;
  while (current) {
    const maxDistance = current.userData?.exhibitMaxDistance;
    if (typeof maxDistance === "number" && Number.isFinite(maxDistance) && maxDistance > 0) {
      return maxDistance;
    }
    current = current.parent;
  }
  return EXHIBIT_TARGET.maxDistance;
}

function suppressesHoverHighlight(object: THREE.Object3D) {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current.userData?.disableExhibitHoverHighlight === true) return true;
    current = current.parent;
  }
  return false;
}

export function buildExhibitTarget(object: THREE.Object3D, exhibitId: string): WorkExhibitTarget {
  return {
    exhibitId,
    object,
    interactionKind: "exhibit",
    suppressHoverHighlight: suppressesHoverHighlight(object),
  };
}
