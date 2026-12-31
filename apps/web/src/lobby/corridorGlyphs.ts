import {
  DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry,
  Vector3, type Quaternion,
} from "three";
import { easePassage } from "./galleryPassageMotion.ts";

// Sample the polygon on a regular text grid in its resting view. Each character
// has a position in the room, plus an independent flight away from its surface.
export function corridorGlyphs(aspect: number) {
  const geometry = new InstancedBufferGeometry();
  const cells: { local: Vector3; billboard: Vector3; drift: Vector3; seat: number }[] = [];
  const source: number[] = [];
  const timing: number[] = [];
  const point = new Vector3();
  let motion: InstancedBufferAttribute;

  function sample(front: Vector3[], center: Vector3, normal: Vector3, seatAt: (p: Vector3) => number, id: number) {
    const first = cells.length;
    const projected = front.map(p => p.clone().divideScalar(p.z));
    const step = .0165 / center.z;
    const min = Math.min(...projected.map(p => p.y));
    const max = Math.max(...projected.map(p => p.y));
    const distance = normal.dot(front[0]);
    const random = (v: number) => Math.sin(id * 95.128 + v * 42.031);
    const phase = random(.28);
    const slant = random(.91) * .32;
    const axis = new Vector3(0, 0, 1);
    for (let row = 0; row < (max - min) / step; row++) {
      const y = max - (row + .5) * step;
      let left = Infinity, right = -Infinity;
      for (const [i, a] of projected.entries()) {
        const b = projected[(i + 1) % projected.length];
        if ((a.y > y) === (b.y > y)) continue;
        const x = a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y);
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
      const line = random(Math.floor(row / 3));
      for (let col = 0; col < (right - left) / (step * .58); col++) {
        const x = left + (col + .5) * (step * .58);
        if (x > right) break;
        point.set(x, y, 1);
        point.multiplyScalar(distance / normal.dot(point));
        const seed = random(cells.length + .72);
        const drift = new Vector3(.084 * line + .001 * seed, .024 * phase + .001 * seed, -.085 + .075 * phase + .001 * seed);
        const seat = seatAt(point);
        const local = point.clone().sub(center);
        const billboard = new Vector3(x * center.z - center.x, y * center.z - center.y, 0).applyAxisAngle(axis, slant);
        cells.push({ local, billboard, drift, seat });
        // Negative slots use the luminance ramp. Other rows form readable runs of source.
        const slot = row % 3 !== 0 ? (1 + (row + id) % 15) * 32 + col % 32 : -1;
        source.push((x / aspect + 1) * .5, (1 - y) * .5, slot, step * point.z);
        timing.push(seat, slant, seed);
      }
    }
    const end = cells.length;
    return (time: number, origin: Vector3, rotation: Quaternion, visibility: number) => {
      for (let i = first; i < end; i++) {
        const { local, billboard, drift, seat } = cells[i];
        const remaining = seat - time;
        const loose = easePassage(-.01, .18, remaining);
        const alpha = visibility * easePassage(-.014, .055, remaining);
        point.copy(local).applyQuaternion(rotation).lerp(billboard, loose * .94).add(origin);
        point.addScaledVector(drift, loose * center.z);
        point.y += Math.sin(phase * 5 + time * 7) * loose * .014;
        motion.setXYZW(i, point.x / aspect, point.y, point.z - .0015, alpha);
      }
    };
  }

  function seal() {
    motion = new InstancedBufferAttribute(new Float32Array(cells.length * 4), 4).setUsage(DynamicDrawUsage);
    geometry.instanceCount = cells.length;
    geometry.setAttribute("glyphOrigin", motion);
    geometry.setAttribute("glyphSample", new InstancedBufferAttribute(new Float32Array(source), 4));
    geometry.setAttribute("glyphTiming", new InstancedBufferAttribute(new Float32Array(timing), 3));
    geometry.setAttribute("position", new Float32BufferAttribute([-.5,-.5,0, .5,-.5,0, .5,.5,0, -.5,.5,0], 3));
    geometry.setAttribute("uv", new Float32BufferAttribute([0,1, 1,1, 1,0, 0,0], 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    return motion;
  }
  return { geometry, sample, seal };
}
