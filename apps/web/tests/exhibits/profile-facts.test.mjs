import assert from "node:assert/strict";
import test from "node:test";
import { archiveMentions } from "../../src/content/archiveMentions.ts";
import collection from "../../src/space/volume/collection.json" with { type: "json" };
import { generatedDevStoriesByLanguage as journal } from "../../src/generated/devStories.generated.ts";
import { makeReader } from "../../studio/Archive/reader.mjs";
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

test("scrolling to the end of each desktop profile shows the public contacts and their link targets", async t => {
  const { generatedProfileByLanguage: profiles } = await importSourceModule("generated/profile.generated.ts");
  const printed = new Set();
  const pen = {
    measureText: text => ({ width: text.length * 24 }),
    fillText: text => printed.add(text), clearRect: () => printed.clear(),
    beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillRect() {}, save() {}, rect() {}, clip() {}, restore() {},
  };
  globalThis.document = { documentElement: {}, createElement: () => ({ getContext: () => pen }) };
  t.after(() => { delete globalThis.document; });
  const reader = makeReader({ reduced: true, invalidate() {} }, { en: { profile: profiles.en }, zh: { profile: profiles.zh } });
  for (const lang of ["zh", "en"]) {
    document.documentElement.lang = lang;
    reader.layout("profile", 480, 1);
    reader.scroll(20_000);
    reader.tick(0, 0, 1);
    const targets = new Set();
    for (let y = 0; y < 100; y++) for (let x = 5; x < 95; x += 5) {
      const href = reader.linkAt({ x: x / 100, y: y / 100 })?.href;
      if (href) targets.add(href);
    }
    const contacts = profiles[lang].links;
    for (const { label, value } of contacts) assert(printed.has(label) && printed.has(value), `Show the public ${label} in ${lang}`);
    assert.deepEqual(targets, new Set(contacts.map(link => link.href).filter(Boolean)));
  }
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
