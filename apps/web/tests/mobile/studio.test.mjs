import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import { catalogue, neighbour } from "../../src/mobile/studioCatalogue.ts";
import { exhibitTitleOverrides, generatedExhibitLabels } from "../../src/generated/exhibitLabels.generated.ts";
import { exhibitSummary } from "../../src/space/exhibitContentSummary.ts";
import { publicPath } from "../helpers/projectPaths.mjs";

test("the STUDIO rack uses the same 16 work addresses and photographs as the gallery", () => {
  assert.deepEqual(catalogue.map(item => item.id).sort(), Object.keys(generatedExhibitLabels).sort());
  assert.deepEqual(catalogue.map(item => item.code), [
    "LP 01A","LP 01B","LP 02A","LP 02B","LP 03A","LP 03B","LP 04A","LP 04B",
    "LP 05A","LP 05B","LP 06A","LP 06B","SD 01","USB 01","USB 02","USB 03",
  ]);
  assert.deepEqual(catalogue.map(item => item.images.length), [
    5,5, 4,5, 4,5, 5,5, 4,5, 4,2, 4, 4,3,5
  ], "Keep the selected plates with their own side, including four on 06A and the two portraits on 06B");
  assert.match(catalogue.find(item => item.id === "arch_mongolia_new_city").images[1], /08-model-overhead\.webp$/,
    "The second plate is the model view referenced in both editions.");
  for (const { id, images, color } of catalogue) {
    assert.ok(existsSync(publicPath("covers", id + ".webp")), "Missing sleeve for " + id);
    assert.match(color, /^#[0-9a-f]{6}$/i);
    for (const image of images) assert.ok(existsSync(publicPath(image)), image);
  }
});

test("mobile projections and page titles match the directory while narrow spines keep the physical labels", () => {
  for (const { id, title, spine } of catalogue) {
    assert.equal(Object.hasOwn(exhibitTitleOverrides, id), title.zh !== spine.zh || title.en !== spine.en,
      `Only include a second title for ${id} if the printed label is shortened`);
    for (const lang of ["zh", "en"]) {
      assert.equal(title[lang], exhibitSummary(id, lang).title, `Use the full directory title for ${id} (${lang})`);
      assert.equal(spine?.[lang], generatedExhibitLabels[id][lang], `Keep the short spine label for ${id} (${lang})`);
    }
  }
});

test("going forward then back traverses every physical side once including the sixth B-side", () => {
  let id = "arch_treehabitat";
  for (const item of catalogue) {
    assert.equal(item.id, id);
    const next = neighbour(id, 1);
    assert.equal(neighbour(next, -1), id);
    id = next;
  }
  assert.equal(id, "arch_treehabitat");
});
