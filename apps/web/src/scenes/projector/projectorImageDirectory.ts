import { PROJECTOR_PHOTOS } from "./projectorPhotos.generated.ts";

export const PROJECTOR_IMAGE_DIRECTORY_PUBLIC_PATH = "/exhibits/projector-selection";
export const PROJECTOR_IMAGE_DIRECTORY_WORKSPACE_PATH =
  "apps/web/public/exhibits/projector-selection";

export type ProjectorImageCaption = { en: string; zh: string; date?: string };

export const PROJECTOR_IMAGE_FILES = PROJECTOR_PHOTOS.map(
  (photo) => `SPACE selected/${photo.file}`,
);

export const PROJECTOR_IMAGE_CAPTIONS: Readonly<Record<string, ProjectorImageCaption>> =
  Object.fromEntries(
    PROJECTOR_PHOTOS.map(({ file, zh, en, date }) => [
      `SPACE selected/${file}`,
      { zh, en, ...(date ? { date } : {}) },
    ]),
  );
