import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import { catalogue, neighbour } from "../../src/mobile/studioCatalogue.ts";
import { generatedExhibitLabels } from "../../src/generated/exhibitLabels.generated.ts";
import { publicPath } from "../helpers/projectPaths.mjs";

test("the STUDIO rack uses the same 15 physical sides and photographs as the gallery", () => {
  assert.deepEqual(catalogue.map(item => item.id).sort(), Object.keys(generatedExhibitLabels).sort());
  assert.deepEqual(catalogue.map(item => item.code), [
    "LP 01A","LP 01B","LP 02A","LP 02B","LP 03A","LP 03B","LP 04A","LP 04B",
    "LP 05A","LP 05B","LP 06A","SD 01","USB 01","USB 02","USB 03",
  ]);
  assert.equal(catalogue.flatMap(item => item.images).length, 66);
  for (const { id, images, color } of catalogue) {
    assert.ok(existsSync(publicPath("covers", id + ".webp")), "Missing sleeve for " + id);
    assert.match(color, /^#[0-9a-f]{6}$/i);
    for (const image of images) assert.ok(existsSync(publicPath(image)), image);
  }
});

test("going forward then back traverses every physical side once and skips empty 06B", () => {
  let id = "arch_treehabitat";
  for (const item of catalogue) {
    assert.equal(item.id, id);
    const next = neighbour(id, 1);
    assert.equal(neighbour(next, -1), id);
    id = next;
  }
  assert.equal(id, "arch_treehabitat");
});
