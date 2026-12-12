import { prepareParticleField, type ParticleFieldRequest } from "./projectedParticleDensity.ts";

self.onmessage = ({ data }: MessageEvent<ParticleFieldRequest>) => {
  const field = prepareParticleField(data);
  const { positions, normals, rands, fades, alts, groundWeights } = field.merged;
  self.postMessage(field, {
    transfer: [positions.buffer, normals.buffer, rands.buffer, fades.buffer, alts.buffer, groundWeights.buffer],
  });
};
