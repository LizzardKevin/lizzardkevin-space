import assert from "node:assert/strict";
import test from "node:test";
import { archiveMentions } from "../../src/content/archiveMentions.ts";
import collection from "../../src/space/volume/collection.json" with { type: "json" };
import { generatedDevStoriesByLanguage as journal } from "../../src/generated/devStories.generated.ts";
import { importSourceModule } from "../helpers/projectPaths.mjs";

test("desktop and mobile publish one profile identity, experience and contact set", async () => {
  const { generatedProfileByLanguage: profiles } = await importSourceModule("generated/profile.generated.ts");
  for (const language of ["en", "zh"]) {
    const profile=profiles[language];
    assert.ok(profile.identity.displayName && profile.identity.bio);
    assert.ok(profile.sections.every(section=>section.title && section.summary));
    const links=profile.links.map(v=>v.href).filter(Boolean);
    assert.ok(links.includes("mailto:lizzardkevin@gmail.com"));
    assert.ok(links.includes("mailto:lizzardkevin@qq.com"));
    assert.match(profile.identity.location,/Shenzhen/);
  }
  assert.deepEqual(profiles.zh.sections.map(s=>s.id),profiles.en.sections.map(s=>s.id));
});

test("the same North Lawn and design partners appear across both editions", async () => {
  const { generatedProfileByLanguage: profiles } = await importSourceModule("generated/profile.generated.ts");
  // Columbia GSAPP project 11272 identifies the North Lawn and credits both designers.
  for (const lang of ["zh", "en"]) {
    const field = lang === "zh" ? "note" : "noteEn";
    const words = lang === "zh" ? /北草坪/ : /North Lawn/;
    const project = collection.arch_sovereignty_of_voices[field];
    assert.match(project, words);
    assert.match(project, /Wentao Liu/i);
    assert.match(collection.arch_sky_village[field], /Tiancheng Ye/i);
    const links = profiles[lang].sections.flatMap(section => archiveMentions(section.summary, lang, "profile"));
    assert.equal(new Set(links.map(x => x.id)).size, 7, "Keep profile references in sync with the bilingual text.");
    const education = profiles[lang].sections.find(s => s.id === "profile-education");
    assert.match(education.summary, words);
    const fromLog = journal[lang].flatMap(s =>
      [s.summary, ...s.built, ...s.trouble, s.next].filter(Boolean)
        .flatMap(line => archiveMentions(line, lang, "journal").map(link => link.id)));
    assert(fromLog.includes("game_shenzhen_waters") && fromLog.includes("game_detective_study"));
  }
});
