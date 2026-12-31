import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { publicPath, readSourceFile, sourcePath } from "../helpers/projectPaths.mjs";

const studio = readSourceFile("mobile/studio.css");
assert(studio.includes("var(--type-space-ink)"));
assert(studio.includes("var(--type-text)"));
assert(readSourceFile("styles/spaceInk.css").includes("/fonts/space-ink/SPACE-Ink.woff2"));
assert(existsSync(publicPath("fonts/space-ink/SPACE-Ink.woff2")));
assert(existsSync(publicPath("fonts/space-ink/OFL.txt")));
assert.match(studio, /entry-ink\.woff2/);
assert.ok(statSync(sourcePath("mobile","entry-ink.woff2")).size<64000,
  "Keep the opening type small. Regenerate it with tools/subset-mobile-ink.py.");
console.log("Mobile STUDIO typography passed");
