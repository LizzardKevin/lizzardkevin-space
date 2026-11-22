import { publicAssetUrl } from "../../platform/publicAssets";

export function workVideoPoster(exhibitId: string): string | undefined {
  if (exhibitId === "arch_3d_printing_architecture") {
    return publicAssetUrl("/exhibits/arch_3d_printing_architecture/video/process-poster.webp");
  }
  return undefined;
}
