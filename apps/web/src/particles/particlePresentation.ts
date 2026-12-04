import type { ParticleCacheData } from "./particleCacheLoader.ts";

export const DEFAULT_PARTICLE_ELEVATION = Math.atan(0.15);
export type ParticlePresentation = Readonly<{ scale: number; rotationY: number; elevation?: number }>;
export const DEFAULT_PARTICLE_PRESENTATION: ParticlePresentation = { scale: 1, rotationY: 0 };

/** Transform model anchors once, without changing the shared cache or the ground field. */
export function centerAndTransformParticles(data: ParticleCacheData, presentation: ParticlePresentation) {
  const { scale, rotationY } = presentation;
  const center = data.boundsMin.map((value, i) => (value + data.boundsMax[i]) / 2);
  const cosine = Math.cos(rotationY), sine = Math.sin(rotationY);
  const positions = new Float32Array(data.positions.length);
  const normals = rotationY === 0 ? data.normals : new Float32Array(data.normals.length);
  for (let i = 0; i < positions.length; i += 3) {
    const x = data.positions[i] - center[0], y = data.positions[i + 1] - center[1], z = data.positions[i + 2] - center[2];
    positions[i] = (cosine * x + sine * z) * scale;
    positions[i + 1] = y * scale;
    positions[i + 2] = (-sine * x + cosine * z) * scale;
    if (rotationY !== 0) {
      const nx = data.normals[i], nz = data.normals[i + 2];
      normals[i] = cosine * nx + sine * nz;
      normals[i + 1] = data.normals[i + 1];
      normals[i + 2] = -sine * nx + cosine * nz;
    }
  }
  return { positions, normals };
}
