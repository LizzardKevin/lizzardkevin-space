import { SPACE_SMOKE } from "../styles/spaceOptics.ts";

/** Optical path lengths are in mm. */
export const LOBBY_GLASS = {
  smoke: SPACE_SMOKE,
  satin: { absorb: 0xeff6fc, ior: 1.51, wall: 3.8, transmission: .91, roughness: .25, dispersion: .3, coat: .08, pattern: .26, aberration: .03, haze: .12 },
  clear: { absorb: 0xf7fcff, ior: 1.49, wall: 2.6, transmission: .99, roughness: .07, dispersion: .5, coat: .34, pattern: 0, aberration: .02, haze: 0 },
} as const;

// The native SPACE Ink face stays fixed. Only the roll of the surrounding lip changes.
export const LOBBY_OUTLINES = [
  { id: "A", name: "浅圆边", roll: .021 },
  { id: "B", name: "深圆边", roll: .038 },
] as const;
export type LobbyOutline = typeof LOBBY_OUTLINES[number];
export const LOBBY_RIM = .021;

export const LOBBY_FINISHES = [
  { id: "01", name: "烟晶嵌面" },
  { id: "02", name: "无色玻璃" },
  { id: "03", name: "深烟透壳" },
] as const;

// The gallery and the material study start on the same selection.
export const LOBBY_SELECTION = { finish: 2, hover: 1, click: 0 } as const;

// Lengths are in pixels at 1080p. Both effects are independent of the route transition.
export const LOBBY_HOVER = [
  { id: "H1", name: "水晶透镜", radius: 106, warp: 9, split: 1.3, period: 2400 },
  { id: "H2", name: "同心波纹", radius: 104, warp: 1.5, split: .9, period: 1560 },
  { id: "H3", name: "斜面棱镜", radius: 128, warp: 7, split: 3.1, period: 1950 },
  { id: "H4", name: "旋流场", radius: 149, warp: 13, split: 1.5, period: 3200 },
];

export const LOBBY_CLICK = [
  { id: "C1", name: "同心回声", duration: 1220, pitch: 4.5, width: 36, brightness: 38 },
  { id: "C2", name: "双向扫描", duration: 910, pitch: 5, width: 86, brightness: 90 },
  { id: "C3", name: "星点迸发", duration: 1200, pitch: 5.5, width: 118, brightness: 98 },
  { id: "C4", name: "菱形铺展", duration: 1420, pitch: 6.5, width: 95, brightness: 88 },
];

export type LobbyGlassSettings = {
  hover: typeof LOBBY_HOVER[number];
  click: typeof LOBBY_CLICK[number];
};

export function initialGlassSettings(): LobbyGlassSettings {
  return { hover: { ...LOBBY_HOVER[LOBBY_SELECTION.hover] }, click: { ...LOBBY_CLICK[LOBBY_SELECTION.click] } };
}
