import { publicAssetUrl } from "../platform/publicAssets.ts";

export const STORYBOOK_EXHIBIT_ID = "photo_nyc_storybook";
// The last square plate shows the bound edition in place of the solid black back board.
export const STORYBOOK_PAGES = [1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17] as const;
export const STORYBOOK_PAGE_COUNT = STORYBOOK_PAGES.length;
// Begin with the preface spread, just after the cover.
export const STORYBOOK_INITIAL_PAGE = 1;
export const STORYBOOK_PAGE_EVENT = "space:storybook-page";

export function storybookPageUrl(index: number) {
  const page = STORYBOOK_PAGES[index];
  const plate = page === 17 ? "bound-edition" : `page-${String(page).padStart(2, "0")}`;
  return publicAssetUrl(`/exhibits/${STORYBOOK_EXHIBIT_ID}/${plate}.webp`);
}

export function storybookIsCover(index: number) {
  return index === 0 || index === STORYBOOK_PAGE_COUNT - 1;
}
