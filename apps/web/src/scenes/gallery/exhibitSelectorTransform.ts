import * as THREE from "three";
import { LUNAR_SELECTOR_OFFSET, SELECTOR_PIVOT, type SelectorFrame } from "./exhibitSelectorMotion.ts";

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

// The metric B asset has its origin on the support surface. At rest B faces -Z.
const homeRestFace = new THREE.Vector3(-26.971393585205078, 18.462194442749023, -7.4235124588012695);
const bLocal = homeRestFace.sub(new THREE.Vector3(...SELECTOR_PIVOT));
const bOrientationScale = new THREE.Matrix4().makeRotationX(-Math.PI / 2)
  .multiply(new THREE.Matrix4().makeScale(.13, .13, .13));

export function applyHomeAliveSelectorFrame(object: THREE.Object3D, frame: SelectorFrame) {
  rotation.makeRotationX(frame.angle);
  extension.makeTranslation(bLocal.x, bLocal.y, bLocal.z - frame.extensions[1]);
  object.matrixAutoUpdate = false;
  object.matrix.copy(pivot).multiply(rotation).multiply(extension).multiply(bOrientationScale);
  object.matrixWorldNeedsUpdate = true;
}

export const selectorTransforms = [applyLunarSelectorFrame, applyHomeAliveSelectorFrame] as const;
