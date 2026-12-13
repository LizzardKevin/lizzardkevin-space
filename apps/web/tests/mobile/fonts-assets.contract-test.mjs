import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { files, terminalCss } from "../helpers/mobileContractFixture.mjs";
import { projectPath } from "../helpers/projectPaths.mjs";

assert(files.css.includes("@font-face"), "mobile terminal CSS must self-host web fonts");
assert(files.css.includes("Ubuntu Mono Web"), "mobile CSS must define the Ubuntu Mono web font");
assert(files.css.includes("/fonts/ubuntu-mono/"), "Ubuntu Mono must load from local public font assets");
assert(!files.css.includes("Sarasa"), "mobile CSS must not reference Sarasa fonts");
assert(!files.css.includes("/fonts/sarasa-mono-sc/"), "Sarasa font assets must not be loaded");
const type = readFileSync(projectPath("apps/web/src/styles/type.css"), "utf8");
assert.match(type, /--type-index: "Ubuntu Mono Web"/, "Keep the terminal's monospaced controls");
assert.match(type, /--type-han: "Space Han".*"PingFang SC".*"Microsoft YaHei"/,
  "Use the local Chinese face with fallback coverage on macOS and Windows");
assert.match(terminalCss, /--terminal-ui-font: var\(--type-index\)/);
assert.match(terminalCss, /--terminal-body-font: var\(--type-text\)/);
assert.match(terminalCss, /font-family: var\(--terminal-body-font\)/);
assert.match(type, /--type-display: "Space Display", Georgia, serif;/, "Keep the Latin display face and serif fallback.");
assert.match(type, /:root:lang\(zh\)\s*\{[^}]*--type-display: "Space Display", "Space Round", var\(--type-han\);/,
  "Keep the existing Latin title font and use a rounded sans face for Chinese titles.");
assert.match(type, /--type-sign: "Space Sans", "Space Round", var\(--type-han\);/,
  "Numbered signs keep the Latin sans and use the same Chinese title face.");
assert.doesNotMatch(type, /Space Song|Songti|SimSun|Noto Serif/);
assert.match(type, /font-family: "Space Round";[^}]*unicode-range: U\+3000-9FFF, U\+FF00-FFEF;/,
  "Chinese title glyphs must not replace Latin letters, numbers or punctuation.");
for (const family of ["SpaceSans", "SpaceHan", "SpaceDisplay", "SpaceRound"]) {
  const url = "/fonts/space/" + family;
  assert.ok(type.includes(url + ".woff2"), "Missing local CSS source for " + family);
  const font = readFileSync(projectPath("apps/web/public" + url + ".woff2"));
  assert.equal(font.toString("ascii", 0, 4), "wOF2");
  assert.match(readFileSync(projectPath("apps/web/public" + url + "-OFL.txt"), "utf8"), /SIL OPEN FONT LICENSE/i);
}

for (const fontPath of [
  "apps/web/public/fonts/ubuntu-mono/UbuntuMono-Regular.woff2",
  "apps/web/public/fonts/ubuntu-mono/UbuntuMono-Bold.woff2",
  "apps/web/public/fonts/ubuntu-mono/LICENSE.txt",
]) {
  const url = projectPath(fontPath);
  assert(existsSync(url), `${fontPath} must exist for self-hosted terminal fonts`);
}

const sarasaDirectory = projectPath("apps/web/public/fonts/sarasa-mono-sc");
assert(!existsSync(sarasaDirectory), "Sarasa font directory must be removed to release mobile bundle space");

assert(files.profile.includes("getLizzardKevinProfile"), "desktop profile must expose its localized bundle getter");
assert(files.profile.includes("sections: ProfileSection[]"), "localized desktop profile bundle must retain its sections");

console.log("mobile fonts and assets contract tests passed");
