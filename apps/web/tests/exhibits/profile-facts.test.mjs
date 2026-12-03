import assert from "node:assert/strict";
import test from "node:test";
import { importSourceModule } from "../helpers/projectPaths.mjs";

test("desktop and mobile publish one profile identity, experience and contact set", async () => {
  const { generatedProfileByLanguage: profiles } = await importSourceModule("generated/profile.generated.ts");
  const { generatedMobileTerminalCopy: mobile, generatedMobileProjectItems: projects } = await importSourceModule("generated/mobileArchive.generated.ts");
  for (const language of ["en","zh"]) {
    const profile=profiles[language], copy=mobile[language];
    assert.equal(copy.contact.name,profile.identity.displayName);
    assert.equal(copy.soul.bio,profile.identity.bio);
    assert.deepEqual(copy.soul.sections.map(s=>s.summary),profile.sections.map(s=>s.summary));
    const links=copy.contact.lines.flatMap(l=>l.values).map(v=>v.href).filter(Boolean);
    assert.ok(links.includes("mailto:lizzardkevin@gmail.com"));
    assert.ok(links.includes("mailto:lizzardkevin@qq.com"));
    assert.match(profile.identity.location,/Shenzhen/);
  }
  assert.ok(projects.every(p=>!/^project-\d+$/.test(p.id)),"unwritten placeholders stay author-side");
  const home=projects.find(p=>p.id==="arch_the_home_alive");
  assert.ok(home);
  assert.match(home.story.en,/Levittown/);
  assert.equal(home.mediaKind,"image");
  assert.equal(home.imageUrls.length,7);
  assert.match(home.imageUrls[1],/02-lot-assembly-guide\.webp$/);
  for (const language of ["en","zh"]) assert.equal(home.imageCaptions[language].length,7);
});
