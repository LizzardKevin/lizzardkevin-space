import { ARCHIVE_FLOOR_Y, gamePlinths, type GameWork } from "./archiveRoom.ts";
import type { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";

export const PRINT_FINISH = {
  mat: "#b7bcc0",
  edge: "#909598",
  depth: 0.056,
  rim: 0.028,
} as const;

export type PrintPlacement = {
  id: keyof typeof generatedExhibitLabels;
  position: readonly [number, number, number];
  rotation: number;
  width: number;
  height: number;
  file: string;
};

// A wide room view should remain selectable from the opposite aisle,
// even through the gap above its model. Small studies retain a close reach.
export function printViewingDistance(width: number) {
  return Math.max(7, 2.25 * width);
}

// The bays between the full-height columns are 2.52 m clear. All four
// walls use the same 2.24 m by 1.40 m mounting board and a 28 mm moulding.
function atrium(
  id: PrintPlacement["id"],
  file: string,
  x: number,
  z: number,
  rotation: number,
  y = 23.3,
): PrintPlacement {
  return { id, file, position: [x, y, z], rotation, width: 2.296, height: 1.456 };
}

export const atriumColumns = 4;
export const atriumPrints = [
  atrium("arch_treehabitat", "img/FL-8.webp", -5.105, -8.54, -Math.PI / 2),
  atrium("arch_treehabitat", "img/FL-10.webp", -5.105, -2.78, -Math.PI / 2),
  atrium("arch_uabb_exhibit", "img/uabb-board-10-page-010.webp", -15.44, 4.675, Math.PI),
  atrium("arch_uabb_exhibit", "img/uabb-board-11-page-011.webp", -24.09, 4.675, Math.PI),
  atrium("arch_lunar_station", "pages/04-ring-structure.webp", -34.42, 0.1, Math.PI / 2),
  atrium("arch_the_home_alive", "img/06-room-compositions.webp", -34.42, -2.78, Math.PI / 2),
  atrium("arch_antarctic_station", "img/02-physical-model.webp", -34.42, -8.54, Math.PI / 2),
  atrium("arch_sovereignty_of_voices", "img/04-covered-promenade.webp", -34.42, -11.42, Math.PI / 2),
  atrium("arch_mongolia_new_city", "img/07.webp", -24.09, -15.99, 0),
  atrium("arch_mongolia_new_city", "img/02.webp", -21.2, -15.99, 0),
  atrium("arch_mongolia_new_city", "img/05.webp", -18.32, -15.99, 0),
  atrium("arch_mongolia_new_city", "img/06.webp", -15.44, -15.99, 0),
  atrium("arch_sky_village", "img/08-roof-garden.webp", -5.105, -11.42, -Math.PI / 2),
  atrium("arch_storyline_studio", "img/04-section-sketch.webp", -34.42, -14.42, Math.PI / 2),
  atrium("arch_waterfront_complex", "img/01.webp", -34.42, 3.03, Math.PI / 2),
  atrium("arch_uabb_exhibit", "img/uabb-board-01-grid.webp", -5.105, 0.1, -Math.PI / 2),
  atrium("arch_storyline_studio", "img/08-screening-space.webp", -24.09, -15.99, 0, 30.59),
  atrium("arch_antarctic_station", "img/01-night-render.webp", -26.97, -15.99, 0, 30.59),
  atrium("arch_sky_village", "img/06-living-space.webp", -34.42, -8.54, Math.PI / 2, 30.59),
  atrium("arch_the_home_alive", "img/04-inhabited-unit.webp", -34.42, -2.78, Math.PI / 2, 30.59),
];

// A single original drawing between the paired photographs, outside the work index.
export const keyDrawing = {
  position: [-34.42, 23.275, -5.66],
  rotation: Math.PI / 2,
  width: 1.316,
  height: 2.156,
  file: "/models/sanyuanli-keydrawing.webp",
} as const;
export const mountedPrints = [...atriumPrints, keyDrawing];

function archivePrint(
  id: GameWork,
  file: string,
  x: number,
  z: number,
  rotation: number,
  span: number,
  tile: number,
) {
  const large = tile === 0 || tile === 2;
  return {
    id,
    file: "img/" + file + ".webp",
    position: [x, ARCHIVE_FLOOR_Y + (large ? 1.91 : 1.58), z],
    rotation,
    width: span + 2 * PRINT_FINISH.rim,
    height: (span * 9) / 16 + 2 * PRINT_FINISH.rim,
    tile,
    cells: large ? 2 : 1,
  } as const satisfies PrintPlacement & { tile: number; cells: number };
}

const room = "game_detective_study";
const water = "game_shenzhen_waters";

// Two full views facing the cases. Keep both stair returns clear.
export const archiveColumns = 4;
export const archivePrints = [
  archivePrint(room, "01-office", gamePlinths[room].x, 4.841, 0, 4.8, 0),
  archivePrint(water, "01-river", gamePlinths[water].x, 4.841, 0, 4.8, 2),
  archivePrint(room, "02-desk", -24.63, 14.901, Math.PI, 2.46, 8),
  archivePrint(room, "04-study", -21.38, 14.901, Math.PI, 2.46, 9),
  archivePrint(water, "02-departure", -18.14, 14.901, Math.PI, 2.46, 10),
  archivePrint(water, "05-deck", -14.89, 14.901, Math.PI, 2.46, 11),
];
