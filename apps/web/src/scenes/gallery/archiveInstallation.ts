import type { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";

// Positions and dimensions are in metres. Both sides of the central stair stay clear.
export const ARCHIVE_MODELS = [
  { id: "arch_storyline_studio", base: [-10.66, 13.31, 1.42], size: [2.04, 0.71, 2.04], yaw: -1.08 },
  { id: "arch_sky_village", base: [-3.44, 13.31, 1.42], size: [3.43, 0.91, 3.11], yaw: 0 },
  { id: "arch_three_circles_in", base: [-7.05, 14.31, -7.24], size: [4.26, 0.96, 4.82], yaw: 0 },
] as const satisfies readonly {
  id: keyof typeof generatedExhibitLabels;
  base: readonly [number, number, number];
  size: readonly [number, number, number];
  yaw: number;
}[];

export type ArchiveModel = (typeof ARCHIVE_MODELS)[number];
