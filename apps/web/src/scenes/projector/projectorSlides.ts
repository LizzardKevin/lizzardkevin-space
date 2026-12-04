import { publicAssetUrl } from "../../platform/publicAssets.ts";
import type { ExhibitManifestItem } from "../../exhibits/manifest.ts";
import {
  PROJECTOR_IMAGE_DIRECTORY_PUBLIC_PATH,
  PROJECTOR_IMAGE_CAPTIONS,
  PROJECTOR_IMAGE_FILES,
  type ProjectorImageCaption,
} from "./projectorImageDirectory.ts";

export type ProjectorSlideDirection = "next" | "previous";

export type ProjectorSlideCommand = {
  nonce: number;
  direction: ProjectorSlideDirection;
};

export type ProjectorSlide = { imageUrl: string; caption?: ProjectorImageCaption; exhibitId?: string };

export type ProjectorReadout = {
  caption?: ProjectorImageCaption;
};

// Manifest URLs already include the deployment base. Preserve the drawing order used in the work.
export function buildExhibitProjectorSlides(exhibit: ExhibitManifestItem, title: { en: string; zh: string }): ProjectorSlide[] {
  const images = exhibit.media?.imageUrls ?? [];
  const captions = exhibit.media?.imageCaptions;
  return images.map((imageUrl, i) => ({
    imageUrl, exhibitId: exhibit.exhibitId,
    caption: {
      en: captions?.en[i] ?? `${title.en} · ${i + 1}/${images.length}`,
      zh: captions?.zh[i] ?? `${title.zh} · ${i + 1}/${images.length}`,
    },
  }));
}

export function buildProjectorSlides(imageFiles: readonly string[] = PROJECTOR_IMAGE_FILES): ProjectorSlide[] {
  return imageFiles
    .map((fileName) => fileName.trim())
    .filter(Boolean)
    .map((fileName) => ({
      imageUrl: publicAssetUrl(PROJECTOR_IMAGE_DIRECTORY_PUBLIC_PATH + "/" + fileName),
      ...(PROJECTOR_IMAGE_CAPTIONS[fileName] ? { caption: PROJECTOR_IMAGE_CAPTIONS[fileName] } : {}),
    }));
}
