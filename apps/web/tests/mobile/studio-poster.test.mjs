import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { sourcePath } from "../helpers/projectPaths.mjs";
import { watchStudioConnection } from "../../src/studioSource.ts";

test("the STUDIO port can arrive before or after iframe load on either platform", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let failed = 0;
  for (const order of ["port first", "load first", "unmounted", "missing"]) {
    const frame = new EventTarget();
    const stop = watchStudioConnection(frame, () => failed++);
    t.mock.timers.tick(60000);
    assert.equal(failed, 0, "a slow download is not a broken frame");
    if (order === "port first") stop();
    frame.dispatchEvent(new Event("load"));
    t.mock.timers.tick(250);
    assert.equal(failed, 0);
    if (order !== "missing") stop();
    t.mock.timers.tick(60000);
    assert.equal(failed, Number(order === "missing"));
    stop();
  }
});

test("both themes have a built-in, compact STUDIO render even if the frame never connects", () => {
  for (const theme of ["light", "dark"]) {
    const file = readFileSync(sourcePath("mobile", "studio-" + theme + ".webp"));
    assert.equal(file.toString("ascii", 0, 4), "RIFF");
    assert.equal(file.toString("ascii", 8, 12), "WEBP");
    assert.equal(file.readUInt32LE(4) + 8, file.length);
    assert.ok(file.length < 160 * 1024, "The first image should stay smaller than 160 KiB.");
  }
});
