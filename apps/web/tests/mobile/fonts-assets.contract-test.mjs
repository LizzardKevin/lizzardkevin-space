import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { publicPath, readSourceFile } from "../helpers/projectPaths.mjs";

const studio = readSourceFile("mobile/studio.css");
assert(studio.includes("var(--type-space-ink)"));
assert(studio.includes("var(--type-text)"));
assert(readSourceFile("styles/spaceInk.css").includes("/fonts/space-ink/SPACE-Ink.woff2"));
assert(existsSync(publicPath("fonts/space-ink/SPACE-Ink.woff2")));
assert(existsSync(publicPath("fonts/space-ink/OFL.txt")));
console.log("Mobile STUDIO typography passed");
