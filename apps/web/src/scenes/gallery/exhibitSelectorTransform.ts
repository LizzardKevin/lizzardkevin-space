import * as THREE from "three";
import { LUNAR_SELECTOR_OFFSET, SELECTOR_OPENING_CENTER, SELECTOR_PIVOT, SELECTOR_TRAVEL, type SelectorFrame } from "./exhibitSelectorMotion.ts";

const pivot = new THREE.Matrix4().makeTranslation(...SELECTOR_PIVOT);
const inversePivot = new THREE.Matrix4().makeTranslation(-SELECTOR_PIVOT[0], -SELECTOR_PIVOT[1], -SELECTOR_PIVOT[2]);
const lunarOffset = new THREE.Matrix4().makeTranslation(...LUNAR_SELECTOR_OFFSET);
const rotation = new THREE.Matrix4();
const extension = new THREE.Matrix4();

/** The Lunar GLB keeps its authored world coordinates and rides on platform A. */
export function applyLunarSelectorFrame(object: THREE.Object3D, frame: SelectorFrame) {
  rotation.makeRotationX(frame.angle);
  extension.makeTranslation(0, frame.extensions[0] - 2, 0);
  object.matrixAutoUpdate = false;
  object.matrix.copy(pivot).multiply(rotation).multiply(extension).multiply(inversePivot).multiply(lunarOffset);
  object.matrixWorldNeedsUpdate = true;
}

// The metric models stand on their local XZ plane. The face of the fully
// extended support is 25 cm above the opening; each arm is one quarter-turn apart.
const restRadius = SELECTOR_OPENING_CENTER[1] + .25 - SELECTOR_PIVOT[1] - SELECTOR_TRAVEL;
function supportTransform(slot: 1 | 2 | 3, fixedScale?: THREE.Vector3) {
  return (object: THREE.Object3D, frame: SelectorFrame) => {
    rotation.makeRotationX(frame.angle - slot * Math.PI / 2);
    extension.makeTranslation(0, restRadius + frame.extensions[slot], 0);
    object.matrixAutoUpdate = false;
    object.matrix.copy(pivot).multiply(rotation).multiply(extension).scale(fixedScale ?? object.scale);
    object.matrixWorldNeedsUpdate = true;
  };
}

export const applyHomeAliveSelectorFrame = supportTransform(1, new THREE.Vector3(.13, .13, .13));
export const selectorTransforms = [
  applyLunarSelectorFrame, applyHomeAliveSelectorFrame, supportTransform(2), supportTransform(3),
] as const;
