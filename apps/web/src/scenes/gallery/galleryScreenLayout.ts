import { Vector3 } from "three";

// The west wall of 02 faces the aisle, perpendicular to the stills projection.
// Frame thickness is outside the film, whose pixel aspect is square.
export const LIVE_SCREEN = {
  id: "music_peekaboo_live",
  poster: "/exhibits/music_peekaboo_live/img/01-stage.webp",
  position: new Vector3(-34.43, 27.38, 15.66),
  direction: new Vector3(1, 0, 0),
  angle: Math.PI / 2,
  width: 7.29,
  height: (7.29 * 804) / 1920,
} as const;

export const PRINTING_SCREEN = {
  id: "arch_3d_printing_architecture",
  poster: "/exhibits/arch_3d_printing_architecture/video/process-poster.webp",
  position: new Vector3(-12.555, 31.64, -16.005),
  direction: new Vector3(0, 0, 1),
  angle: 0,
  width: 3.255,
  height: (3.255 * 9) / 16,
} as const;
// The east wall ends at z = 11.716 where the screening foyer opens.
// Keep the full marked-up frame on the wall. The demo plays inside the projection.
export const VOXNIP_POSTER = {
  id: "tool_voxnip",
  poster: "/covers/tool_voxnip.webp",
  position: new Vector3(-5.06, 26.78, 8.85),
  direction: new Vector3(-1, 0, 0),
  angle: -Math.PI / 2,
  width: 3.12,
  height: 1.86,
} as const;
export type GalleryScreenLayout = typeof LIVE_SCREEN | typeof PRINTING_SCREEN | typeof VOXNIP_POSTER;

// The short and tall openings already have matching colliders in the model.
export const workInProgressDoors = ["TEMP_BLOCKER_004", "TEMP_BLOCKER_005", "TEMP_BLOCKER_006"] as const;
