import { MathUtils, Vector3, type Camera, type Object3D } from "three";

/** Project the authored sign once, then bring it into the reading area before the visitor reaches it. */
export function projectOnboardingSign(position: readonly [number, number, number]) {
  const view = new Vector3();
  let x = 0;
  let y = 0;
  let previousTime: number | undefined;

  return (_object: Object3D, camera: Camera, size: { width: number; height: number }): [number, number] => {
    view.set(...position).applyMatrix4(camera.matrixWorldInverse);
    const distance = -view.z;
    let targetX = 0;
    let targetY = -0.08;
    if (distance > 1) {
      view.applyMatrix4(camera.projectionMatrix);
      const weight = MathUtils.smoothstep(distance, 1, 3) * (1 - MathUtils.smoothstep(distance, 8, 10))
        * (1 - MathUtils.smoothstep(Math.abs(view.x), 0.48, 0.76))
        * (1 - MathUtils.smoothstep(Math.abs(view.y), 0.30, 0.55));
      targetX = view.x * weight;
      // Absorb head bob around eye level. Larger changes of gaze still move the sign.
      const gaze = Math.sign(view.y) * Math.max(0, Math.abs(view.y) - 0.06);
      targetY = MathUtils.lerp(targetY, gaze, weight);
    }
    const now = performance.now();
    const delta = previousTime === undefined ? Infinity : Math.min((now - previousTime) / 1000, 0.05);
    previousTime = now;
    x = MathUtils.damp(x, targetX, 10, delta);
    y = MathUtils.damp(y, targetY, 8, delta);
    return [(1 + x) * size.width / 2, (1 - y) * size.height / 2];
  };
}
