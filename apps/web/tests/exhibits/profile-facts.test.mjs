import assert from "node:assert/strict";
import test from "node:test";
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
