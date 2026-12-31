import type { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";

// The floor of the raised archive belongs to the Rhino wall shell.
export const ARCHIVE_SHELL = "ARCH_WALL_PLASTER_WHITE_011";
export const ARCHIVE_WALK_SURFACE = "ARCH_FLOOR_PLASTER_WHITE_022";
export const ARCHIVE_FLOOR_Y = 32.726776123;

// Positions describe the centre of the footprint. The stairs end at Z 12.23,
// outside the two long edges of the 13.46 m wide central slab.
export const vesselPose = { scale: 0.117, rise: 0.176904, yaw: 0, offset: 0 } as const;
const sharedCase = { width: 2.52, height: 0.825, depth: 1.68, z: 8.43, y: ARCHIVE_FLOOR_Y };
export const gamePlinths = {
  game_detective_study: { ...sharedCase, x: -23.46, scale: 1.306 },
  game_shenzhen_waters: { ...sharedCase, x: -16.06, scale: 1.26 },
} as const satisfies Partial<
  Record<keyof typeof generatedExhibitLabels, typeof sharedCase & { x: number; scale: number }>
>;
export type GameWork = keyof typeof gamePlinths;
export const games = Object.keys(gamePlinths) as GameWork[];

type Place = { x: number; y: number; z: number };
export function approachingArchive({ x, y, z }: Place) {
  return y > 25 && x < -6 && x > -35 && z > -2 && z < 22;
}
export const ARCHIVE_VIEW_HEIGHT = 29.45;
export function inArchiveView({ x, y, z }: Place) {
  return y > ARCHIVE_VIEW_HEIGHT && x < -8.2 && x > -31.4 && z > 1.2 && z < 15.5;
}

// The shelf faces inward. Allow the last few treads where it is visible
// through the glass rail, but omit its draws under the slab and behind the wall.
export function canSeeArchiveShelf({ x, y, z }: Place) {
  return y > ARCHIVE_FLOOR_Y - .3 && z > 4.83 && z < 14.92 && x > -28.31 && x < -11.21;
}
