import type { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";

export type PrintPlacement = {
  id: keyof typeof generatedExhibitLabels;
  position: readonly [number, number, number];
  rotation: number;
  width: number;
  height: number;
  file?: string;
};

export const mountedPrints = [
  {
    id: "arch_antarctic_station",
    position: [2.45, 37.63, -32.15],
    rotation: -Math.PI / 2,
    width: 3.18,
    height: 2.14,
  },
  {
    id: "arch_sky_village",
    position: [-3.55, 37.63, -32.15],
    rotation: Math.PI / 2,
    width: 3.18,
    height: 2.14,
  },
  {
    id: "arch_lunar_station",
    position: [2.45, 37.59, -26.36],
    rotation: -Math.PI / 2,
    width: 3.16,
    height: 1.9,
  },
  {
    id: "arch_sovereignty_of_voices",
    position: [-3.55, 37.59, -26.36],
    rotation: Math.PI / 2,
    width: 3.34,
    height: 1.83,
  },
  {
    id: "arch_three_circles_in",
    position: [-7.05, 16.28, -10.78],
    rotation: 0,
    width: 3.61,
    height: 2.16,
    file: "08-structural-system.webp",
  },
  {
    id: "arch_storyline_studio",
    position: [-14.55, 15.36, 1.42],
    rotation: Math.PI / 2,
    width: 2.76,
    height: 2.76,
    file: "04-section-sketch.webp",
  },
  {
    id: "arch_sky_village",
    position: [0.45, 15.36, 1.42],
    rotation: -Math.PI / 2,
    width: 3.45,
    height: 2.03,
    file: "08-roof-garden.webp",
  },
] as const satisfies readonly PrintPlacement[];

// Downlights on the two lower-level tracks. Their pools are integrated in
// the same diffuse bake as the roof lights, with no per-frame spot shadows.
export const readingLamps = [
  [-12.55, 18.46, 2.0, -14.54, 15.4, 1.42],
  [-10.26, 18.46, 2.0, -10.66, 14.22, 1.42],
  [-8.5, 18.46, 2.0, -10.66, 14.22, 1.42],
  [-5.45, 18.46, 2.0, -3.44, 14.3, 1.42],
  [-3.84, 18.46, 2.0, -3.44, 14.3, 1.42],
  [-1.55, 18.46, 2.0, 0.44, 15.4, 1.42],
  [-8.9, 18.46, -7.35, -7.3, 15.36, -7.25],
  [-7.05, 18.46, -7.35, -7.05, 16.25, -10.74],
  [-5.2, 18.46, -7.35, -6.8, 15.36, -7.25],
] as const;
