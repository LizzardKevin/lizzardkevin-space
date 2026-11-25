import type { Node } from 'three/webgpu';
import { Fn, If, Loop, cameraViewMatrix, cos, exp, float, int, screenSize, smoothstep, vec2, vec3, vec4 } from 'three/tsl';
import type { ParticleWakeUniforms } from './ParticleWake.ts';

/** Distort each moving anchor along the sampled stroke, with a gentle travelling wave. */
export function particleWakeNode(wake: ParticleWakeUniforms) {
  return Fn(([anchor, screenPosition, strength]: [Node<'vec3'>, Node<'vec2'>, Node<'float'>]) => {
    const displacement = vec3(0).toVar();
    const total = float(0).toVar();
    const view = cameraViewMatrix.mul(vec4(anchor, 1)).xyz;
    Loop({ start: int(0), end: int(wake.count), type: 'int', condition: '<' }, ({ i }) => {
      const center = wake.centers.element(i);
      const impulse = wake.impulses.element(i);
      const delta = anchor.sub(center.xyz);
      const depth = view.z.sub(cameraViewMatrix.mul(vec4(center.xyz, 1)).z);
      const distance = vec4(delta, depth.mul(3)).length().div(center.w);
      If(distance.lessThan(1.15), () => {
        const falloff = exp(distance.mul(distance).mul(-2.1))
          .mul(smoothstep(float(.7), float(1.15), distance).oneMinus());
        const ripple = cos(distance.mul(9).sub(impulse.w.mul(11))).mul(.32).add(.68);
        displacement.addAssign(impulse.xyz.mul(falloff).mul(ripple));
        total.addAssign(falloff);
      });
    });
    // Preserve the existing pull close to the pointer and soften its long trail.
    const cursorDistance = screenPosition.sub(wake.cursor).mul(vec2(screenSize.x.div(screenSize.y), 1)).length();
    const proximity = float(1).sub(smoothstep(float(.10), float(.48), cursorDistance).mul(.7));
    return displacement.div(total.max(1)).mul(strength).mul(proximity);
  });
}
