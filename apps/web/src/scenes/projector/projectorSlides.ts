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
};

export const PROJECTOR_SLIDES: readonly ProjectorSlide[] = PROJECTOR_IMAGE_FILES.map((fileName) => ({
  imageUrl: publicAssetUrl(`${PROJECTOR_IMAGE_DIRECTORY_PUBLIC_PATH}/${fileName}`),
  caption: PROJECTOR_IMAGE_CAPTIONS[fileName],
}));
