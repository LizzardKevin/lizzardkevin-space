import type { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";

// Main hall, inside the four walks around the original displays.
// Keep the southeast corner open to the stair.
export const MAIN_FLOOR = 21.976776123;
export const ARCHIVE_MODELS = [
  { id: "arch_storyline_studio", base: [-25.48, MAIN_FLOOR, -10.13], size: [1.92, 0.72, 1.92], yaw: -1.08 },
  { id: "arch_sky_village", base: [-14.05, MAIN_FLOOR, -10.13], size: [2.95, 0.76, 2.68], yaw: 0 },
  { id: "arch_waterfront_complex", base: [-25.48, MAIN_FLOOR, -1.18], size: [3.62, 0.73, 2.5], yaw: Math.PI },
] as const satisfies readonly {
  id: keyof typeof generatedExhibitLabels;
  base: readonly [number, number, number];
  size: readonly [number, number, number];
  yaw: number;
}[];

export type ArchiveModel = (typeof ARCHIVE_MODELS)[number];
