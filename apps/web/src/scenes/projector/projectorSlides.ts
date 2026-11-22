import { publicAssetUrl } from "../../platform/publicAssets.ts";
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

export type ProjectorSlide = { imageUrl: string; caption?: ProjectorImageCaption };

export type ProjectorReadout = {
  caption?: ProjectorImageCaption;
  current: number;
  total: number;
};

export function buildProjectorSlides(imageFiles: readonly string[] = PROJECTOR_IMAGE_FILES): ProjectorSlide[] {
  return imageFiles
    .map((fileName) => fileName.trim())
    .filter(Boolean)
    .map((fileName) => ({
      imageUrl: publicAssetUrl(PROJECTOR_IMAGE_DIRECTORY_PUBLIC_PATH + "/" + fileName),
      ...(PROJECTOR_IMAGE_CAPTIONS[fileName] ? { caption: PROJECTOR_IMAGE_CAPTIONS[fileName] } : {}),
    }));
}

export function stepProjectorSlideIndex(
  currentIndex: number,
  slideCount: number,
  direction: ProjectorSlideDirection,
) {
  if (slideCount <= 1) return 0;
  const offset = direction === "next" ? 1 : -1;
  return (currentIndex + offset + slideCount) % slideCount;
}
