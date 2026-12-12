import { publicAssetUrl } from "../platform/publicAssets.ts";

/** Small, curated stills shared by the archive, wall prints and phone index. */
export function workCover(id: string) {
  return publicAssetUrl(`/covers/${id}.webp`);
}
