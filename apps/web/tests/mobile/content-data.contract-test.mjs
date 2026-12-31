import assert from "node:assert/strict";
import { catalogue } from "../../src/mobile/studioCatalogue.ts";
import { generatedProfileByLanguage } from "../../src/generated/profile.generated.ts";
import { generatedDevStoriesByLanguage } from "../../src/generated/devStories.generated.ts";

for (const language of ["en", "zh"]) {
  const profile = generatedProfileByLanguage[language];
  assert(profile.identity.bio.trim() && profile.sections.length > 0);
  assert(profile.sections.every(s => s.title.trim() && s.summary.trim()));
  const stories = generatedDevStoriesByLanguage[language];
  assert(stories.length && stories.every(s => s.title.trim() && s.summary.trim()));
  for (const work of catalogue) {
    assert(work.title[language].trim(), "Missing title for " + work.id);
    assert(work.subject[language].trim(), "Add a concise subject for the active drawer card " + work.id);
    assert(work.indexLabel[language].trim(), "Missing sleeve metadata for " + work.id);
    assert((language === "en" ? work.noteEn : work.note).trim(), "Missing projection note for " + work.id);
  }
}
console.log("Mobile STUDIO bilingual catalogue and archive data passed");
