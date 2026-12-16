import { buildModelParticleArrays, type ModelParticleArrays } from "./mergeParticleArrays.ts";
import type { ParticleCacheData } from "./particleCacheLoader.ts";
import { createAmbientPointField } from "./ambientPointField.ts";
import { createGroundPointField, GROUND_STYLE } from "./groundPointField.ts";
import { centerAndTransformParticles, DEFAULT_PARTICLE_ELEVATION, type ParticlePresentation } from "./particlePresentation.ts";

export const PARTICLE_DENSITY = {
  referenceHeight: 900, cellPixels: 4, samplesPerCell: 2, diameterPixels: 1.6, spacingRatio: .66,
} as const;

/** Link selected points into screen-space buckets. Search complete rings until
 * the closest unvisited edge is farther than the best exact neighbour. */
function meanSpacing(
  indices: Uint32Array, x: Float64Array, y: Float64Array, cell: Int32Array,
  size: number, stride: number, heads: Int32Array, next: Int32Array,
) {
  if (indices.length < 2) return 0;
  heads.fill(-1);
  for (const i of indices) {
    next[i] = heads[cell[i]];
    heads[cell[i]] = i;
  }
  let sum = 0;
  for (const i of indices) {
    const cx = cell[i] % stride, cy = Math.floor(cell[i] / stride);
    const fx = x[i] - Math.floor(x[i] / size) * size;
    const fy = y[i] - Math.floor(y[i] / size) * size;
    const edge = Math.min(fx, size - fx, fy, size - fy);
    let best = Infinity;
    for (let ring = 0; ; ring++) {
      const left = Math.max(0, cx - ring), right = Math.min(stride - 1, cx + ring);
      const top = Math.max(0, cy - ring), bottom = Math.min(heads.length / stride - 1, cy + ring);
      for (let row = top; row <= bottom; row++) {
        const rim = Math.abs(row - cy) === ring;
        for (let col = rim ? left : cx - ring; col <= right; col += rim ? 1 : ring * 2) {
          if (col < 0) continue;
          for (let j = heads[row * stride + col]; j !== -1; j = next[j]) {
            if (i === j) continue;
            const dx = x[i] - x[j], dy = y[i] - y[j];
            best = Math.min(best, dx * dx + dy * dy);
          }
        }
      }
      const margin = edge + ring * size;
      if (best <= margin * margin) break;
    }
    sum += Math.sqrt(best);
  }
  return sum / indices.length;
}

// Work transitions match local neighbourhoods in projection. Sorting only
// the retained samples leaves density selection and tie-breaking untouched.
function spatialRanks(selected: Uint32Array, x: Float64Array, y: Float64Array) {
  selected.sort((i, j) => y[i] - y[j]);
  const band = Math.max(1, Math.ceil(selected.length / 32));
  for (let i = 0; i < selected.length; i += band) {
    selected.subarray(i, i + band).sort((a, b) => x[a] - x[b]);
  }
}

/** Calibrate against the previous 4px/two-sample field. A 66% distance request
 * is not a 1.5x point-count request; finite source coverage is measured directly. */
