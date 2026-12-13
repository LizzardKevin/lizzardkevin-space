import type { SupportedLanguage } from "../../i18n/resolveInitialLanguage";
import {
  SELECTOR_OPENING_CENTER,
  SELECTOR_OPENING_HALF_WIDTH,
} from "../../scenes/gallery/exhibitSelectorMotion.ts";
import { SPACE_MINIMAP_FEET_OFFSET } from "./minimapFloorDetect.ts";

export const hallNumbers = { main: "01", screening: "02", archive: "03" } as const;
export type NumberedHall = keyof typeof hallNumbers;

export const galleryLettering = {
  zh: { signature: "王天奕", construction: "后面空间还在施工中", city: "深圳" },
  en: { signature: "Tianyi Wang", construction: "Work in progress beyond this door", city: "Shenzhen" },
} satisfies Record<SupportedLanguage, Record<"signature" | "construction" | "city", string>>;

const names = {
  gallery: { zh: "SPACE", en: "SPACE" },
  entry: { zh: "入口长廊", en: "Entrance Passage" },
  entryStair: { zh: "长廊下行梯", en: "Entrance Stair" },
  main: { zh: "主厅 · 一层", en: "Main Hall · Level 1" },
  selector: { zh: "轮转展台 · 一层", en: "Revolving Display · Level 1" },
  ring2: { zh: "主厅回廊 · 二层", en: "Main Hall Gallery · Level 2" },
  ring3: { zh: "主厅回廊 · 三层", en: "Main Hall Gallery · Level 3" },
  mainStair: { zh: "主厅折返梯", en: "Main Hall Switchback" },
  screening: { zh: "放映厅 · 二层", en: "Screening Hall · Level 2" },
  archive: { zh: "档案馆 · 三层", en: "Archive · Level 3" },
  archiveStair: { zh: "档案馆楼梯", en: "Archive Stair" },
  screeningSteps: { zh: "放映厅阶席", en: "Screening Tiers" },
  screeningStair: { zh: "放映厅侧梯", en: "Screening Hall Side Stair" },
  screenLanding: { zh: "放映前厅 · 二层", en: "Screening Foyer · Level 2" },
  landing1: { zh: "中央梯厅 · 一层", en: "Central Landing · Level 1" },
  landing2: { zh: "中央梯厅 · 二层", en: "Central Landing · Level 2" },
  landing3: { zh: "中央梯厅 · 三层", en: "Central Landing · Level 3" },
  centralStair: { zh: "中央楼梯", en: "Central Stair" },
  lowerHall: { zh: "下层厅", en: "Lower Hall" },
  dais: { zh: "下层高台", en: "Lower Hall Dais" },
  east1: { zh: "东翼厅 · 一层", en: "East Hall · Level 1" },
  east2: { zh: "东翼回廊 · 二层", en: "East Gallery · Level 2" },
  east3: { zh: "东翼回廊 · 三层", en: "East Gallery · Level 3" },
  spiral: { zh: "东翼旋梯", en: "East Spiral Stair" },
  eastStair: { zh: "东翼折返梯", en: "East Switchback" },
  rearStair: { zh: "后楼梯", en: "Rear Stair" },
} as const;

export type GalleryLocation = keyof typeof names;
export function galleryLocationName(location: GalleryLocation, language: SupportedLanguage) {
  const name = names[location][language];
  return Object.hasOwn(hallNumbers, location) ? hallNumbers[location as NumberedHall] + "  " + name : name;
}

export function hallTitle(hall: NumberedHall, language: SupportedLanguage) {
  return names[hall][language].split(" · ")[0];
}

// Both minimap sources preserve the authored ARCH mesh name after the MAP prefix.
const floorLocations: Partial<Record<number, GalleryLocation>> = {
  1: "main",
  2: "ring3",
  3: "ring2",
  4: "east3",
  5: "east2",
  6: "east1",
  7: "lowerHall",
  8: "lowerHall",
  9: "lowerHall",
  10: "lowerHall",
  11: "dais",
  12: "landing1",
  13: "landing3",
  14: "landing2",
  15: "screenLanding",
  16: "entry",
  17: "spiral",
  18: "spiral",
  19: "spiral",
  20: "spiral",
  21: "east3",
  22: "archive",
};

export function locationForMinimapPiece(name: string): GalleryLocation {
  const match = /^(?:MAP_(?:FLOOR|STAIR)_)?ARCH_(FLOOR|STAIR)_PLASTER_WHITE_(\d{3})$/.exec(name);
  if (!match) return "gallery";
  const id = Number(match[2]);
  if (match[1] === "FLOOR") return floorLocations[id] ?? "gallery";
  if (id < 1 || id > 72) return "gallery";
  if (id <= 2) return "screeningStair";
  if (id === 3) return "mainStair";
  if (id <= 18) return "screeningSteps";
  if (id <= 48) return "archiveStair";
  if (id <= 50) return "eastStair";
  if (id <= 53) return "centralStair";
  if (id <= 56) return "dais";
  if (id <= 61) return "centralStair";
  if (id <= 63) return "entryStair";
  return "rearStair";
}

const SCREENING_THRESHOLD_Z = 4.73;
const DOOR_MARGIN = 0.18;

export function resolveGalleryLocation(
  surface: GalleryLocation,
  position: readonly [number, number, number],
  previous: GalleryLocation | null,
): GalleryLocation {
  const [x, y, z] = position;
  // The middle gallery and the floor in front of the screen are one mesh.
  if (surface === "ring2") {
    let threshold = SCREENING_THRESHOLD_Z;
    if (previous === "screening") threshold -= DOOR_MARGIN;
    if (previous === "ring2") threshold += DOOR_MARGIN;
    return z >= threshold ? "screening" : "ring2";
  }

  // The selector occupies a real cutout in FLOOR_001. The moving platform
  // does not belong to the stripped map, so include its idle standing surface.
  if (surface === "main" || surface === "gallery") {
    const [sx, sy, sz] = SELECTOR_OPENING_CENTER;
    const reach = SELECTOR_OPENING_HALF_WIDTH + 1 + (previous === "selector" ? DOOR_MARGIN : 0);
    const height = y + SPACE_MINIMAP_FEET_OFFSET - sy;
    if (height >= -0.15 && height <= 0.85 && Math.max(Math.abs(x - sx), Math.abs(z - sz)) <= reach) {
      return "selector";
    }
  }
  return surface;
}

// Adjacent treads share a name. Brief contact changes at nosings or slab seams
// should not publish a new label. The first valid pose is displayed immediately.
export function createGalleryLocationTracker(onChange: (location: GalleryLocation | null) => void) {
  let current: GalleryLocation | null = null;
  let pending: GalleryLocation | null = null;
  let since = 0;
  return (surface: GalleryLocation, position: readonly [number, number, number] | null, now: number) => {
    const next = position ? resolveGalleryLocation(surface, position, current) : null;
    if (next !== pending) {
      pending = next;
      since = now;
    }
    if (next === current || (next && current && now - since < 220)) return;
    current = next;
    onChange(next);
  };
}
