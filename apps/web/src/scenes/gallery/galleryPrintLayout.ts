import type { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";

export const PRINT_FINISH = {
  mat: "#ced1d2",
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

// The bays between the full-height columns are 2.52 m clear. All four
// walls use the same 2.24 m by 1.40 m mounting board and a 28 mm moulding.
function atrium(
  id: PrintPlacement["id"],
  file: string,
  x: number,
  z: number,
  rotation: number,
): PrintPlacement {
  return { id, file, position: [x, 23.3, z], rotation, width: 2.296, height: 1.456 };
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
