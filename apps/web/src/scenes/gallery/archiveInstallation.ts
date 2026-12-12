import type { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";

// Centre the two models on the open bays between the atrium columns.
// The western sightline starts at the bottom of the cinema stairs.
export const MAIN_FLOOR = 21.976776123;
export const ARCHIVE_MODELS = [
  { id: "arch_sky_village", base: [-12.555, MAIN_FLOOR, -10.13], size: [2.95, 0.76, 2.68], yaw: 0 },
  { id: "arch_waterfront_complex", base: [-26.9714, MAIN_FLOOR, -1.18], size: [3.62, 0.73, 2.5], yaw: Math.PI },
] as const satisfies readonly {
  id: keyof typeof generatedExhibitLabels;
  base: readonly [number, number, number];
  size: readonly [number, number, number];
  yaw: number;
}[];

export type ArchiveModel = (typeof ARCHIVE_MODELS)[number];

export function canSeeAtrium(x: number, y: number, z: number) {
  return x < -3.75 && y > 20.5 && z < 8 && !(y > 32.48 && z > 4.8 && x > -28.41 && x < -11.11);
}
