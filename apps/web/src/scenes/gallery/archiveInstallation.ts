import { ARCHIVE_FLOOR_Y } from "./archiveRoom.ts";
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

// Separate the atlas upload, model assembly and book on the first descent.
const arrivalHeight = { prints: 35, models: 33, book: 31.5 };
export type AtriumItem = keyof typeof arrivalHeight;

// Gate the first request only. Both sides of the screening balcony and both
// stair wells have long, unobstructed views of the atrium. Leave a lead-in
// of about 1.5 m inside each archive rail when resuming in the upper room.
export function canSeeAtrium(x: number, y: number, z: number, item: AtriumItem = "models") {
  if (y <= 20.5) return false;
  if (x >= -3.75) return y < arrivalHeight[item] && z < 8;
  return y < ARCHIVE_FLOOR_Y || z < 4.8 || x < -25 || x > -14.5;
}
