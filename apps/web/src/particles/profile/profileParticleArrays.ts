import { mulberry32 } from "../seededRandom.ts";
import { type ProfileExteriorData, type ProfileModelData } from "./profileCache.ts";
import { createProfileGround } from "./profileSceneDecorations.ts";

/** A single immutable source-position array for all chapters. */
export function buildProfileParticleArrays(model?: ProfileModelData, exterior?: ProfileExteriorData) {
  const ground = createProfileGround(model?.model),
    sourceCount = model?.cache.groupIndices.length ?? 24000;
  const groundCount = ground.fades.length,
    exteriorCount = exterior?.exterior.pointCount ?? 0,
    count = sourceCount + groundCount + exteriorCount;
  const a = new Float32Array(count * 4),
    motionA = new Float32Array(count * 4),
    motionB = new Float32Array(count * 4),
    control = new Float32Array(count * 4),
    ambient = new Float32Array(count * 4);
  const rng = mulberry32(0x53504143);
  for (let i = 0; i < count; i++) {
    const offset = i * 4,
      depth = 1.5 + rng() * 5;
    ambient[offset] = (rng() * 2 - 1) * depth * 1.1;
    ambient[offset + 1] = (rng() * 2 - 1) * depth * 0.62;
    ambient[offset + 2] = -depth;
    ambient[offset + 3] = rng();
    if (i >= sourceCount) {
      const j = i - sourceCount;
      const floor = j < groundCount;
      const positions = floor ? ground.positions : exterior!.cache.positions;
      const n = (floor ? j : j - groundCount) * 3;
      a[offset] = positions[n];
      a[offset + 1] = positions[n + 1];
      a[offset + 2] = positions[n + 2];
      a[offset + 3] = floor ? 0.32 : 0.8;
      if (floor) control[offset + 1] = ground.fades[j];
      control[offset + 3] = floor ? 1 : 2;
    } else if (model) {
      const n = i * 3,
        g = model.model.groups[model.cache.groupIndices[i]];
      const light = Math.min(
        1,
        0.3 +
          0.7 *
            Math.max(
              0,
              model.cache.normals[n] * 0.35 +
                model.cache.normals[n + 1] * 0.75 +
                model.cache.normals[n + 2] * 0.55,
            ),
      );
      const p = model.cache.positions;
      a[offset] = p[n];
      a[offset + 1] = p[n + 1];
      a[offset + 2] = p[n + 2];
      a[offset + 3] = light;
      if (g.kind !== "static") {
        const motion = g.kind === "height" ? motionA : motionB;
        motion[offset] = g.amplitude[0];
        if (g.kind === "crowd") motion[offset + 1] = g.amplitude[1];
        motion[offset + 2] = g.frequencyHz;
        motion[offset + 3] = g.phase[0];
      }
      control[offset] = g.pivot[1];
      control[offset + 1] = g.phase[1];
      control[offset + 2] = g.phase[1];
    }
  }
  return { a, motionA, motionB, control, ambient, count, groundCount, exteriorCount };
}
export type ProfileParticleArrays = ReturnType<typeof buildProfileParticleArrays>;
