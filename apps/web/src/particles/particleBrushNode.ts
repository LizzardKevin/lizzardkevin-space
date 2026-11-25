import { Vector4 } from 'three';
import type { Node } from 'three/webgpu';
import { Fn, If, Loop, cameraViewMatrix, float, int, sin, smoothstep, uniform, uniformArray, vec3, vec4 } from 'three/tsl';

export const BRUSH_SLOTS = 5;

export function createBrushUniforms() {
  const centers = Array.from({ length: BRUSH_SLOTS }, () => new Vector4());
  const impulses = Array.from({ length: BRUSH_SLOTS }, () => new Vector4());
  return {
    centerNodes: uniformArray<'vec4'>(centers, 'vec4'),
    impulseNodes: uniformArray<'vec4'>(impulses, 'vec4'),
    centers,
    impulses,
    count: uniform(0),
  };
}

export type BrushUniforms = ReturnType<typeof createBrushUniforms>;

/** Evaluate erosion at the current, undisturbed anchor, including during a morph. */
export function particleBrushNode(u: BrushUniforms) {
  return Fn(([anchor, seed, time, strength]: [Node<'vec3'>, Node<'float'>, Node<'float'>, Node<'float'>]) => {
    const push = vec3(0).toVar();
    const total = float(0).toVar();
    const exposure = float(0).toVar();
    const driftScale = seed.lessThan(.65).select(float(.09), seed.lessThan(.91).select(float(.28), float(.67)));
    const pushScale = seed.lessThan(.65).select(float(.55), float(1));
    const view = cameraViewMatrix.mul(vec4(anchor, 1)).xyz;
    Loop({ start: int(0), end: int(u.count), type: 'int', condition: '<' }, ({ i }) => {
      const center = u.centerNodes.element(i);
      const delta = anchor.sub(center.xyz);
      // A short depth range protects surfaces behind the frontmost sample.
      const depthDelta = view.z.sub(cameraViewMatrix.mul(vec4(center.xyz, 1)).z);
      const distance = vec4(delta, depthDelta.mul(2.5)).length().div(center.w);
      If(distance.lessThan(1.12), () => {
        const edge = distance.add(seed.sub(.5).mul(.24));
        const impulse = u.impulseNodes.element(i);
        const freed = smoothstep(float(.06), float(.78), impulse.w.sub(edge)).mul(strength);
        const phase = time.mul(1.9).add(seed.mul(36));
        const drift = vec3(sin(phase), sin(phase.mul(.91).add(2)), sin(phase.mul(.74).add(4))).mul(driftScale);
        push.addAssign(drift.add(impulse.xyz.mul(pushScale)).mul(freed.mul(center.w)));
        total.addAssign(freed);
        exposure.assign(exposure.max(freed));
      });
    });
    return vec4(push.div(total.mul(1.2).max(1)), exposure);
  });
}
