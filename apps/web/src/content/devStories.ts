import { generatedDevStoriesByLanguage } from "../generated/devStories.generated.ts";
import { publicAssetUrl } from "../platform/publicAssets.ts";
import type { SupportedLanguage } from "../i18n/resolveInitialLanguage";

export type DevStory = {
  id: string;
  number: string;
  period: string;
  title: string;
  summary: string;
  built: string[];
  trouble: string[];
  next: string;
  tags: string[];
};

const devStoriesByLanguage: Record<SupportedLanguage, DevStory[]> = {
  en: [...generatedDevStoriesByLanguage.en].reverse(),
  zh: [...generatedDevStoriesByLanguage.zh].reverse(),
};

export function journalPlateUrl(id: string) {
  return publicAssetUrl(`/journal/${id}.webp`);
}

export function getDevStories(language: SupportedLanguage): DevStory[] {
  return devStoriesByLanguage[language] ?? devStoriesByLanguage.en;
}
