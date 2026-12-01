import { publicAssetUrl } from "../platform/publicAssets.ts";

export const STORYBOOK_EXHIBIT_ID = "photo_nyc_storybook";
// The full PDF retains the two blank spreads; the screen omits them for reading.
export const STORYBOOK_PAGES = [1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17] as const;
export const STORYBOOK_PAGE_COUNT = STORYBOOK_PAGES.length;
// Begin with the preface spread, just after the cover.
export const STORYBOOK_INITIAL_PAGE = 1;
export const STORYBOOK_PAGE_EVENT = "space:storybook-page";

export function storybookPageUrl(index: number) {
  const page = String(STORYBOOK_PAGES[index]).padStart(2, "0");
  return publicAssetUrl(`/exhibits/${STORYBOOK_EXHIBIT_ID}/page-${page}.webp`);
}

export function storybookIsCover(index: number) {
  return index === 0 || index === STORYBOOK_PAGE_COUNT - 1;
}
