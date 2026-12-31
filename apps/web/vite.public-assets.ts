/** Public files needed by the running website; authoring sources stay on disk. */
export function isRuntimePublicAsset(path: string): boolean {
  const normalized = path.replaceAll("\\", "/").replace(/^\/+/, "").toLowerCase();
  const file = normalized.split("/").at(-1);
  return file !== ".gitkeep" && file !== "readme.md" &&
    normalized !== "models/gallery_main.glb" &&
    !/^exhibits\/[^/]+\/focus_[^/]+\.glb$/.test(normalized) &&
    normalized !== "exhibits/arch_lunar_station/lunar_station_lowpoly.glb" &&
    normalized !== "exhibits/arch_3d_printing_architecture/video/final-clip-without-bgm.mp4" &&
    !/^exhibits\/(?:game_detective_study|game_shenzhen_waters|photo_nyc_storybook)\/video\/[^/]+\.mp4$/.test(normalized) &&
    !/(?:^|\/)arch_waterfront_complex(?:[./]|$)/.test(normalized) &&
    normalized !== "exhibits/projector-selection/space selected/slide_033.webp" &&
    !normalized.endsWith(".source.glb") &&
    !normalized.endsWith(".report.json") &&
    normalized !== "exhibits/arch_lunar_station/lunar_station_analysis.pdf";
}
