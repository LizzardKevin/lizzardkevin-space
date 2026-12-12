import { Box3, Vector3, type Object3D } from "three";
import type { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";

// Only the landings above the livehouse carry exhibits.
export const GALLERY_SCREENS = [
  ["TEMP_BLOCKER_004", "game_detective_study", "CiGA 2026"],
  ["TEMP_BLOCKER_005", "music_peekaboo_live", "LIVE"],
  ["TEMP_BLOCKER_006", "game_shenzhen_waters", "SHENZHEN"],
] as const satisfies readonly (readonly [string, keyof typeof generatedExhibitLabels, string])[];

export function galleryScreenLayout(root: Object3D) {
  return GALLERY_SCREENS.flatMap(([name, id, caption], i) => {
    const mesh = root.getObjectByName(name);
    if (!mesh) return [];
    const box = new Box3().setFromObject(mesh);
    const size = box.getSize(new Vector3()),
      center = box.getCenter(new Vector3());
    const alongX = size.x < size.z;
    const direction = alongX
      ? new Vector3(-Math.sign(center.x), 0, 0)
      : new Vector3(0, 0, -Math.sign(center.z));
    const position = center.addScaledVector(direction, 0.028);
    return [
      {
        id,
        caption,
        number: String(i + 1).padStart(2, "0"),
        position,
        direction,
        angle: Math.atan2(direction.x, direction.z),
        width: Math.max(size.x, size.z),
        height: size.y,
      },
    ];
  });
}
// The two game works face the central landings. Keep the short sides
// against the recesses and leave the full width of the stairs clear.
export const gamePlinths = {
  game_detective_study: { width: 1.93, height: 0.93, depth: 1.28 },
  game_shenzhen_waters: { width: 1.93, height: 0.93, depth: 0.719 },
} as const;
export type GameWork = keyof typeof gamePlinths;
export function isGameWork(id: string): id is GameWork {
  return Object.hasOwn(gamePlinths, id);
}

export function gameCaseCentre(id: GameWork) {
  const { height, depth } = gamePlinths[id];
  return new Vector3(0, height / 2 - 1.484, depth / 2 + 0.012);
}

// The construction sequence sits just above its original printed maquette.
export const PRINTING_SCREEN = {
  id: "arch_3d_printing_architecture",
  caption: "NSR Townhouse",
  number: "",
  position: new Vector3(-12.555, 31.64, -16.005),
  direction: new Vector3(0, 0, 1),
  angle: 0,
  width: 3.35,
  height: 1.93,
} as const;
export type GalleryScreenLayout = ReturnType<typeof galleryScreenLayout>[number] | typeof PRINTING_SCREEN;
