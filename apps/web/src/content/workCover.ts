import { publicAssetUrl } from "../platform/publicAssets.ts";

/** Small, curated stills shared by the archive, wall prints and phone index. */
export function workCover(id: string) {
  return publicAssetUrl(`/covers/${id}.webp`);
}

// The same hand section hangs in the main hall and leads the image-only edition.
export function leadingDrawing(id: string, images?: readonly string[]) {
  if (id !== "arch_storyline_studio") return;
  const index = images?.findIndex(url => url.includes("/04-section-sketch"));
  if (images && index !== undefined && index >= 0) return { url: images[index], index };
}
