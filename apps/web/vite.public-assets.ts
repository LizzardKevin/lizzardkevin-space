import collection from "./src/space/volume/collection.json" with { type: "json" };
import { LIVE_SCREEN, PRINTING_SCREEN, VOXNIP_POSTER } from "./src/scenes/gallery/galleryScreenLayout.ts";

const normalize = (path: string) => path.replaceAll("\\", "/").replace(/^\/+/, "").toLowerCase();

// Sheets and wall atlases have more source photos than the two live viewers.
// Covers, storybook spreads and the projector have separate loading paths.
const viewerPhotos = new Set([
  ...Object.values(collection).flatMap(work => work.images),
  LIVE_SCREEN.poster, PRINTING_SCREEN.poster, VOXNIP_POSTER.poster,
].map(normalize));

/** Public files needed by the running website; authoring sources stay on disk. */
export function isRuntimePublicAsset(path: string): boolean {
  const normalized = normalize(path);
  const file = normalized.split("/").at(-1);
  if (/^exhibits\/[^/]+\/(?:img|analysis|pages)\/.+\.webp$/.test(normalized)) {
    return viewerPhotos.has(normalized);
  }
  return file !== ".gitkeep" && file !== "readme.md" &&
    normalized !== "audio/clerestory-walk.mp3" &&
    normalized !== "exhibits/generated-exhibit-placement.json" &&
    !/^exhibits\/[^/]+\/focus_[^/]+\.glb$/.test(normalized) &&
    normalized !== "exhibits/arch_lunar_station/lunar_station_lowpoly.glb" &&
    normalized !== "exhibits/arch_3d_printing_architecture/video/final-clip-without-bgm.mp4" &&
    !/^exhibits\/(?:game_detective_study|game_shenzhen_waters|photo_nyc_storybook)\/video\/[^/]+\.mp4$/.test(normalized) &&
    normalized !== "exhibits/projector-selection/space selected/slide_033.webp" &&
    !normalized.endsWith(".source.glb") &&
    !normalized.endsWith(".report.json") &&
    normalized !== "exhibits/arch_lunar_station/lunar_station_analysis.pdf";
}