export function sampleProjectedDensity(model: ModelParticleArrays, distance: number,
  spacingRatio: number = PARTICLE_DENSITY.spacingRatio, elevation = DEFAULT_PARTICLE_ELEVATION,
  order?: typeof spatialRanks,
) {
  const { referenceHeight, samplesPerCell, diameterPixels } = PARTICLE_DENSITY;
  const focal = referenceHeight / (2 * Math.tan(Math.PI / 8));
  const c = Math.cos(elevation), s = Math.sin(elevation);
  const x = new Float64Array(model.rands.length), y = new Float64Array(model.rands.length);
  const priorities = new Uint32Array(model.rands.length);
  let minX = 0, maxX = 0, minY = 0, maxY = 0;
  for (let i = 0; i < model.rands.length; i++) {
    let hash = Math.floor(model.rands[i] * 0xffffffff) >>> 0;
    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
    priorities[i] = (hash ^ (hash >>> 16)) >>> 0;
    const depth = Math.max(distance - model.positions[i * 3 + 1] * s - model.positions[i * 3 + 2] * c, distance * .01);
    x[i] = model.positions[i * 3] / depth * focal;
    y[i] = (model.positions[i * 3 + 1] * c - model.positions[i * 3 + 2] * s) / depth * focal;
    minX = Math.min(minX, x[i]); maxX = Math.max(maxX, x[i]);
    minY = Math.min(minY, y[i]); maxY = Math.max(maxY, y[i]);
  }
  const n = model.rands.length;
  if (![minX, maxX, minY, maxY].every(Number.isFinite)) {
    throw new Error("Cannot sample non-finite particle coordinates");
  }
  // Bound the search grid by the number of points even for sparse projections.
  const size = Math.max(PARTICLE_DENSITY.cellPixels / 2, Math.max(maxX - minX, maxY - minY) / (2 * Math.sqrt(n || 1)));
  const left = Math.floor(minX / size), top = Math.floor(minY / size);
  const stride = Math.floor(maxX / size) - left + 1;
  const heads = new Int32Array(stride * (Math.floor(maxY / size) - top + 1));
  const cell = new Int32Array(n), next = new Int32Array(n);
  for (let i = 0; i < n; i++) cell[i] = (Math.floor(y[i] / size) - top) * stride + Math.floor(x[i] / size) - left;
  const selectedPoint = new Uint8Array(n);
  const winners = new Int32Array(n * samplesPerCell);
  // Reuse the grid for every density trial. Size by point count, not by
  // projected bounds, so sparse silhouettes don't allocate a screen-sized map.
  const buckets = new Int32Array(2 ** Math.ceil(Math.log2(Math.max(1, 2 * n))));
  const mask = buckets.length - 1;
  const keys = new Float64Array(n);
  const select = (cellPixels: number) => {
    const rowWidth = Math.floor(maxX / cellPixels) - Math.floor(minX / cellPixels) + 1;
    let occupiedCells = 0;
    buckets.fill(-1);
    winners.fill(-1);
    for (let i = 0; i < n; i++) {
      const key = Math.floor(x[i] / cellPixels) + rowWidth * Math.floor(y[i] / cellPixels);
      let bucket = Math.imul(key ^ (key >>> 16), 0x9e3779b1) & mask;
      while (buckets[bucket] !== -1 && keys[buckets[bucket]] !== key) bucket = (bucket + 1) & mask;
      if (buckets[bucket] === -1) {
        buckets[bucket] = occupiedCells;
        keys[occupiedCells++] = key;
      }
      const start = buckets[bucket] * samplesPerCell;
      // Bounded insertion, with ties kept in source order.
      let candidate = i;
      for (let slot = start; slot < start + samplesPerCell; slot++) {
        const current = winners[slot];
        if (current === -1) { winners[slot] = candidate; break; }
        if (priorities[candidate] < priorities[current]
          || (priorities[candidate] === priorities[current] && candidate < current)) {
          winners[slot] = candidate;
          candidate = current;
        }
      }
    }
    let count = 0;
    selectedPoint.fill(0);
    for (let i = 0; i < occupiedCells * samplesPerCell; i++) {
      if (winners[i] === -1) continue;
      selectedPoint[winners[i]] = 1;
      count++;
    }
    const indices = new Uint32Array(count);
    for (let i = 0, j = 0; i < n; i++) if (selectedPoint[i]) indices[j++] = i;
    return { indices, occupiedCells, cellPixels, meanSpacing: meanSpacing(indices, x, y, cell, size, stride, heads, next) };
  };
  const baseline = select(PARTICLE_DENSITY.cellPixels);
  const target = baseline.meanSpacing * spacingRatio;
  let best = baseline;
  if (spacingRatio < 1 && target > 1e-8) {
    let low: number = .25, high: number = PARTICLE_DENSITY.cellPixels;
    for (let iteration = 0; iteration < 8; iteration++) {
      const candidate = select((low + high) / 2);
      if (Math.abs(candidate.meanSpacing - target) < Math.abs(best.meanSpacing - target)) best = candidate;
      if (candidate.meanSpacing > target) high = candidate.cellPixels; else low = candidate.cellPixels;
      if (Math.abs(best.meanSpacing / target - 1) < .005) break;
    }
  }
  const selected = best.indices, pointCount = selected.length;
  order?.(selected, x, y);
  const positions = new Float32Array(pointCount * 3), normals = new Float32Array(pointCount * 3), rands = new Float32Array(pointCount);
  for (let i = 0; i < pointCount; i++) {
    const source = selected[i];
    for (let axis = 0; axis < 3; axis++) {
      positions[i * 3 + axis] = model.positions[source * 3 + axis];
      normals[i * 3 + axis] = model.normals[source * 3 + axis];
    }
    rands[i] = model.rands[source];
  }
  return { positions, normals, rands, pointCount, occupiedCells: best.occupiedCells,
    cellPixels: best.cellPixels, meanSpacing: best.meanSpacing, baselineMeanSpacing: baseline.meanSpacing,
    projectedDensity: pointCount / Math.max(baseline.occupiedCells * PARTICLE_DENSITY.cellPixels ** 2, 1),
    pointSize: diameterPixels * 2 * distance / referenceHeight };
}

export type ParticleFieldRequest = {
  data: ParticleCacheData;
  presentation: ParticlePresentation;
  radius: number;
  calibrationDistance: number;
  distance: number;
  offset: number;
  groundY: number;
};

/** Shared by the interactive calibration page and the work-page worker. */
export function prepareParticleField(request: ParticleFieldRequest) {
  const { data, presentation, radius, calibrationDistance, distance, offset, groundY } = request;
  const transformed = centerAndTransformParticles(data, presentation);
  const sampled = sampleProjectedDensity(
    { ...transformed, rands: data.rands }, calibrationDistance, undefined, presentation.elevation, spatialRanks,
  );
  const ambient = createAmbientPointField(sampled.pointCount);
  const ground = createGroundPointField(groundY, distance, offset, {
    radius: radius * presentation.scale * GROUND_STYLE.radiusFactor,
    modelDensity: sampled.projectedDensity,
  });
  return {
    merged: buildModelParticleArrays(sampled, sampled.pointCount, ambient, ground),
    modelCount: sampled.pointCount,
    pointSize: sampled.pointSize,
  };
}

export type ParticleField = ReturnType<typeof prepareParticleField>;
