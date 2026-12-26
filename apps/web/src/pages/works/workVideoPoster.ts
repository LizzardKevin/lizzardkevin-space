import { publicAssetUrl } from "../../platform/publicAssets";
import { workCover } from "../../content/workCover";

export function workVideoPoster(exhibitId: string): string | undefined {
  if (exhibitId === "tool_voxnip") return workCover(exhibitId);
  if (exhibitId === "photo_nyc_storybook") return publicAssetUrl("/exhibits/photo_nyc_storybook/video/cover.webp");
  if (exhibitId === "arch_3d_printing_architecture") {
    return publicAssetUrl("/exhibits/arch_3d_printing_architecture/video/process-poster.webp");
  }
  if (exhibitId === "game_detective_study") return publicAssetUrl("/exhibits/game_detective_study/video/poster.webp");
  if (exhibitId === "music_peekaboo_live") return publicAssetUrl("/exhibits/music_peekaboo_live/img/01-stage.webp");
  if (exhibitId === "game_shenzhen_waters") return publicAssetUrl("/exhibits/game_shenzhen_waters/img/01-river.webp");
  return undefined;
}
