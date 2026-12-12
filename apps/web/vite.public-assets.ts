/** Public files needed by the running website; authoring sources stay on disk. */
export function isRuntimePublicAsset(path: string): boolean {
  const normalized = path.replaceAll("\\", "/").replace(/^\/+/, "").toLowerCase();
  const file = normalized.split("/").at(-1);
  return file !== ".gitkeep" && file !== "readme.md" &&
    normalized !== "models/gallery_main.glb" &&
    normalized !== "particles/arch_storyline_studio.particles.bin" &&
    !/^exhibits\/arch_waterfront_complex\/img\/0[23479]\.webp$/.test(normalized) &&
    normalized !== "exhibits/projector-selection/space selected/slide_033.webp" &&
    !normalized.endsWith(".source.glb") &&
    !normalized.endsWith(".report.json") &&
    normalized !== "exhibits/arch_lunar_station/lunar_station_analysis.pdf";
}
