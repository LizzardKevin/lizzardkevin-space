import { ARCHIVE_FLOOR_Y, gamePlinths, games } from "./archiveRoom.ts";
import { archivePrints } from "./galleryPrintLayout.ts";

const ceiling = ARCHIVE_FLOOR_Y + 4.7;
export const archiveRails = [-26.441, -13.075].map((x) => ({
  x,
  y: ARCHIVE_FLOOR_Y,
  z: 8.41,
  length: 7.05,
  height: 0.985,
}));

export const lightPanels = games.map((id) => {
  const { x, z } = gamePlinths[id];
  return { x, z: z + 0.49, y: ceiling - 0.088, width: 3.76, depth: 1.64 };
});

export const lightTracks = [6.54, 13.06].map((z) => ({
  z,
  x: -19.76,
  y: ceiling - 0.038,
  length: 12.68,
}));

// Each light aims at the upper part of its print. Both the offline light
// solver and the physical spot heads use the same origin and target.
export const printLights = archivePrints.flatMap(({ position: [x, y, z], rotation, cells, height }) => {
  const near = rotation === 0;
  const end = Math.abs(rotation) === Math.PI / 2;
  return (cells === 2 ? [-1.26, 1.26] : [0]).map((offset) => ({
    origin: [
      end ? (x < -20 ? -25.91 : -13.61) : x + offset,
      ceiling - 0.237,
      lightTracks[near ? 0 : 1].z,
    ] as const,
    aim: [x + offset, y + height * (cells === 2 ? 0.385 : 0.45), z] as const,
    power: end ? 1.42 : cells === 2 ? 2.18 : 1.86,
  }));
});
