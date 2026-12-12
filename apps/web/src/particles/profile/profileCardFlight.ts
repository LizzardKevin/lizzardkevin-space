import { Vector3 } from "three";
import type { ProfileShot } from "./profileCache.ts";
import type { ProfileParticleArrays } from "./profileParticleArrays.ts";
import { profileSceneCamera } from "./profileCamera.ts";

export const PROFILE_CARD_POINTER = { radius: 0.2, gain: 0.94 } as const;
export function profileFlightHandoff(flight: number) {
  const t = Math.max(0, Math.min(1, (flight - 0.72) / 0.28));
  return t * t * (3 - 2 * t);
}

type Projection = {
  order: Uint32Array;
  horizontal: Float64Array;
  lensShift: number;
  minAspect: number;
};
type Endpoints = { shots: ProfileShot[]; 0?: Projection; 5?: Projection };
const CARD_EXTENT = 1.35;
const projections = new WeakMap<ProfileParticleArrays, Endpoints>();

/**
 * At a fixed camera endpoint, changing the aspect only scales X. Sort the
 * source IDs once in scan lines. On a resize we only need to clip both sides.
 */
function project(arrays: ProfileParticleArrays, shots: ProfileShot[], endpoint: 0 | 5): Projection {
  const frame = profileSceneCamera(shots, endpoint, 1),
    point = new Vector3();
  const rowsPerUnit = 90,
    halfRows = Math.ceil(CARD_EXTENT * rowsPerUnit);
  const size = arrays.count - arrays.groundCount - arrays.exteriorCount;
  const x = new Float64Array(size);
  // Coarse X buckets keep each scan line's sort local, without creating one
  // JS object per point. Bucket 0 is reserved for off-camera vertices.
  const columns = 256;
  const bins = new Uint16Array(size);
  const starts = new Uint32Array(2 * halfRows * columns + 2);
  let n = 0,
    minAspect = 0;
  for (let i = 0; i < size; i++) {
    const offset = i * 4;
    if (endpoint === 0 && arrays.motionA[offset] <= 0) continue;
    point.fromArray(arrays.a, offset).applyMatrix4(frame.view);
    if (point.z >= -0.01) continue;
    const y = (point.y * frame.projection.y + point.z * frame.projection.w) / -point.z;
    if (Math.abs(y) >= CARD_EXTENT) continue;
    x[i] = (point.x * frame.projection.x) / -point.z;
    minAspect = Math.max(minAspect, Math.abs(x[i]) / (CARD_EXTENT - Math.abs(frame.projection.z)));
    const column = Math.floor(columns * 0.5 * (1 + x[i] / (1 + Math.abs(x[i]))));
    const bin = 1 + (Math.floor(y * rowsPerUnit) + halfRows) * columns + column;
    bins[i] = bin;
    starts[bin]++;
    n++;
  }
  const order = new Uint32Array(n),
    horizontal = new Float64Array(n);
  for (let b = 1; b < starts.length; b++) starts[b] += starts[b - 1];
  for (let i = size - 1; i >= 0; i--) {
    const bin = bins[i];
    if (bin) order[--starts[bin]] = i;
  }
  const byX = (a: number, b: number) => x[a] - x[b];
  for (let b = 1; b < starts.length - 1; b++) {
    const begin = starts[b],
      end = starts[b + 1];
    if (end - begin > 40) order.subarray(begin, end).sort(byX);
    else
      for (let i = begin + 1; i < end; i++) {
        const id = order[i];
        let j = i;
        while (j > begin && x[order[j - 1]] > x[id]) {
          order[j] = order[j - 1];
          j--;
        }
        order[j] = id;
      }
  }
  for (let i = 0; i < n; i++) horizontal[i] = x[order[i]];
  return { order, horizontal, lensShift: frame.projection.z, minAspect };
}

export function profileCardTargets(
  arrays: ProfileParticleArrays,
  shots: ProfileShot[],
  count: number,
  aspect: number,
  endpoint: 0 | 5,
) {
  let cache = projections.get(arrays);
  if (!cache || cache.shots !== shots) {
    cache = { shots };
    projections.set(arrays, cache);
  }
  const { order, horizontal, lensShift, minAspect } = (cache[endpoint] ??= project(arrays, shots, endpoint));
  const indices = new Uint32Array(count);
  let candidates = order,
    visible = order.length;
  if (aspect <= minAspect) {
    candidates = new Uint32Array(order.length);
    visible = 0;
    for (let i = 0; i < order.length; i++) {
      if (Math.abs(horizontal[i] / aspect - lensShift) < CARD_EXTENT) candidates[visible++] = order[i];
    }
  }
  if (visible > 0) for (let i = 0; i < count; i++) indices[i] = candidates[Math.floor((i * visible) / count)];
  return indices;
}
